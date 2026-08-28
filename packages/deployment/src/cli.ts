#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { composeApi } from './api.js';
import { composeCoordinator } from './coordinator.js';
import { composeMigrator } from './migrate.js';
import { composeVerifier } from './verify.js';

export const USAGE = 'usage: agentdb <api|coordinator|migrate|verify>';
export type AgentDbMode = 'api' | 'coordinator' | 'migrate' | 'verify';

export type CommandAdapters = Record<AgentDbMode, () => Promise<unknown>>;

export function commandAdapters(): CommandAdapters {
  return {
    api: composeApi(),
    coordinator: composeCoordinator(),
    migrate: composeMigrator(),
    verify: composeVerifier(),
  };
}

export async function runCli(
  args: string[],
  adapters: CommandAdapters = commandAdapters(),
  streams: {
    stdout: { write(value: string): unknown };
    stderr: { write(value: string): unknown };
  } = process,
): Promise<number> {
  const mode = args[0];
  if (args.length !== 1 || !mode || !(mode in adapters)) {
    streams.stderr.write(`${USAGE}\n`);
    return 2;
  }
  streams.stdout.write(`agentdb ${RELEASE_MANIFEST.api.version}\n`);
  await adapters[mode as AgentDbMode]();
  return 0;
}

const main = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (main) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
