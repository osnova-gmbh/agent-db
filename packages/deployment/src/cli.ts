import { redactMigrationText } from '@agentdb/db-core';
import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { runApi } from './api.js';
import { runCoordinator } from './coordinator.js';
import { runMigrate } from './migrate.js';
import { runVerify } from './verify.js';

export const AGENTDB_VERSION = RELEASE_MANIFEST.api.version;
export const USAGE = 'usage: agentdb <api|coordinator|migrate|verify>\n';
export type AgentDbCommand = 'api' | 'coordinator' | 'migrate' | 'verify';
export type ModeHandlers = Readonly<Record<AgentDbCommand, () => void | Promise<void>>>;
export type CliStreams = {
  stdout: { write(chunk: string): unknown };
  stderr: { write(chunk: string): unknown };
};

export const defaultHandlers: ModeHandlers = {
  api: runApi,
  coordinator: runCoordinator,
  migrate: runMigrate,
  verify: runVerify,
};

export async function runCli(
  argv: readonly string[],
  handlers: ModeHandlers = defaultHandlers,
  streams: CliStreams = process,
): Promise<number> {
  const command = argv[0];
  if (
    argv.length !== 1 ||
    (command !== 'api' &&
      command !== 'coordinator' &&
      command !== 'migrate' &&
      command !== 'verify')
  ) {
    streams.stderr.write(USAGE);
    return 2;
  }
  streams.stdout.write(`agentdb ${AGENTDB_VERSION}\n`);
  try {
    await handlers[command]();
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    streams.stderr.write(`${redactMigrationText(message)}\n`);
    return 1;
  }
}
