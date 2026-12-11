#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { RequestIdentity } from '@agentdb/application';
import type {
  BatchAttempt,
  BatchClaim,
  MessageObligationSnapshot,
  MessageSpendSnapshot,
} from '@agentdb/database';
import {
  startBatchedMessageDeliveryHost,
  startMessageDeliveryHost,
  type BatchedDeliveryLimits,
  type BatchedDeliveryRegistration,
  type MessageDeliveryRegistration,
} from '@agentdb/coordinator';
import {
  hostErrorClass,
  hostErrorCode,
  serveMetrics,
  startupErrorClass,
  writeHostLog,
  type MessageHostMetrics,
} from './message-host-metrics.js';

export interface InstalledMessageHost {
  registrations: readonly MessageDeliveryRegistration[];
  /** Batched delivery (migration 260); when present it replaces the per-message pump. */
  batching?: {
    limits: BatchedDeliveryLimits;
    registrations: readonly BatchedDeliveryRegistration<BatchClaim, BatchAttempt>[];
    /** Receives the dispatcher's wake-up, called once per committed admission batch. */
    attach(wake: (identity: RequestIdentity) => void): void;
  };
  concurrency: number;
  pollIntervalMs: number;
  /** Delivery-host series; served when metricsPort is set. */
  metrics?: MessageHostMetrics;
  metricsPort?: number;
  /** Read-only obligation counts for one delivery principal, under its row-level security. */
  obligations?(identity: RequestIdentity): Promise<MessageObligationSnapshot>;
  /** Read-only budget use and spend totals of one delivery principal's tenant. */
  spend?(identity: RequestIdentity): Promise<MessageSpendSnapshot>;
  /** Receives the delivery host's wake(); call it when a new message commits. */
  setDeliveryWake?(wake: () => void): void;
  close(): Promise<void>;
}

const OBLIGATION_INTERVAL_MS = 15_000;

/** One bounded pass over the delivery principals; never per scrape, never in parallel. */
function pollObligations(installed: InstalledMessageHost, signal: AbortSignal): Promise<void> {
  const { metrics, obligations } = installed;
  if (!metrics || !obligations) return Promise.resolve();
  const run = async () => {
    const snapshots: MessageObligationSnapshot[] = [];
    for (const registration of installed.registrations) {
      if (signal.aborted) return;
      try {
        snapshots.push(await obligations(registration.identity));
      } catch (error) {
        reportHostError(metrics, error, 'next_poll');
      }
    }
    metrics.recordObligations(snapshots);
    if (!installed.spend) return;
    const spend: MessageSpendSnapshot[] = [];
    const tenants = new Set<string>();
    for (const registration of installed.registrations) {
      const tenant = registration.identity.tenantId;
      if (signal.aborted || !tenant || tenants.has(tenant)) continue;
      tenants.add(tenant);
      try {
        spend.push(await installed.spend(registration.identity));
      } catch (error) {
        reportHostError(metrics, error, 'next_poll');
      }
    }
    metrics.recordSpend(spend);
  };
  return (async () => {
    while (!signal.aborted) {
      await run();
      await new Promise<void>((done) => {
        const timer = setTimeout(done, OBLIGATION_INTERVAL_MS);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          done();
        });
      });
    }
  })();
}

/**
 * Counts a host error and writes one bounded `host_error` line. `retained` names what
 * keeps the work: the durable queue's recovery, or the next metrics poll.
 */
function reportHostError(
  metrics: MessageHostMetrics | undefined,
  error: unknown,
  retained: 'durable_recovery' | 'next_poll',
): void {
  const errorClass = hostErrorClass(error);
  metrics?.recordHostError(errorClass);
  const errorCode = hostErrorCode(error);
  writeHostLog({
    msg: 'host_error',
    error_class: errorClass,
    ...(errorCode ? { error_code: errorCode } : {}),
    retained,
  });
}

/** Configuration is installed operator code, never a path or module from a message. */
async function main(): Promise<void> {
  const filename = process.argv[2];
  if (!filename) throw new Error('usage: node message-host.js <installed-host-module>');
  const module: { createMessageHost?: () => Promise<InstalledMessageHost> } = await import(
    pathToFileURL(resolve(filename)).href
  );
  if (typeof module.createMessageHost !== 'function')
    throw new Error('installed module must export createMessageHost');
  const installed = await module.createMessageHost();
  const onError = (error: unknown) => reportHostError(installed.metrics, error, 'durable_recovery');
  let host: { stop(): Promise<void>; wake(): void; readonly workers: number };
  if (installed.batching) {
    const batched = startBatchedMessageDeliveryHost({
      registrations: installed.batching.registrations,
      limits: installed.batching.limits,
      pollIntervalMs: installed.pollIntervalMs,
      onError,
    });
    installed.batching.attach((identity) => batched.wake(identity));
    host = batched;
  } else {
    host = startMessageDeliveryHost({
      registrations: installed.registrations,
      concurrency: installed.concurrency,
      pollIntervalMs: installed.pollIntervalMs,
      onError,
    });
  }
  if (installed.metrics) installed.metrics.workers = host.workers;
  installed.setDeliveryWake?.(() => host.wake());
  const metricsServer =
    installed.metrics && installed.metricsPort !== undefined
      ? await serveMetrics(installed.metrics, installed.metricsPort)
      : undefined;
  const polling = new AbortController();
  const poller = pollObligations(installed, polling.signal);
  process.stdout.write(
    `${JSON.stringify({ status: 'ready', service: 'message-host', metricsUrl: metricsServer?.url ?? null })}\n`,
  );
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    polling.abort();
    await host.stop();
    await poller;
    await metricsServer?.close();
    await installed.close();
  };
  process.once('SIGINT', () => {
    void stop();
  });
  process.once('SIGTERM', () => {
    void stop();
  });
  process.on('message', (message) => {
    if (message === 'shutdown') void stop();
  });
}
void main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({ msg: 'startup_failed', service: 'message-host', error_class: startupErrorClass(error) })}\n`,
  );
  process.exitCode = 1;
});
