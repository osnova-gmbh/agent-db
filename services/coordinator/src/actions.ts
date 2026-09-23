import type { CoordinatorCommandPort, TelemetryPort } from '@agentdb/application';
import type { ProviderDispatchRequest } from './provider.js';
import type { ProviderRegistry } from './provider-registry.js';
import { COORDINATOR_METRICS, recordCoordinatorMetric } from './telemetry.js';

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function requestFrom(row: Record<string, unknown>): ProviderDispatchRequest {
  return {
    ...(typeof row['attemptId'] === 'string' ? { attemptId: row['attemptId'] } : {}),
    ...(typeof row['dispatchToken'] === 'string' ? { dispatchToken: row['dispatchToken'] } : {}),
    provider: String(row['provider']),
    operation: String(row['operation']),
    credentialAccount: String(row['credentialAccount']),
    idempotencyKey: String(row['idempotencyKey']),
    inputSha256: String(row['inputSha256'] ?? ''),
  };
}

export async function dispatchPendingActions(
  commands: CoordinatorCommandPort,
  providers: ProviderRegistry,
  telemetry?: TelemetryPort,
): Promise<number> {
  let processed = 0;
  for (let index = 0; index < 10; index += 1) {
    const claimed = asRows(
      await commands.execute({
        name: 'coordinator.actions.claim',
        // Authorities expire after five minutes; claim only when ready to call the provider.
        input: { limit: 1 },
        fence: 'dispatch',
      }),
    );
    const row = claimed[0];
    if (!row) break;
    processed += 1;
    const request = requestFrom(row);
    let lifecycle = 'failed';
    const adapter = providers.resolve(request.provider);
    if (!adapter) {
      recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.unknownAction, {
        provider: request.provider,
        reason: 'unregistered',
      });
      lifecycle = 'failed';
    } else {
      try {
        const result = await adapter.dispatch(request);
        lifecycle = result.status === 'timeout' ? 'unknown' : result.status;
        if (lifecycle === 'unknown') {
          recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.unknownAction, {
            provider: request.provider,
            reason: 'timeout',
          });
        }
      } catch {
        lifecycle = 'unknown';
        recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.unknownAction, {
          provider: request.provider,
          reason: 'error',
        });
      }
    }
    await commands.execute({
      name: 'coordinator.actions.record',
      input: {
        actionId: row['actionId'],
        attemptId: row['attemptId'],
        generation: row['generation'],
        lifecycle,
      },
      fence: 'dispatch',
    });
  }
  return processed;
}

export async function reconcilePendingActions(
  commands: CoordinatorCommandPort,
  providers: ProviderRegistry,
  telemetry?: TelemetryPort,
): Promise<number> {
  let processed = 0;
  for (let index = 0; index < 10; index += 1) {
    const claimed = asRows(
      await commands.execute({
        name: 'coordinator.actions.claim_reconcile',
        // Authorities expire after five minutes; claim only when ready to call the provider.
        input: { limit: 1 },
        fence: 'reconcile',
      }),
    );
    const row = claimed[0];
    if (!row) break;
    processed += 1;
    const request = requestFrom(row);
    let outcome: 'applied' | 'not_applied' | 'unknown' = 'unknown';
    const adapter = providers.resolve(request.provider);
    if (!adapter) {
      outcome = 'unknown';
    } else {
      try {
        outcome = await adapter.lookupStatus(request);
      } catch {
        outcome = 'unknown';
      }
    }
    await commands.execute({
      name: 'coordinator.actions.record_reconcile',
      input: {
        actionId: row['actionId'],
        attemptId: row['attemptId'],
        generation: row['generation'],
        outcome,
      },
      fence: 'reconcile',
    });
    recordCoordinatorMetric(telemetry, COORDINATOR_METRICS.actionReconciliation, {
      provider: request.provider,
      outcome,
    });
  }
  return processed;
}
