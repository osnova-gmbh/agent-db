// A coordinator process for tests/workspace/tenant-purge.postgres.test.ts: it runs one
// tenant purge pass with the built runner (pnpm build) and prints the number of finished
// tenants as JSON. With TENANT_PURGE_KILL_AFTER_ROWS=<n> it SIGKILLs itself right after
// the n-th committed rows batch of TENANT_PURGE_KILL_TENANT, so the test can prove that a
// real process death (no catch, no finally, no claim release) is recovered by a restart.
import pg from 'pg';
import {
  createCoordinatorRetention,
  createLocalArtifactStore,
} from '../../../packages/artifact-store/dist/index.js';
import { createCoordinatorCommandPort } from '../../../packages/database/dist/commands/coordinator.js';
import { createPgBossAdapters } from '../../../packages/queue-pgboss/dist/index.js';
import { purgeDeletingTenants } from '../../../services/coordinator/dist/tenant-purge.js';

const env = process.env;
const required = (name) => {
  const value = env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const connection = {
  host: '127.0.0.1',
  port: Number(required('TENANT_PURGE_DB_PORT')),
  database: required('TENANT_PURGE_DB_NAME'),
  password: required('TENANT_PURGE_DB_PASSWORD'),
};
const instanceId = required('TENANT_PURGE_INSTANCE_ID');
const killTenant = env['TENANT_PURGE_KILL_TENANT'];
const killAfterRows = Number(env['TENANT_PURGE_KILL_AFTER_ROWS'] ?? '0');

const pool = new pg.Pool({ ...connection, user: 'agentdb_coordinator', max: 4 });
pool.on('error', () => undefined);
const adapters = createPgBossAdapters({ ...connection, user: 'agentdb_queue_coordinator' });

let rowsSteps = 0;
try {
  const finished = await purgeDeletingTenants(
    {
      commands: createCoordinatorCommandPort(pool, { instanceId }),
      artifacts: createCoordinatorRetention(
        createLocalArtifactStore(required('TENANT_PURGE_STORE_ROOT')),
      ),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
      jobs: adapters.createCoordinatorMaintenanceQueue(),
      signer: {
        kid: 'test-kid',
        sign: (fields) => ({ ...fields, kid: 'test-kid', alg: 'ML-DSA-65', signature: 'test' }),
      },
      instanceId,
    },
    {
      onStep: (step) => {
        if (
          killAfterRows > 0 &&
          step.tenantId === killTenant &&
          step.step === 'rows' &&
          ++rowsSteps === killAfterRows
        )
          process.kill(process.pid, 'SIGKILL');
      },
    },
  );
  process.stdout.write(`${JSON.stringify({ finished })}\n`);
} finally {
  await adapters.stop().catch(() => undefined);
  await pool.end().catch(() => undefined);
}
