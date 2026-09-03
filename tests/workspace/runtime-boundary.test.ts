import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertValidDeploymentConfig,
  loadDeploymentConfig,
} from '@agentdb/deployment';
import {
  createApiTransfer,
  createLocalArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import { runtimeEnvFromConfig } from '../../services/agentdb/src/wiring/env.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { MAX_PROVIDER_CALLBACK_BODY_BYTES } from '../../services/api/src/body-limits.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { createApiRequestUnitOfWork } from '@agentdb/database';
import pg from 'pg';

const root = fileURLToPath(new URL('../..', import.meta.url));

function validEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_PG_HOST: '127.0.0.1',
    POSTGRES_HOST_PORT: '55432',
    POSTGRES_DB: 'agentdb',
    AGENTDB_API_PRODUCT_PORT: '18080',
    AGENTDB_API_PROBE_PORT: '18081',
    AGENTDB_COORDINATOR_PRODUCT_PORT: '18082',
    AGENTDB_COORDINATOR_PROBE_PORT: '18083',
    AGENTDB_OIDC_ISSUER: 'agentdb.local',
    AGENTDB_OIDC_AUDIENCE: 'agentdb-api',
    AGENTDB_OIDC_ALGORITHMS: 'RS256',
    AGENTDB_OIDC_JWKS_URI: 'https://idp.example/.well-known/jwks.json',
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
    AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:9000',
    AGENTDB_OBJECT_STORE_BUCKET: 'agentdb-artifacts',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'secret-key',
    AGENTDB_PASSWORD_agentdb_api: 'api-core',
    AGENTDB_PASSWORD_agentdb_queue_api: 'api-queue',
    AGENTDB_PASSWORD_agentdb_coordinator: 'coord-core',
    AGENTDB_PASSWORD_agentdb_queue_coordinator: 'coord-queue',
    AGENTDB_PASSWORD_agentdb_migrator: 'migrator',
    AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue-migrator',
    AGENTDB_TELEMETRY_EXPORTER: 'none',
    AGENTDB_RECOVERY_MODE: 'active',
    ...overrides,
  };
}

describe('runtime boundary hardening', () => {
  it('splits compose service credentials by role', async () => {
    const compose = await readFile(join(root, 'infra/compose/standalone.yaml'), 'utf8');
    const migratorEnv = compose.slice(
      compose.indexOf('x-agentdb-migrator-env:'),
      compose.indexOf('x-agentdb-api-env:'),
    );
    const apiEnv = compose.slice(
      compose.indexOf('x-agentdb-api-env:'),
      compose.indexOf('x-agentdb-coordinator-env:'),
    );
    const coordinatorEnv = compose.slice(
      compose.indexOf('x-agentdb-coordinator-env:'),
      compose.indexOf('services:'),
    );
    expect(migratorEnv).toMatch(/AGENTDB_PASSWORD_agentdb_migrator/);
    expect(migratorEnv).not.toMatch(/AGENTDB_WORKER_CREDENTIAL/);
    expect(migratorEnv).not.toMatch(/AGENTDB_PROVIDER_CALLBACK_SECRET/);
    expect(migratorEnv).not.toMatch(/AGENTDB_PASSWORD_agentdb_api/);
    expect(migratorEnv).not.toMatch(/AGENTDB_PASSWORD_agentdb_coordinator/);
    expect(apiEnv).toMatch(/AGENTDB_PASSWORD_agentdb_api/);
    expect(apiEnv).not.toMatch(/POSTGRES_PASSWORD/);
    expect(apiEnv).not.toMatch(/AGENTDB_PASSWORD_agentdb_migrator/);
    expect(apiEnv).not.toMatch(/AGENTDB_PASSWORD_agentdb_coordinator/);
    expect(coordinatorEnv).toMatch(/AGENTDB_PASSWORD_agentdb_coordinator/);
    expect(coordinatorEnv).not.toMatch(/POSTGRES_PASSWORD/);
    expect(coordinatorEnv).not.toMatch(/AGENTDB_WORKER_CREDENTIAL/);
    expect(coordinatorEnv).not.toMatch(/AGENTDB_PROVIDER_CALLBACK_SECRET/);
    expect(coordinatorEnv).not.toMatch(/AGENTDB_PASSWORD_agentdb_api/);
    expect(compose).toMatch(/migrator:[\s\S]*<<: \*agentdb-migrator-env/);
    expect(compose).toMatch(/api:[\s\S]*<<: \*agentdb-api-env/);
    expect(compose).toMatch(/coordinator:[\s\S]*<<: \*agentdb-coordinator-env/);
  });

  it('scopes packaged runtime env secrets to each service role', () => {
    const config = assertValidDeploymentConfig(loadDeploymentConfig({ env: validEnv() }));
    const apiEnv = runtimeEnvFromConfig(config, validEnv(), 'api');
    const coordinatorEnv = runtimeEnvFromConfig(config, validEnv(), 'coordinator');
    expect(apiEnv['AGENTDB_PASSWORD_agentdb_api']).toBe('api-core');
    expect(apiEnv['AGENTDB_WORKER_CREDENTIAL']).toBe('worker-secret');
    expect(apiEnv['AGENTDB_PASSWORD_agentdb_coordinator']).toBeUndefined();
    expect(coordinatorEnv['AGENTDB_PASSWORD_agentdb_coordinator']).toBe('coord-core');
    expect(coordinatorEnv['AGENTDB_WORKER_CREDENTIAL']).toBeUndefined();
    expect(coordinatorEnv['AGENTDB_PROVIDER_CALLBACK_SECRET']).toBeUndefined();
  });

  it('rejects unauthenticated oversized provider callbacks with 413', async () => {
    const store = createLocalArtifactStore(await mkdtemp(join(tmpdir(), 'agentdb-boundary-')));
    const pool = {
      connect: async () => ({
        query: async () => ({ rows: [] }),
        release: () => undefined,
      }),
    } as unknown as pg.Pool;
    const server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool),
      auth: createIntegrationTestAuthPorts(pool),
      port: 0,
      host: '127.0.0.1',
      artifacts: createApiTransfer(store),
    });
    await server.listen();
    const address = server.address();
    const port = Number(new URL(String(address)).port);
    const oversized = 'x'.repeat(MAX_PROVIDER_CALLBACK_BODY_BYTES + 1);
    const response = await fetch(`http://127.0.0.1:${port}/v1/provider-callbacks/test`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(oversized)),
      },
      body: oversized,
    });
    expect(response.status).toBe(413);
    await server.close();
  });

  it('verifyHandle rejects missing object bytes before finalize commits', async () => {
    const store = createLocalArtifactStore(await mkdtemp(join(tmpdir(), 'agentdb-finalize-')));
    const transfer = createApiTransfer(store);
    const sha256 = createHash('sha256').update('', 'utf8').digest('hex');
    await expect(transfer.verifyHandle('missing-handle', { sha256, size: 0 })).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
