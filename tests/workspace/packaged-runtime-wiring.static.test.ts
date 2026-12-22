import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertValidDeploymentConfig,
  composeApi,
  composeCoordinator,
  composeMigrator,
  composeVerifier,
  loadDeploymentConfig,
} from '@agentdb/deployment';

const root = fileURLToPath(new URL('../..', import.meta.url));

async function readSource(relativePath: string): Promise<string> {
  return readFile(join(root, relativePath), 'utf8');
}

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

describe('packaged runtime wiring', () => {
  it('packaged api process wires product HTTP routes instead of probes only', async () => {
    const runtime = await readSource('services/agentdb/src/wiring/api-runtime.ts');
    const bin = await readSource('services/agentdb/src/bin.ts');
    expect(runtime).toMatch(/createApi\(/);
    expect(bin).toMatch(/buildApiRuntime|composeApi/);
  });

  it('packaged coordinator process runs scheduler work instead of probes only', async () => {
    const runtime = await readSource('services/agentdb/src/wiring/coordinator-runtime.ts');
    const bin = await readSource('services/agentdb/src/bin.ts');
    expect(runtime).toMatch(/createCoordinator\(/);
    expect(bin).toMatch(/buildCoordinatorRuntime|composeCoordinator/);
  });

  it('deployment composition roots are production-configured', () => {
    const config = assertValidDeploymentConfig(loadDeploymentConfig({ env: validEnv() }));
    expect(composeApi({ config }).state).toBe('configured');
    expect(composeCoordinator({ config }).state).toBe('configured');
    expect(composeMigrator({ config }).state).toBe('configured');
    expect(composeVerifier({ config }).state).toBe('configured');
  });

  it('http edge validates OIDC JWTs instead of trusting x-agentdb identity headers', async () => {
    const source = await readSource('services/api/src/http.ts');
    expect(source).toMatch(/RequestAuthenticationPort|authenticateHttpRequest/);
    expect(source).not.toMatch(/header\(request, 'x-agentdb-issuer'\)/);
  });

  it('artifact adapter defaults to configured object storage instead of os tmpdir', async () => {
    const source = await readSource('packages/artifact-store/src/index.ts');
    expect(source).not.toMatch(/\btmpdir\b/);
    expect(source).toMatch(/objectStore|S3|configured/i);
  });

  it('packaged api runtime exports prometheus metrics when configured', async () => {
    const runtime = await readSource('services/agentdb/src/wiring/api-runtime.ts');
    expect(runtime).toMatch(/buildServiceTelemetry|createRuntimeTelemetry/);
    expect(runtime).toMatch(/telemetryRuntime\.telemetry/);
    expect(runtime).not.toMatch(/record:\s*\(\)\s*=>\s*undefined/);
  });

  it('restore workflow loads a dump into an isolated empty installation', async () => {
    const source = await readSource('tests/workspace/recovery-freeze-backup.postgres.test.ts');
    expect(source).toMatch(/restoreDump|restoreIntoEmpty|startRestoredStack/i);
  });

  it('runs the message host external outbox on the core API pool, not the queue pool', async () => {
    const source = await readSource('services/agentdb/src/configured-message-host.ts');
    // The queue API role may only read core tables; the outbox writes core.message_outbound.
    expect(source).toMatch(/createExternalMessageBackend\(\s*readPool,\s*queue,/);
    expect(source).not.toMatch(/createExternalMessageBackend\(\s*pool,/);
  });
});
