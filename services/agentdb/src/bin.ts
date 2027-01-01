#!/usr/bin/env node
import {
  assertStorageEncryptionReady,
  assertValidDeploymentConfig,
  composeApi,
  composeCoordinator,
  composeMigrator,
  composeVerifier,
  loadDeploymentConfig,
  type DeploymentConfigScope,
} from '@agentdb/deployment';
import { runProcessShell } from '@agentdb/platform-runtime';
import { serveModuleControl } from './wiring/module-control.js';
import { buildApiRuntime } from './wiring/api-runtime.js';
import { buildCoordinatorRuntime } from './wiring/coordinator-runtime.js';

async function main(): Promise<void> {
  if (process.argv[2] === 'module-control') {
    const config = loadDeploymentConfig({ scope: 'api' }).config;
    await serveModuleControl(config, process.env);
    return;
  }
  type AgentDbCommand = Exclude<DeploymentConfigScope, 'all'>;
  const command = process.argv[2] as AgentDbCommand | undefined;
  if (!command || !['api', 'coordinator', 'migrate', 'verify'].includes(command)) {
    process.stderr.write('usage: agentdb <api|coordinator|migrate|verify>\n');
    process.exitCode = 1;
    return;
  }
  const loaded = loadDeploymentConfig({ scope: command });
  const config = assertValidDeploymentConfig(loaded);
  // Fail closed before serving, migrating or connecting to anything.
  assertStorageEncryptionReady(config);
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
