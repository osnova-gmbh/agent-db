import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { runApi } from './api.js';
import { runCoordinator } from './coordinator.js';
import { runMigrations } from './migrate.js';
import { runVerification } from './verify.js';

export const AGENTDB_VERSION = RELEASE_MANIFEST.api.version;
export const AGENTDB_USAGE = 'Usage: agentdb <api|coordinator|migrate|verify>';
export type AgentDbCommand = 'api' | 'coordinator' | 'migrate' | 'verify';

export type CommandHandlers = Record<AgentDbCommand, () => Promise<void>>;

export async function runAgentDb(
  argv: readonly string[],
  streams: {
    stdout: { write(value: string): void };
    stderr: { write(value: string): void };
  } = process,
  handlers: CommandHandlers = {
    api: runApi,
    coordinator: runCoordinator,
    migrate: runMigrations,
    verify: runVerification,
  },
): Promise<number> {
  const command = argv[0];
  if (!command || !(command in handlers) || argv.length !== 1) {
    streams.stderr.write(`${AGENTDB_USAGE}\n`);
    return 2;
  }
  streams.stdout.write(`agentdb ${AGENTDB_VERSION}\n`);
  try {
    await handlers[command as AgentDbCommand]();
    return 0;
  } catch (error) {
    streams.stderr.write(
      `${command} failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
    );
    return 1;
  }
}

export { runApi, runCoordinator, runMigrations, runVerification };
