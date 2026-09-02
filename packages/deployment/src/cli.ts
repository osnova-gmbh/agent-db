#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runMigrationCommand } from './migrate.js';

const deploymentPackage = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };
export const AGENTDB_VERSION = deploymentPackage.version;
export const AGENTDB_USAGE = 'usage: agentdb <api|coordinator|migrate|verify> [--version]\n';

type Command = 'api' | 'coordinator' | 'migrate' | 'verify';
type CommandHandlers = Record<Command, () => Promise<unknown>>;

const handlers: CommandHandlers = {
  api: () => runServiceProcess('api'),
  coordinator: () => runServiceProcess('coordinator'),
  migrate: () => runMigrationCommand('up'),
  verify: () => runMigrationCommand('verify'),
};

async function runServiceProcess(service: 'api' | 'coordinator'): Promise<void> {
  const entrypoint = fileURLToPath(
    new URL(`../../../services/${service}/dist/bin.js`, import.meta.url),
  );
  const child = spawn(process.execPath, [entrypoint], { stdio: 'inherit' });
  const forward = (signal: NodeJS.Signals): void => {
    child.kill(signal);
  };
  process.once('SIGINT', forward);
  process.once('SIGTERM', forward);
  try {
    const exitCode = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    });
    process.exitCode = exitCode;
  } finally {
    process.removeListener('SIGINT', forward);
    process.removeListener('SIGTERM', forward);
  }
}

export async function runAgentDb(
  argv: readonly string[],
  commandHandlers: CommandHandlers = handlers,
): Promise<number> {
  const [command, option, ...extra] = argv;
  if (
    !command ||
    !(command in commandHandlers) ||
    extra.length > 0 ||
    (option && option !== '--version')
  ) {
    process.stderr.write(AGENTDB_USAGE);
    return 2;
  }
  process.stdout.write(`agentdb ${AGENTDB_VERSION}\n`);
  if (option === '--version') return 0;
  await commandHandlers[command as Command]();
  return typeof process.exitCode === 'number' ? process.exitCode : Number(process.exitCode ?? 0);
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1]?.toLowerCase();
if (isMain) {
  void runAgentDb(process.argv.slice(2))
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch(() => {
      process.stderr.write('agentdb command failed\n');
      process.exitCode = 1;
    });
}
