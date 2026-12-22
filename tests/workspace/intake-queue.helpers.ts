import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { expect } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';

/**
 * Fixture for the intake suites on core.queue (migration 20261218000500): a fresh
 * PostgreSQL 17 with the migrated chain, one tenant with an administrator, a member, two
 * definitions with active deployments, a retired successor installation and a pool worker.
 * Set AGENTDB_EXTERNAL_PG=1 to use a running server.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_processing_items_pg17_do_not_print';
let testPort = '55451';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
let containerName = `agentdb-intake-${randomUUID().slice(0, 8)}`;

export type Row = Record<string, unknown>;
export type Gucs = Record<string, string>;

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(external ? (process.env['AGENTDB_EXTERNAL_PG_PORT'] ?? '55447') : testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

const superConfig = () => roleConfig('agentdb_local', 'replace-me-local-only');

export async function admin(sql: string, values: unknown[] = []): Promise<pg.QueryResult> {
  const client = new pg.Client(superConfig());
  await client.connect();
  try {
    return await client.query(sql, values);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const env of [
    'POSTGRES_USER=agentdb_local',
    'POSTGRES_PASSWORD=replace-me-local-only',
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', env);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 60_000;
  let ready = 0;
  while (Date.now() < deadline) {
    const ok = await admin('SELECT 1')
      .then(() => true)
      .catch(() => false);
    // The official image restarts once after initdb; require two consecutive successes.
    ready = ok ? ready + 1 : 0;
    if (ready >= 2) return;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  throw new Error(`PostgreSQL container ${containerName} did not become ready in time`);
}

/** Inserts a fixture row; required columns the fixture does not name get a neutral value. */
async function seed(client: pg.Client, table: string, values: Row): Promise<void> {
  const columns = await client.query<{ column_name: string; data_type: string; fill: boolean }>(
    `SELECT column_name, data_type,
            is_nullable = 'NO' AND column_default IS NULL AND is_identity = 'NO' AS fill
       FROM information_schema.columns WHERE table_schema = 'core' AND table_name = $1`,
    [table],
  );
  const row: Row = {};
  for (const column of columns.rows) {
    if (column.column_name in values) row[column.column_name] = values[column.column_name];
    else if (column.fill && column.data_type === 'text')
      row[column.column_name] = `fixture-${column.column_name}-${randomUUID().slice(0, 8)}`;
    else if (column.fill && column.data_type === 'jsonb') row[column.column_name] = {};
  }
  const names = Object.keys(row);
  await client.query(
    `INSERT INTO core.${table} (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})`,
    names.map((name) => row[name]),
  );
}

let api: pg.Pool;
export const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export const hash = (text: string) => createHash('sha256').update(text, 'utf8').digest();

