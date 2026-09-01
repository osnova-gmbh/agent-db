import { RELEASE_MANIFEST } from '@agentdb/platform-runtime';
import { runApi } from './api.js';
import { runCoordinator } from './coordinator.js';
import { runMigrations } from './migrate.js';
import { runVerification } from './verify.js';

export const USAGE = 'usage: agentdb <api|coordinator|migrate|verify>\n';
export type AgentDbCommand = 'api' | 'coordinator' | 'migrate' | 'verify';
export type ModeHandlers = Record<AgentDbCommand, () => void | Promise<void>>;

const handlers: ModeHandlers = {
  api: runApi,
  coordinator: runCoordinator,
  migrate: runMigrations,
  verify: runVerification,
};

export async function dispatch(
  argv: readonly string[],
  modes: ModeHandlers = handlers,
  output: { write(chunk: string): void } = process.stdout,
): Promise<void> {
  const command = argv.length === 1 ? argv[0] : undefined;
  if (!command || !(command in modes)) throw new Error(USAGE.trim());
  output.write(`agentdb ${RELEASE_MANIFEST.api.version}\n`);
  await modes[command as AgentDbCommand]();
}
