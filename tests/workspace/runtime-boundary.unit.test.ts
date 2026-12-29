import { createHash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertValidDeploymentConfig, loadDeploymentConfig } from '@agentdb/deployment';
import {
  createApiTransfer,
  createLocalArtifactStore,
} from '../../packages/artifact-store/src/index.ts';
import { runtimeEnvFromConfig } from '../../services/agentdb/src/wiring/env.ts';
import {
  buildArtifactStoreRuntime,
  artifactStoreReadinessCheck,
} from '../../services/agentdb/src/wiring/artifact-store-runtime.ts';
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
    AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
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
    expect(migratorEnv).toMatch(/AGENTDB_PASSWORD_agentdb_api/);
    expect(migratorEnv).toMatch(/AGENTDB_PASSWORD_agentdb_coordinator/);
    expect(migratorEnv).not.toMatch(/AGENTDB_WORKER_CREDENTIAL/);
    expect(migratorEnv).not.toMatch(/AGENTDB_PROVIDER_CALLBACK_SECRET/);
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

  it('mounts one owned artifact volume on every service that touches the filesystem store', async () => {
    const compose = await readFile(join(root, 'infra/compose/standalone.yaml'), 'utf8');
    const dockerfile = await readFile(join(root, 'infra/service/Dockerfile'), 'utf8');
    expect(compose).toMatch(/AGENTDB_ARTIFACT_STORE: \$\{AGENTDB_ARTIFACT_STORE:-filesystem\}/);
    expect(compose).toMatch(/AGENTDB_ARTIFACT_ROOT: \/var\/lib\/agentdb\/artifacts/);
    for (const command of ['migrate', 'api', 'coordinator']) {
      expect(compose).toMatch(
        new RegExp(
          String.raw`command: \['${command}'\]\s+volumes:\s+- artifact_data:/var/lib/agentdb/artifacts`,
        ),
      );
    }
    expect(compose).toMatch(
      /artifact_data:\s+name: \$\{AGENTDB_ARTIFACTS_VOLUME:\?start the stack with node scripts\/agentdb\.mjs\}/,
    );
    expect(dockerfile).toMatch(
      /install -d -o agentdb -g node -m 0700 \/var\/lib\/agentdb\/artifacts/,
    );
  });

  it('lets the service image build trust an optional proxy CA build secret', async () => {
    const dockerfile = await readFile(join(root, 'infra/service/Dockerfile'), 'utf8');
    expect(dockerfile).toMatch(
      /RUN --mount=type=secret,id=proxy_ca \\\n\s+if \[ -f \/run\/secrets\/proxy_ca \]; then export NODE_EXTRA_CA_CERTS=\/run\/secrets\/proxy_ca; fi; \\\n\s+pnpm install --frozen-lockfile/,
    );
  });

  it('passes the filesystem backend to runtimes without object-store credentials', () => {
    const env = validEnv({
      AGENTDB_ARTIFACT_STORE: 'filesystem',
      AGENTDB_ARTIFACT_ROOT: join(tmpdir(), 'agentdb-artifacts'),
    });
    const config = assertValidDeploymentConfig(loadDeploymentConfig({ env }));
    for (const service of ['api', 'coordinator'] as const) {
      const runtimeEnv = runtimeEnvFromConfig(config, env, service);
      expect(runtimeEnv['AGENTDB_ARTIFACT_STORE']).toBe('filesystem');
      expect(runtimeEnv['AGENTDB_ARTIFACT_ROOT']).toBe(join(tmpdir(), 'agentdb-artifacts'));
      expect(runtimeEnv['AGENTDB_OBJECT_STORE_ACCESS_KEY']).toBeUndefined();
      expect(runtimeEnv['AGENTDB_OBJECT_STORE_SECRET_KEY']).toBeUndefined();
      expect(runtimeEnv['AGENTDB_OBJECT_STORE_ENDPOINT']).toBeUndefined();
    }
    const s3Config = assertValidDeploymentConfig(loadDeploymentConfig({ env: validEnv() }));
    const s3Env = runtimeEnvFromConfig(s3Config, validEnv(), 'coordinator');
    expect(s3Env['AGENTDB_ARTIFACT_STORE']).toBe('s3');
    expect(s3Env['AGENTDB_ARTIFACT_ROOT']).toBeUndefined();
    expect(s3Env['AGENTDB_OBJECT_STORE_SECRET_KEY']).toBe('secret-key');
  });

  it('refuses startup and reports not ready when the artifact root is unusable', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'agentdb-artifact-root-'));
    const runtimeFor = (artifactRoot: string) => {
      const env = validEnv({
        AGENTDB_ARTIFACT_STORE: 'filesystem',
        AGENTDB_ARTIFACT_ROOT: artifactRoot,
      });
      return buildArtifactStoreRuntime(
        assertValidDeploymentConfig(loadDeploymentConfig({ env })),
        env,
      );
    };
    try {
      await expect(runtimeFor(join(parent, 'missing')).assertReady()).rejects.toThrow(
        /filesystem artifact store at .* unavailable: .*does not exist/,
      );
      const file = join(parent, 'not-a-directory');
      await writeFile(file, 'x');
      await expect(runtimeFor(file).assertReady()).rejects.toThrow(/not a directory/);

      const runtime = runtimeFor(parent);
      await expect(runtime.assertReady()).resolves.toBeUndefined();
      const check = artifactStoreReadinessCheck(runtime.probe);
      await expect(check()).resolves.toBeUndefined();
      await rm(parent, { recursive: true, force: true });
      await expect(check()).rejects.toThrow(/does not exist/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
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
    await expect(
      transfer.verifyHandle('missing-handle', { sha256, size: 0 }),
    ).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('excludes env files, keys, secrets, and receipts from the service Docker build context', async () => {
    const dockerignore = await readFile(join(root, '.dockerignore'), 'utf8');
    for (const pattern of ['.env', '.env.*', '*.pem', '*.key', 'secrets', 'receipts']) {
      expect(dockerignore.split(/\r?\n/)).toContain(pattern);
    }
  });

  it('hardens every standalone compose service with init, read_only, cap_drop ALL, tmpfs, and no-new-privileges', async () => {
    const compose = await readFile(join(root, 'infra/compose/standalone.yaml'), 'utf8');
    expect(compose.match(/^\s+init: true$/gm)).toHaveLength(5);
    expect(compose.match(/^\s+read_only: true$/gm)).toHaveLength(5);
    expect(compose.match(/^\s+cap_drop:\r?\n\s+- ALL$/gm)).toHaveLength(5);
    expect(compose.match(/^\s+security_opt:\r?\n\s+- no-new-privileges:true$/gm)).toHaveLength(5);
    expect(compose).toContain('/var/run/postgresql:rw,nosuid,nodev,size=16m');
  });

  it('pins every third-party GitHub Action across workflows to a full 40-character commit SHA', async () => {
    for (const name of ['ci.yml', 'staging.yml', 'images.yml', 'operator-lifecycle.yml']) {
      const text = await readFile(join(root, '.github/workflows', name), 'utf8');
      for (const match of text.matchAll(/uses:\s+([^\s#]+)/g)) {
        const ref = match[1]!;
        if (ref.startsWith('./')) continue;
        expect(ref, `${name}: ${ref}`).toMatch(/@[0-9a-f]{40}$/);
      }
    }
  });
});
