import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acquireCoreMigrationLock,
  CORE_MIGRATION_LOCK_KEYS,
  PLATFORM_POLICY_CATALOGUE_TENANT_ID,
  waitForAdvisoryLock,
} from '../../packages/db-core/src/index.ts';
import {
  applyModule,
  initializeApplication,
  inspectModules,
} from '../../packages/deployment/src/index.ts';
import {
  DeploymentBusyError,
  moduleSession,
  tenantInstallLock,
  transactionInstallLock,
} from '../../packages/deployment/src/modules/session.ts';
import { createReplayBundles, type ReplayBundle } from './module-replay-fixture.helpers.ts';
import { startPostgresBaseline, stopPostgresBaseline } from './postgres-baseline.bootstrap.ts';
import {
  createPilotDatabase,
  type PilotDatabase,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

const cliPath = fileURLToPath(new URL('../../scripts/module-deploy.mjs', import.meta.url));
let baseline: PostgresBaseline;
let pilot: PilotDatabase;
let bundles: [ReplayBundle, ReplayBundle] | undefined;
let stack: {
  config: pg.ClientConfig;
  observer: pg.Client;
  request: {
    applicationKey: string;
    mode: 'create';
    operatorPrincipalId: string;
  };
};

function connectionString(config: pg.ClientConfig): string {
  const url = new URL('postgresql://127.0.0.1');
  url.port = String(config.port);
  url.username = String(config.user);
  url.password = String(config.password);
  url.pathname = `/${String(config.database)}`;
  return url.toString();
}

async function inspectCli(
  config: pg.ClientConfig,
  tenantId: string,
): Promise<Record<string, unknown>> {
  const child = spawn(
    process.execPath,
    [cliPath, '--operation', 'inspect', '--lock-timeout-ms', '200'],
    {
      env: { ...process.env, AGENTDB_DEPLOYMENT_DATABASE_URL: connectionString(config) },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  child.stdin.end(JSON.stringify({ tenantId }));
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
  expect(exitCode).toBe(1);
  expect(stderr).toBe('');
  return JSON.parse(stdout) as Record<string, unknown>;
}

async function expectBackendGone(applicationName: string): Promise<void> {
  const activity = await stack.observer.query(
    'SELECT count(*)::int AS count FROM pg_stat_activity WHERE application_name=$1',
    [applicationName],
  );
  expect(activity.rows[0].count).toBe(0);
}

describe('bounded deployment lock acquisition with real PostgreSQL sessions', () => {
  beforeAll(async () => {
    bundles = await createReplayBundles(`lock${randomUUID().replaceAll('-', '').slice(0, 12)}`);
    baseline = await startPostgresBaseline();
    pilot = await createPilotDatabase(baseline);
    const config: pg.ClientConfig = {
      host: '127.0.0.1',
      port: pilot.port,
      database: pilot.database,
      user: 'agentdb_migrator',
      password: pilot.rolePassword,
    };
    const observer = new pg.Client({
      ...config,
      user: 'agentdb_fixture',
      password: baseline.adminPassword,
    });
    await observer.connect();
    const operatorPrincipalId = randomUUID();
    await observer.query('BEGIN');
    try {
      await observer.query('SET LOCAL ROLE agentdb_owner');
      await observer.query('SELECT core.begin_request($1,NULL,$2,$3,$4,NULL)', [
        'platform',
        '11111111-1111-1111-1111-111111111111',
        randomUUID(),
        randomUUID(),
      ]);
      await observer.query('SELECT core.cmd_resolve_principal($1,$2,$3,$4,$5,$6,$7,$8)', [
        operatorPrincipalId,
        randomUUID(),
        'https://setup.example.test',
        `deployment-lock-${operatorPrincipalId}`,
        'user',
        'Deployment lock fixture operator',
        `deployment-lock-operator:${operatorPrincipalId}`,
        createHash('sha256').update(operatorPrincipalId).digest(),
      ]);
      await observer.query('COMMIT');
    } catch (error) {
      await observer.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
    stack = {
      config,
      observer,
      request: {
        applicationKey: `test.lock-${randomUUID().replaceAll('-', '').slice(0, 12)}`,
        mode: 'create',
        operatorPrincipalId,
      },
    };
  }, 240_000);
  afterAll(async () => {
    try {
      await stack?.observer.end();
      await pilot?.close();
    } finally {
      try {
        if (baseline) await stopPostgresBaseline(baseline);
      } finally {
        await Promise.all(
          bundles?.map((bundle) => rm(bundle.directory, { recursive: true, force: true })) ?? [],
        );
      }
    }
  }, 180_000);

  it('bounds global contention, exposes retryable CLI code, closes the contender and retries', async () => {
    const held = await acquireCoreMigrationLock(stack.config);
    const tenantId = randomUUID();
    const applicationName = `d05-global-${randomUUID()}`;
    try {
      const start = performance.now();
      await expect(
        inspectModules(
          { ...stack.config, application_name: applicationName },
          { tenantId },
          { timeoutMs: 200 },
        ),
      ).rejects.toMatchObject({
        message: 'deployment_busy',
        retryable: true,
      });
      expect(performance.now() - start).toBeLessThan(1_500);
      expect((await inspectCli(stack.config, tenantId))['error']).toMatchObject({
        code: 'deployment_busy',
        retryable: true,
        lockTimeoutMs: 200,
      });
      const locks = await stack.observer.query(
        "SELECT count(*)::int AS count FROM pg_locks WHERE locktype='advisory' AND granted AND classid=$1 AND objid=$2",
        CORE_MIGRATION_LOCK_KEYS,
      );
      expect(locks.rows[0].count).toBe(1);
      await expectBackendGone(applicationName);
    } finally {
      await held.release();
    }
    const retried = await inspectModules(stack.config, { tenantId }, { timeoutMs: 500 });
    expect(retried['modules']).toEqual([]);
  }, 30_000);

  it('preserves the original busy error when releasing a closed connection fails', async () => {
    const applicationName = `d05-release-${randomUUID()}`;
    await expect(
      moduleSession({ ...stack.config, application_name: applicationName }, async (client) => {
        await client.end();
        throw new DeploymentBusyError();
      }),
    ).rejects.toMatchObject({ message: 'deployment_busy', retryable: true });
    await expectBackendGone(applicationName);
    const retried = await acquireCoreMigrationLock(stack.config, { timeoutMs: 500 });
    await retried.release();
  }, 30_000);

  it('closes a session after a lock query times out, including a possible late acquisition', async () => {
    const key = randomUUID();
    const late = new pg.Client(stack.config);
    await late.connect();
    try {
      await expect(
        waitForAdvisoryLock(
          late,
          'SELECT pg_try_advisory_lock(hashtextextended($1,168)) AS locked, pg_sleep(0.2)',
          [key],
          performance.now() + 75,
        ),
      ).rejects.toMatchObject({ code: 'LOCK' });
    } finally {
      await late.end();
    }
    const probe = new pg.Client(stack.config);
    await probe.connect();
    try {
      const acquired = await probe.query(
        'SELECT pg_try_advisory_lock(hashtextextended($1,168)) AS locked',
        [key],
      );
      expect(acquired.rows[0].locked).toBe(true);
      await probe.query('SELECT pg_advisory_unlock(hashtextextended($1,168))', [key]);
    } finally {
      await probe.end();
    }
  }, 30_000);

  it('retains a configured nonzero statement timeout through tenant and app-key locks', async () => {
    await moduleSession(
      { ...stack.config, statement_timeout: 3_500 },
      async (client, deadlineAt, restoreStatementTimeoutMs) => {
        const timeout = async (): Promise<string> =>
          String(
            (await client.query("SELECT current_setting('statement_timeout') AS value")).rows[0]
              .value,
          );
        const initial = await timeout();
        expect(initial).not.toBe('0');
        await tenantInstallLock(
          client,
          randomUUID(),
          async () => {
            expect(await timeout()).toBe(initial);
          },
          deadlineAt,
          restoreStatementTimeoutMs,
        );
        expect(await timeout()).toBe(initial);
        await client.query('BEGIN');
        try {
          await transactionInstallLock(client, randomUUID(), deadlineAt, restoreStatementTimeoutMs);
          expect(await timeout()).toBe(initial);
        } finally {
          await client.query('ROLLBACK');
        }
        expect(await timeout()).toBe(initial);
      },
    );
  }, 30_000);

  it('bounds application-key contention before creating an application binding', async () => {
    expect((await stack.observer.query('SELECT tenant_id FROM core.tenants')).rows).toEqual([
      { tenant_id: PLATFORM_POLICY_CATALOGUE_TENANT_ID },
    ]);
    const blocker = new pg.Client(stack.config);
    await blocker.connect();
    try {
      await blocker.query('BEGIN');
      await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1,168))', [
        stack.request.applicationKey,
      ]);
      await expect(
        initializeApplication(stack.config, stack.request, { timeoutMs: 200 }),
      ).rejects.toMatchObject({ message: 'deployment_busy' });
      const before = await stack.observer.query(
        'SELECT 1 FROM core.application_bindings WHERE application_key=$1',
        [stack.request.applicationKey],
      );
      expect(before.rowCount).toBe(0);
    } finally {
      await blocker.query('ROLLBACK').catch(() => undefined);
      await blocker.end();
    }
    const binding = await initializeApplication(stack.config, stack.request);
    expect(binding.tenantId).toBeTruthy();
    expect(binding.tenantId).not.toBe(PLATFORM_POLICY_CATALOGUE_TENANT_ID);
  }, 30_000);

  it('bounds tenant contention before any install attempt or DDL, then applies after release', async () => {
    const binding = await initializeApplication(stack.config, stack.request);
    const bundle = bundles![0];
    const { manifest, digest } = bundle;
    const table = `abi_records_${manifest.moduleKey.slice('test.abi-'.length)}`;
    const request = {
      tenantId: binding.tenantId,
      bundlePath: bundle.directory,
      approvedArtifactSha256: digest,
      expectedRevision: 0,
    };
    const approval = [{ moduleKey: manifest.moduleKey, artifactSha256: digest }];
    const applicationName = `d05-tenant-${randomUUID()}`;
    const blocker = new pg.Client(stack.config);
    await blocker.connect();
    try {
      await blocker.query('SELECT pg_advisory_lock(hashtextextended($1,168))', [binding.tenantId]);
      const start = performance.now();
      await expect(
        applyModule({ ...stack.config, application_name: applicationName }, request, approval, {
          timeoutMs: 200,
        }),
      ).rejects.toMatchObject({
        message: 'deployment_busy',
        retryable: true,
      });
      expect(performance.now() - start).toBeLessThan(1_500);
      const attempts = await stack.observer.query(
        'SELECT 1 FROM core.module_installation_runs WHERE tenant_id=$1',
        [binding.tenantId],
      );
      expect(attempts.rowCount).toBe(0);
      const module = await stack.observer.query(
        'SELECT 1 FROM core.tenant_modules WHERE tenant_id=$1',
        [binding.tenantId],
      );
      expect(module.rowCount).toBe(0);
      const schema = `tenant_t_${binding.tenantId.replaceAll('-', '')}`;
      const domain = await stack.observer.query('SELECT to_regclass($1) AS relation', [
        `${schema}.${table}`,
      ]);
      expect(domain.rows[0].relation).toBeNull();
      await expectBackendGone(applicationName);
    } finally {
      await blocker
        .query('SELECT pg_advisory_unlock(hashtextextended($1,168))', [binding.tenantId])
        .catch(() => undefined);
      await blocker.end();
    }
    const result = await applyModule(stack.config, request, approval);
    expect(result.status).toBe('installed');
    expect(result.ledger).toHaveLength(manifest.migrations.length);
    const installed = await stack.observer.query('SELECT to_regclass($1) AS relation', [
      `tenant_t_${binding.tenantId.replaceAll('-', '')}.${table}`,
    ]);
    expect(installed.rows[0].relation).toBeTruthy();
  }, 120_000);
});