export async function inTx<T>(gucs: Gucs, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await api.connect();
  try {
    await client.query('BEGIN');
    for (const [key, value] of Object.entries(gucs))
      await client.query('SELECT set_config($1, $2, true)', [key, value]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function call(gucs: Gucs, sql: string, values: unknown[] = []): Promise<Row> {
  return inTx(gucs, async (client) => {
    const result = await client.query<{ r: Row }>(`SELECT ${sql} AS r`, values);
    return result.rows[0]!.r;
  });
}

export const ids = {
  tenant: randomUUID(),
  otherTenant: randomUUID(),
  admin: randomUUID(),
  member: randomUUID(),
  worker: randomUUID(),
  workerRow: randomUUID(),
  publisher: randomUUID(),
  pool: randomUUID(),
  defA: randomUUID(),
  defB: randomUUID(),
  versionA: randomUUID(),
  versionB: randomUUID(),
  instA: randomUUID(),
  instA2: randomUUID(),
  instB: randomUUID(),
  depA: randomUUID(),
  depA2: randomUUID(),
  depB: randomUUID(),
};
export const tenantCtx = (principal: string, tenant = ids.tenant): Gucs => ({
  'agentdb.scope': 'tenant',
  'agentdb.tenant_id': tenant,
  'agentdb.principal_id': principal,
});
export const asAdmin = tenantCtx(ids.admin);
export const asMember = tenantCtx(ids.member);

export async function artifact(
  content: string,
  createdBy: string = ids.admin,
): Promise<{ artifactId: string; sha256: string }> {
  const artifactId = randomUUID();
  const client = new pg.Client(superConfig());
  await client.connect();
  try {
    await seed(client, 'artifacts', {
      tenant_id: ids.tenant,
      artifact_id: artifactId,
      content_sha256: hash(content),
      byte_size: Buffer.byteLength(content),
      media_type: 'application/json',
      storage_backend: 'inline',
      storage_handle: `inline:${artifactId}`,
      classification: 'internal',
      status: 'finalized',
      created_by_principal_id: createdBy,
      finalized_at: new Date(),
    });
  } finally {
    await client.end();
  }
  return { artifactId, sha256: sha(content) };
}

export async function admission(content: string, extra: Row = {}): Promise<Row> {
  const source = await artifact(content);
  return {
    namespace: 'intake.test',
    sourceArtifactId: source.artifactId,
    contentSha256: source.sha256,
    configurationSha256: sha('configuration-v1'),
    definitionId: ids.defA,
    maxAttempts: 3,
    retryDelaySeconds: 30,
    ...extra,
  };
}

export async function admit(gucs: Gucs, body: Row, key = randomUUID()): Promise<Row> {
  return call(gucs, 'core.cmd_admit_processing_intake($1::jsonb, $2, $3)', [
    body,
    key,
    hash(JSON.stringify(body)),
  ]);
}

export async function queueRow(itemId: string): Promise<Row> {
  const result = await admin('SELECT * FROM core.queue WHERE item_id = $1', [itemId]);
  return result.rows[0] as Row;
}

/** Stands in for the worker claim (000450): the row becomes `claimed` with one live attempt. */
export async function claim(itemId: string): Promise<{ attemptId: string; generation: number }> {
  const client = new pg.Client(superConfig());
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('agentdb.scope', 'worker', true),
      set_config('agentdb.tenant_id', $1, true), set_config('agentdb.principal_id', $2, true)`,
      [ids.tenant, ids.worker],
    );
    const claimed = await client.query<{ run_id: string; generation: number }>(
      `UPDATE core.queue SET state = 'claimed', attempt_count = attempt_count + 1
        WHERE item_id = $1 AND state = 'ready' RETURNING run_id, generation`,
      [itemId],
    );
    expect(claimed.rowCount).toBe(1);
    const { run_id: runId, generation } = claimed.rows[0]!;
    const attemptId = randomUUID();
    await seed(client, 'work_attempts', {
      tenant_id: ids.tenant,
      attempt_id: attemptId,
      work_item_id: itemId,
      run_id: runId,
      worker_id: ids.workerRow,
      generation,
      attempt_token_sha256: hash(attemptId),
      lifecycle: 'active',
      lease_expires_at: new Date(Date.now() + 600_000),
    });
    await client.query('COMMIT');
    return { attemptId, generation };
  } finally {
    await client.end();
  }
}

export async function settle(
  attempt: { attemptId: string; generation: number },
  outcome: string,
  reasonCode: string,
): Promise<Row> {
  const result = await artifact(`result-${randomUUID()}`);
  const body = {
    attemptId: attempt.attemptId,
    generation: attempt.generation,
    outcome,
    reasonCode,
    resultArtifactId: result.artifactId,
  };
  return call(
    {
      'agentdb.scope': 'worker',
      'agentdb.tenant_id': ids.tenant,
      'agentdb.principal_id': ids.worker,
      'agentdb.attempt_id': attempt.attemptId,
    },
    'core.cmd_settle_processing_attempt($1::jsonb, $2, $3)',
    [body, randomUUID(), hash(JSON.stringify(body))],
  );
}

export async function startIntakeDatabase(port: string, name: string): Promise<void> {
  testPort = process.env['AGENTDB_INTAKE_TEST_PORT'] ?? port;
  containerName = `agentdb-${name}-${randomUUID().slice(0, 8)}`;
  const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
  if (!external) await startEphemeralPostgres();
  for (const sql of provisionRoleStatements(env)) await admin(sql);
  await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
  await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
  api = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
  api.on('error', () => undefined);

  const client = new pg.Client(superConfig());
  await client.connect();
  try {
    for (const [tenant, slug] of [
      [ids.tenant, 'intake-a'],
      [ids.otherTenant, 'intake-b'],
    ])
      await seed(client, 'tenants', {
        tenant_id: tenant,
        slug,
        display_name: slug,
        lifecycle: 'active',
      });
    for (const [principal, kind] of [
      [ids.admin, 'user'],
      [ids.member, 'user'],
      [ids.worker, 'service'],
      [ids.publisher, 'service'],
    ])
      await seed(client, 'principals', {
        principal_id: principal,
        kind,
        display_name: `fixture ${kind}`,
        status: 'active',
      });
    for (const [principal, role] of [
      [ids.admin, 'tenant_admin'],
      [ids.member, 'member'],
    ])
      await seed(client, 'memberships', {
        tenant_id: ids.tenant,
        principal_id: principal,
        role_name: role,
      });
    await seed(client, 'publishers', {
      tenant_id: ids.tenant,
      publisher_id: ids.publisher,
      slug: 'publisher',
      display_name: 'publisher',
    });
    for (const [def, version, slug] of [
      [ids.defA, ids.versionA, 'agent-a'],
      [ids.defB, ids.versionB, 'agent-b'],
    ]) {
      await seed(client, 'agent_definitions', {
        tenant_id: ids.tenant,
        definition_id: def,
        publisher_id: ids.publisher,
        slug,
        display_name: slug,
      });
      await seed(client, 'agent_versions', {
        tenant_id: ids.tenant,
        version_id: version,
        definition_id: def,
        semantic_version: '1.0.0',
        status: 'published',
      });
    }
    await seed(client, 'deployment_pools', {
      tenant_id: ids.tenant,
      pool_id: ids.pool,
      slug: 'pool',
      display_name: 'pool',
    });
    for (const [inst, def, version, lifecycle] of [
      [ids.instA, ids.defA, ids.versionA, 'active'],
      // A superseded installation of the same definition; v2 has no 'retained' lifecycle.
      [ids.instA2, ids.defA, ids.versionA, 'retired'],
      [ids.instB, ids.defB, ids.versionB, 'active'],
    ])
      await seed(client, 'agent_installations', {
        tenant_id: ids.tenant,
        installation_id: inst,
        definition_id: def,
        version_id: version,
        principal_id: ids.worker,
        lifecycle,
      });
    const definitionColumns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'core' AND table_name = 'agent_deployments'`,
    );
    const routed = definitionColumns.rows.map((r) => r.column_name);
    for (const [dep, def, inst, lifecycle] of [
      [ids.depA, ids.defA, ids.instA, 'active'],
      [ids.depA2, ids.defA, ids.instA2, 'retired'],
      [ids.depB, ids.defB, ids.instB, 'active'],
    ]) {
      const row: Row = {
        tenant_id: ids.tenant,
        deployment_id: dep,
        definition_id: def,
        installation_id: inst,
        pool_id: ids.pool,
        lifecycle,
      };
      // A deployment still naming its definition's routing key takes the definition's own.
      for (const column of routed)
        if (!(column in row) && column !== 'version' && !column.endsWith('_at')) {
          const value = await client.query(
            `SELECT to_jsonb(d) -> $3 AS v FROM core.agent_definitions d
              WHERE tenant_id = $1 AND definition_id = $2`,
            [ids.tenant, def, column],
          );
          const v = value.rows[0]?.v;
          if (v !== null && v !== undefined) row[column] = v;
        }
      await seed(client, 'agent_deployments', row);
    }
    await seed(client, 'pool_workers', {
      tenant_id: ids.tenant,
      worker_id: ids.workerRow,
      pool_id: ids.pool,
      principal_id: ids.worker,
      worker_name: 'worker-1',
      token_sha256: hash(`worker-token-${ids.workerRow}`),
      status: 'active',
    });
  } finally {
    await client.end();
  }
}

export async function stopIntakeDatabase(): Promise<void> {
  await api?.end();
  if (!external) await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
}
