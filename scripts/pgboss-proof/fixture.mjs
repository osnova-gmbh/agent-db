import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composePaths, fixtureEnvironment } from '../compose.mjs';
import { proofStackName, resolveStackNames } from '../../packages/deployment/src/docker/naming.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function writeProofFiles(basePaths, paths, port, postgresPassword) {
  const source = await readFile(basePaths.composeFile, 'utf8');
  const withoutOwnNetwork = source
    .replace(/\n    networks:\s*\n      - agentdb_local/, '\n    network_mode: bridge')
    .replace(/\nnetworks:\s*\n  agentdb_local:[\s\S]*$/, '\n');
  assert.notEqual(withoutOwnNetwork, source);
  assert.match(withoutOwnNetwork, /network_mode: bridge/);
  assert.doesNotMatch(withoutOwnNetwork, /\nnetworks:\s*\n/);
  await writeFile(paths.composeFile, withoutOwnNetwork, { flag: 'wx' });
  try {
    await writeFile(
      paths.envFile,
      `POSTGRES_USER=agentdb_local\nPOSTGRES_PASSWORD=${postgresPassword}\nPOSTGRES_DB=agentdb\nPOSTGRES_HOST_PORT=${port}\n`,
      { flag: 'wx', mode: 0o600 },
    );
  } catch (error) {
    await unlink(paths.composeFile);
    throw error;
  }
}

function proofEnvironment(id, port, rolePassword, postgresPassword) {
  // agentdb-proof-<10 hex>, with its volume and network derived by the naming module.
  const project = proofStackName(id);
  const names = resolveStackNames({ AGENTDB_STACK: project }).derived;
  const cleanEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('AGENTDB_PASSWORD_')),
  );
  return {
    ...cleanEnv,
    AGENTDB_ROLE_CANARY: rolePassword,
    AGENTDB_COMPOSE_PROJECT: project,
    AGENTDB_PURPOSE: 'proof',
    AGENTDB_CREATED_AT: new Date().toISOString(),
    POSTGRES_USER: 'agentdb_local',
    POSTGRES_PASSWORD: postgresPassword,
    POSTGRES_DB: 'agentdb',
    POSTGRES_HOST_PORT: String(port),
    AGENTDB_PG_VOLUME: names.AGENTDB_DB_VOLUME,
    AGENTDB_PG_NETWORK: names.AGENTDB_NETWORK,
  };
}

export async function createProofContext() {
  const port = await freePort();
  const id = randomBytes(5).toString('hex');
  const rolePassword = randomBytes(16).toString('hex');
  const postgresPassword = randomBytes(24).toString('hex');
  const basePaths = composePaths(root);
  const paths = {
    ...basePaths,
    envFile: join(basePaths.composeDir, `.env.p0-${id}`),
    composeFile: join(basePaths.composeDir, `.compose.p0-${id}.yaml`),
  };
  await writeProofFiles(basePaths, paths, port, postgresPassword);
  return {
    paths,
    // Every Compose name and label the launcher derives, so raw compose calls render too.
    env: fixtureEnvironment(proofEnvironment(id, port, rolePassword, postgresPassword), paths),
    connection: (user) => ({
      host: '127.0.0.1',
      port,
      database: 'agentdb',
      user,
      password: rolePassword,
    }),
    boss: undefined,
    adminClient: undefined,
  };
}
