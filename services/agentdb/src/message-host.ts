#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { startMessageDeliveryHost, type MessageDeliveryRegistration } from '@agentdb/coordinator';

export interface InstalledMessageHost {
  registrations: readonly MessageDeliveryRegistration[];
  concurrency: number;
  pollIntervalMs: number;
  close(): Promise<void>;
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
  const host = startMessageDeliveryHost({
    ...installed,
    onError: () => {
      process.stderr.write('message delivery attempt failed; durable recovery retained\n');
    },
  });
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await host.stop();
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
void main().catch(() => {
  process.stderr.write('message host startup failed\n');
  process.exitCode = 1;
});
