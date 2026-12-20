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
import { dispatchM2Command } from '../../packages/database/src/commands/dispatch-m2.ts';
import { dispatchModuleQuery } from '../../packages/database/src/commands/modules.ts';
import { dispatchInstallationControlCommand } from '../../packages/database/src/commands/installation-control.ts';
import { assertRecoveryActive } from '../../packages/database/src/commands/recovery.ts';

/**
 * T1444 on a migrated PG17 as agentdb_api: the publication commands the deploy path calls
 * (publisher -> definition -> version -> pool -> pool worker -> installation -> deployment),
 * the installation successor's per-installation worker token and its verification, the
 * cohort transition, and the worker readiness and empty-claim helpers. Every function was
 * dropped by the PG17 baseline rewrite and restored by migration 20261220000000.
 * Set AGENTDB_TEST_EXTERNAL_PG_PORT to reuse an already running server.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_publication_worker_path_pg17_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_PUBLICATION_TEST_PORT'] ?? '55471';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function startEphemeralPostgres(containerName: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = [
    'run',
    '-d',
    '--rm',
    '--name',
    containerName,
    '--cpus',
    '1',
    '--memory',
    '1g',
    '-p',
    `127.0.0.1:${testPort}:5432`,
    '-e',
    'POSTGRES_USER=agentdb_local',
    '-e',
    'POSTGRES_PASSWORD=replace-me-local-only',
    '-e',
    'POSTGRES_DB=agentdb',
    '-e',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    '-e',
    'LANG=C.UTF-8',
    '-e',
    'LC_ALL=C.UTF-8',
  ];
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
    const ok = await probe.connect().then(
      () => probe.end().then(() => true),
      () =>
        probe.end().then(
          () => false,
          () => false,
        ),
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

async function adminSql(statements: readonly string[]): Promise<void> {
  const admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await admin.connect();
  try {
    for (const sql of statements) await admin.query(sql);
  } finally {
    await admin.end();
  }
}

type Row = Record<string, unknown>;
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('PG17 publication, cohort and worker-path commands (T1444)', () => {
  it('provisions an agent route, rotates a per-installation worker token and serves readiness', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-t1444-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(containerName);
      await adminSql([
        ...provisionRoleStatements(env),
        'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;',
      ]);
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      pool.on('error', () => undefined);
      try {
        const tenant = randomUUID();
        const admin = randomUUID();
        const agent = randomUUID();
        const worker = randomUUID();
        const outsider = randomUUID();
        const platform = { scope: 'platform' as const, principalId: admin };
        let keyCounter = 0;
        const m2 = (name: string, input: Row, key = `k-${(keyCounter += 1)}`) =>
          withTenantGucTransaction(pool, platform, (c) => {
            const r = dispatchM2Command(
              c,
              name,
              input,
              key,
              createHash('sha256').update(JSON.stringify(input)).digest(),
            );
            if (!r) throw new Error(`unhandled ${name}`);
            return r as Promise<Row>;
          });
        const asWorker = async <T>(principal: string, work: (c: pg.PoolClient) => Promise<T>) => {
          const c = await pool.connect();
          try {
            await c.query('BEGIN');
            await c.query(
              `SELECT set_config('agentdb.scope','worker',true), set_config('agentdb.principal_id',$1,true)`,
              [principal],
            );
            const out = await work(c);
            await c.query('COMMIT');
            return out;
          } catch (error) {
            await c.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            c.release();
          }
        };

        await withTenantGucTransaction(pool, platform, async (c) => {
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1,'platform_admin','Admin'), ($2,'agent','Agent'), ($3,'service','Worker'),
                    ($4,'service','Outsider')`,
            [admin, agent, worker, outsider],
          );
        });

        // Without an active tenant a platform publisher names no tenant and fails closed.
        await expect(
          m2('admin.publishers.create', { slug: 'pub-none', displayName: 'None' }),
        ).rejects.toThrow(/validation_failed|tenantId required/);

        await withTenantGucTransaction(pool, platform, (c) =>
          c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
             VALUES ($1,$2,'T1444','active')`,
            [tenant, `t1444-${tenant.slice(0, 8)}`],
          ),
        );

        // --- publication chain (POST /v1/admin/publishers ... /deployments) -------------
        const publisher = await m2(
          'admin.publishers.create',
          { slug: 'acme', displayName: 'Acme' },
          'pub-1',
        );
        expect(publisher).toMatchObject({ slug: 'acme', status: 'active', version: 1 });
        const replay = await m2(
          'admin.publishers.create',
          { slug: 'acme', displayName: 'Acme' },
          'pub-1',
        );
        expect(replay).toEqual(publisher);
        const definition = await m2('admin.definitions.create', {
          publisherId: publisher['publisherId'],
          stableKey: 'invoice-agent',
          displayName: 'Invoice agent',
        });
        expect(definition).toMatchObject({ stableKey: 'invoice-agent', status: 'active' });
        const executable = sha('executable');
        const version = await m2('admin.versions.create', {
          definitionId: definition['definitionId'],
          versionLabel: '1.0.0',
          executableSha256: executable,
          manifestSha256: sha('manifest'),
        });
        expect(version).toMatchObject({ executableSha256: executable, status: 'published' });
        const poolRow = await m2('admin.pools.create', {
          definitionId: definition['definitionId'],
          versionId: version['versionId'],
          name: 'invoice-pool',
        });
        expect(poolRow).toMatchObject({ name: 'invoice-pool', status: 'active' });
        const poolWorker = await m2('admin.pool_workers.create', {
          poolId: poolRow['poolId'],
          principalId: worker,
        });
        expect(poolWorker).toMatchObject({ principalId: worker, status: 'active' });
        const installation = await m2('admin.installations.create', {
          tenantId: tenant,
          definitionId: definition['definitionId'],
          versionId: version['versionId'],
          agentPrincipalId: agent,
        });
        expect(installation).toMatchObject({ status: 'active', version: 1 });
        const deployment = await m2('admin.deployments.create', {
          tenantId: tenant,
          installationId: installation['installationId'],
          poolId: poolRow['poolId'],
        });
        const queueName = deployment['queueName'] as string;
        // pg-boss accepts only word characters, dots, dashes and slashes in queue names.
        expect(queueName).toMatch(/^[A-Za-z0-9_.\-/]+$/);

        // --- worker readiness and empty claim -------------------------------------------
        const readiness = (await asWorker(worker, (c) =>
          dispatchModuleQuery(c, 'module.readiness', {
            installationId: installation['installationId'],
          }),
        )) as Row;
        expect(readiness).toMatchObject({
          ready: true,
          installationId: installation['installationId'],
          agentVersionId: version['versionId'],
          deploymentId: deployment['deploymentId'],
          poolId: poolRow['poolId'],
          cohortStatus: 'active',
          databasePackages: [],
          failures: [],
        });
        await expect(
          asWorker(
            outsider,
            (c) =>
              dispatchModuleQuery(c, 'module.readiness', {
                installationId: installation['installationId'],
              }) as Promise<unknown>,
          ),
        ).rejects.toThrow(/not_found/);
        const names = await asWorker(worker, async (c) => {
          await assertRecoveryActive(c);
          await c.query('SELECT core.queue_require_recovery_active()');
          const r = await c.query<{ names: string[] }>(
            'SELECT core.worker_queue_names($1::uuid) AS names',
            [poolRow['poolId']],
          );
          const claim = await c.query<{ claim: unknown }>(
            'SELECT core.queue_replay_claim($1,$2) AS claim',
            ['queue-key', Buffer.alloc(32)],
          );
          expect(claim.rows[0]?.claim).toBeNull();
          return r.rows[0]?.names;
        });
        expect(names).toEqual([queueName]);
        await expect(
          asWorker(outsider, (c) =>
            c.query('SELECT core.worker_queue_names($1::uuid)', [poolRow['poolId']]),
          ),
        ).rejects.toThrow(/permission_denied/);

        // --- successor issues the per-installation worker token -------------------------
        const token = randomUUID() + randomUUID();
        const verify = (t: string) =>
          withTenantGucTransaction(pool, { scope: 'tenant' }, (c) =>
            c.query<Row>('SELECT * FROM core.verify_pool_worker_token($1)', [
              createHash('sha256').update(t).digest(),
            ]),
          );
        expect((await verify(token)).rows).toEqual([]);
        const successor = await withTenantGucTransaction(
          pool,
          { scope: 'tenant', tenantId: tenant, principalId: admin },
          (c) =>
            dispatchInstallationControlCommand(c, 'admin.installations.successor', {
              tenantId: tenant,
              installationId: installation['installationId'],
              semanticVersion: '1.0.1',
              policySetDigest: `sha256:${sha('p')}`,
              hookSpecDigest: `sha256:${sha('h')}`,
              modelId: 'disabled',
              promptDigest: `sha256:${sha('m')}`,
              workerTokens: [{ workerName: worker, tokenSha256: sha(token) }],
            }) as Promise<Row>,
        );
        expect(successor['queueName']).toBe(queueName);
        expect((await verify(token)).rows).toEqual([
          {
            worker_id: poolWorker['workerId'],
            tenant_id: tenant,
            pool_id: poolRow['poolId'],
            principal_id: worker,
            worker_name: worker,
          },
        ]);
        expect((await verify('not-the-token')).rows).toEqual([]);
        const next = (await asWorker(worker, (c) =>
          dispatchModuleQuery(c, 'module.readiness', {
            installationId: successor['installationId'],
          }),
        )) as Row;
        expect(next).toMatchObject({ ready: true, deploymentId: successor['deploymentId'] });

        // --- cohort retain then retire (POST /v1/admin/installations/{id}/retain|retire) --
        const retained = await m2('admin.cohorts.retain', {
          tenantId: tenant,
          installationId: successor['installationId'],
          deploymentId: successor['deploymentId'],
        });
        expect(retained).toEqual({
          installationId: successor['installationId'],
          deploymentId: successor['deploymentId'],
          status: 'retained',
        });
        const retainedReadiness = (await asWorker(worker, (c) =>
          dispatchModuleQuery(c, 'module.readiness', {
            installationId: successor['installationId'],
          }),
        )) as Row;
        expect(retainedReadiness['cohortStatus']).toBe('retained');
        const retired = await m2('admin.cohorts.retire', {
          tenantId: tenant,
          installationId: successor['installationId'],
          deploymentId: successor['deploymentId'],
        });
        expect(retired['status']).toBe('disabled');

        // --- recovery freeze blocks claims ---------------------------------------------
        await adminSql([`UPDATE core.recovery_state SET mode = 'freeze'`]);
        await expect(asWorker(worker, (c) => assertRecoveryActive(c))).rejects.toThrow(
          /permission_denied/,
        );
        await expect(
          asWorker(worker, (c) => c.query('SELECT core.queue_require_recovery_active()')),
        ).rejects.toThrow(/permission_denied/);
        await adminSql([`UPDATE core.recovery_state SET mode = 'active'`]);
      } finally {
        await pool.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});
