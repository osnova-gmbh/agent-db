#!/usr/bin/env node
import {
  assertValidDeploymentConfig,
  composeApi,
  composeCoordinator,
  composeMigrator,
  composeVerifier,
  loadDeploymentConfig,
  type DeploymentConfigScope,
} from '@agentdb/deployment';
import { runProcessShell } from '@agentdb/platform-runtime';
import { buildApiRuntime } from './wiring/api-runtime.js';
import { buildCoordinatorRuntime } from './wiring/coordinator-runtime.js';

type AgentDbCommand = Exclude<DeploymentConfigScope, 'all'>;

const COMMANDS: Readonly<Record<AgentDbCommand, true>> = Object.freeze(
  Object.assign(Object.create(null) as Record<AgentDbCommand, true>, {
    api: true,
    coordinator: true,
    migrate: true,
    verify: true,
  }),
);

function parseCommand(args: readonly string[]): AgentDbCommand | undefined {
  if (args.length !== 1) return undefined;
  const candidate = args[0];
  if (candidate === undefined || !Object.hasOwn(COMMANDS, candidate)) return undefined;
  return candidate as AgentDbCommand;
}

async function main(): Promise<void> {
  const command = parseCommand(process.argv.slice(2));
  if (!command) {
    process.stderr.write('usage: agentdb <api|coordinator|migrate|verify>\n');
    process.exitCode = 1;
    return;
  }
  const loaded = loadDeploymentConfig({ scope: command });
  const config = assertValidDeploymentConfig(loaded);
  if (command === 'migrate') {
    const migrator = composeMigrator({ config });
    if (migrator.state !== 'configured') throw new Error('migrate composition unavailable');
    const check = await migrator.run();
    process.stdout.write(check ? `${JSON.stringify(check)}\n` : 'migrate ok\n');
    return;
  }
  if (command === 'verify') {
    const verifier = composeVerifier({ config });
    if (verifier.state !== 'configured') throw new Error('verify composition unavailable');
    await verifier.run();
    process.stdout.write('verify ok\n');
    return;
  }
  const composition = command === 'api' ? composeApi({ config }) : composeCoordinator({ config });
  if (composition.state !== 'configured') {
    throw new Error(`${command} composition unavailable`);
  }
  const runtime = command === 'api' ? buildApiRuntime(config) : buildCoordinatorRuntime(config);
  await runProcessShell({
    service: command === 'api' ? 'api' : 'coordinator',
    hold: true,
    onStart: () => runtime.start(),
    onStop: () => runtime.stop(),
  });
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
