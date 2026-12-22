import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';

/**
 * Queue retention keys on the audited operator discard (discarded_at), never on the
 * failure text a worker reports: a worker that fails with the reason 'discarded' leaves an
 * undiscarded dead row, which retention never deletes. Set AGENTDB_EXTERNAL_PG=1 to use an
 * already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_queue_retention_discard_pg17_do_not_print';
const testPort = process.env['AGENTDB_RETENTION_DISCARD_TEST_PORT'] ?? '55464';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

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

async function admin(sql: string): Promise<void> {
  const client = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(name: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', name, '--cpus', '1', '--memory', '1g'];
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
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ok = await admin('SELECT 1')
      .then(() => true)
      .catch(() => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL container ${name} did not become ready in time`);
}

type Row = Record<string, unknown>;
type Claim = { attemptId: string; workItemId: string; generation: number };
type Worker = { tenant: string; principal: string; worker: string; pool: string };

const sha = (value: string) => createHash('sha256').update(value).digest();

describe('queue retention and the operator discard (M1)', () => {
  it('deletes operator-discarded dead rows only, never on worker failure text', async () => {
    const name = `agentdb-retention-discard-${randomUUID().slice(0, 8)}`;
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const api = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      const coordinator = new pg.Pool({ ...roleConfig('agentdb_coordinator'), max: 2 });
      // Fixture rows of authority tables are seeded by the superuser.
      const seed = new pg.Pool({ ...roleConfig('agentdb_local', 'replace-me-local-only'), max: 2 });
      for (const p of [api, coordinator, seed]) p.on('error', () => undefined);
      try {
        const columns = new Map<string, Set<string>>();
        const cols = await seed.query(
          `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='core'`,
        );
        for (const r of cols.rows as Array<{ table_name: string; column_name: string }>) {
          if (!columns.has(r.table_name)) columns.set(r.table_name, new Set());
          columns.get(r.table_name)!.add(r.column_name);
        }
        // Insert only the columns the table has, so the fixture does not depend on columns
        // that other reconcile slices remove (the legacy routing name of 000300).
        const insert = async (table: string, row: Row) => {
          const keys = Object.keys(row).filter((k) => columns.get(table)?.has(k));
          await seed.query(
            `INSERT INTO core.${table} (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')})`,
            keys.map((k) => row[k]),
          );
        };
        const owner = (sql: string, values: unknown[] = []) => seed.query(sql, values);

        const tenantA = randomUUID();
        const slugOf = (id: string) => 't' + id.replace(/-/g, '').slice(0, 12);
        type Agent = { definition: string; installation: string; version: string };
        const definition = async (tenant: string, pool: string, label: string) => {
          const publisher = randomUUID();
          const def = randomUUID();
          const version = randomUUID();
          const installation = randomUUID();
          const principal = randomUUID();
          await insert('publishers', {
            tenant_id: tenant,
            publisher_id: publisher,
            slug: 'p' + label,
            display_name: label,
          });
          await insert('agent_definitions', {
            tenant_id: tenant,
            definition_id: def,
            publisher_id: publisher,
            slug: 'd' + label,
            display_name: label,
            queue_name: 'q.' + label,
          });
          await insert('agent_versions', {
            tenant_id: tenant,
            version_id: version,
            definition_id: def,
            semantic_version: '1.0.0',
            status: 'published',
            artifact_digest: sha(label),
          });
          await insert('principals', {
            principal_id: principal,
            kind: 'agent',
            display_name: label,
          });
          await insert('agent_installations', {
            tenant_id: tenant,
            installation_id: installation,
            definition_id: def,
            version_id: version,
            principal_id: principal,
          });
          await insert('agent_deployments', {
            tenant_id: tenant,
            definition_id: def,
            installation_id: installation,
            pool_id: pool,
            queue_name: 'q.' + label,
          });
          return { definition: def, installation, version };
        };
        const poolFor = async (tenant: string, label: string) => {
          const pool = randomUUID();
          await insert('deployment_pools', {
            tenant_id: tenant,
            pool_id: pool,
            slug: 'pool' + label,
            display_name: label,
          });
          return pool;
        };
        const enroll = async (tenant: string, pool: string, label: string) => {
          const principal = randomUUID();
          const worker = randomUUID();
          await insert('principals', {
            principal_id: principal,
            kind: 'service',
            display_name: label,
          });
          await insert('pool_workers', {
            tenant_id: tenant,
            worker_id: worker,
            pool_id: pool,
            principal_id: principal,
            worker_name: label,
            token_sha256: sha('worker-token-' + label),
          });
          return { tenant, principal, worker, pool } as Worker;
        };
        await insert('tenants', {
          tenant_id: tenantA,
          slug: slugOf(tenantA),
          display_name: 'Tenant A',
        });
        const poolA = await poolFor(tenantA, 'a');
        const a1 = await definition(tenantA, poolA, 'alpha');
        const wA = await enroll(tenantA, poolA, 'worker-a');

        // Queue rows are produced by admission and intake commands of other slices; the
        // fixture writes them directly with their run.
        const enqueue = async (
          tenant: string,
          agent: Agent,
          opts: {
            kind?: 'work' | 'intake';
            priority?: number;
            maxAttempts?: number;
            availableAt?: string;
          } = {},
        ) => {
          const item = randomUUID();
          const kind = opts.kind ?? 'work';
          let run: string | null = null;
          if (kind === 'work') {
            run = randomUUID();
            await insert('runs', {
              tenant_id: tenant,
              run_id: run,
              installation_id: agent.installation,
              definition_id: agent.definition,
              version_id: agent.version,
            });
          }
          await insert('queue', {
            tenant_id: tenant,
            item_id: item,
            definition_id: agent.definition,
            installation_id: agent.installation,
            kind,
            source_id: kind === 'intake' ? randomUUID() : null,
            external_key: kind === 'intake' ? 'mail-' + item : null,
            run_id: run,
            root_item_id: item,
            priority: opts.priority ?? 100,
            max_attempts: opts.maxAttempts ?? 5,
            available_at: opts.availableAt ?? new Date(Date.now() - 1000).toISOString(),
            payload: { input: { artifactId: item, sha256: 'a'.repeat(64) } },
          });
          return item;
        };

        // A worker request: worker scope with the tenant and principal its credential derives.
        const asWorker = async <T>(
          w: Worker,
          fn: (c: pg.PoolClient) => Promise<T>,
          attempt?: string,
        ): Promise<T> => {
          const c = await api.connect();
          try {
            await c.query('BEGIN');
            await c.query(
              `SELECT set_config('agentdb.scope','worker',true), set_config('agentdb.tenant_id',$1,true),
                      set_config('agentdb.principal_id',$2,true), set_config('agentdb.worker_id',$3,true),
                      set_config('agentdb.attempt_id',$4,true)`,
              [w.tenant, w.principal, w.worker, attempt ?? ''],
            );
            const result = await fn(c);
            await c.query('COMMIT');
            return result;
          } catch (error) {
            await c.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            c.release();
          }
        };
        const call = async (w: Worker, sql: string, values: unknown[], attempt?: string) =>
          asWorker(
            w,
            async (c) => Object.values((await c.query(sql, values)).rows[0] ?? {})[0] as Row | null,
            attempt,
          );
        const claim = async (w: Worker, dispatch: string | null = null, key = randomUUID()) =>
          (await call(w, 'SELECT core.cmd_claim_work($1,$2,$3,$4)', [
            randomUUID(),
            dispatch,
            key,
            sha('claim-' + key),
          ])) as Claim | null;
        const sweep = async (fn: string, args: unknown[] = []) => {
          const c = await coordinator.connect();
          try {
            const placeholders = args.map((_, i) => '$' + (i + 1)).join(',');
            return (await c.query(`SELECT core.${fn}(${placeholders}) AS r`, args)).rows[0].r;
          } finally {
            c.release();
          }
        };
        const item = async (tenant: string, id: string) =>
          (
            await owner(
              'SELECT state, generation, attempt_count, dead_reason, run_id, payload FROM core.queue WHERE tenant_id=$1 AND item_id=$2',
              [tenant, id],
            )
          ).rows[0];

        const ops = randomUUID();
        await insert('principals', {
          principal_id: ops,
          kind: 'platform_admin',
          display_name: 'Ops',
        });
        // One dead row per case, each claimed and failed by the worker without a retry.
        const deadRow = async (reason: string) => {
          const id = await enqueue(tenantA, a1);
          const c = (await claim(wA))!;
          expect(c.workItemId).toBe(id);
          const key = randomUUID();
          await call(
            wA,
            'SELECT core.cmd_fail_attempt($1,$2,$3,$4,$5,$6)',
            [c.attemptId, c.generation, key, sha('fail-' + key), reason, false],
            c.attemptId,
          );
          return id;
        };
        const forged = await deadRow('discarded');
        const plain = await deadRow('poison payload');
        const discarded = await deadRow('poison payload');
        expect(await item(tenantA, forged)).toMatchObject({
          state: 'dead',
          dead_reason: 'discarded',
        });
        // The audited operator discard sets discarded_at.
        const key = randomUUID();
        await withTenantGucTransaction(
          api,
          { scope: 'platform', principalId: ops, tenantId: tenantA },
          (c) =>
            c.query('SELECT core.cmd_discard_queue_item($1, $2, $3, $4)', [
              discarded,
              'operator discard',
              key,
              sha('discard-' + key),
            ]),
        );
        const discardedAt = async (id: string) =>
          (
            await owner('SELECT discarded_at FROM core.queue WHERE tenant_id=$1 AND item_id=$2', [
              tenantA,
              id,
            ])
          ).rows[0]?.['discarded_at'];
        expect(await discardedAt(forged)).toBeNull();
        expect(await discardedAt(discarded)).not.toBeNull();
        // The sweep runs as the owner without a temporary relation the caller could shadow.
        const fn = await owner(
          `SELECT proconfig, prosrc ~* '\\mtemp\\M' AS uses_temp FROM pg_proc
            WHERE oid = 'core.sweep_queue_retention(integer,interval)'::regprocedure`,
        );
        expect(fn.rows[0]).toEqual({
          proconfig: ['search_path=pg_catalog, pg_temp'],
          uses_temp: false,
        });
        // Inside the window nothing goes.
        expect(await sweep('sweep_queue_retention', [1000, '7 days'])).toBe(0);
        // Past the window: only the operator-discarded row is deleted.
        await owner(
          `UPDATE core.queue SET updated_at = clock_timestamp() - interval '30 days',
             dead_at = clock_timestamp() - interval '30 days',
             discarded_at = CASE WHEN discarded_at IS NOT NULL THEN clock_timestamp() - interval '8 days' END
           WHERE tenant_id = $1 AND item_id = ANY($2::uuid[])`,
          [tenantA, [forged, plain, discarded]],
        );
        expect(await sweep('sweep_queue_retention', [1000, '7 days'])).toBe(1);
        expect(await item(tenantA, discarded)).toBeUndefined();
        // Undiscarded dead rows are never deleted, whatever their reason text or age.
        expect(await sweep('sweep_queue_retention', [1000, '0 seconds'])).toBe(0);
        expect(await item(tenantA, forged)).toMatchObject({
          state: 'dead',
          dead_reason: 'discarded',
        });
        expect(await item(tenantA, plain)).toMatchObject({ state: 'dead' });
      } finally {
        await api.end();
        await coordinator.end();
        await seed.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
