import pg from 'pg';
import { expect, inject, it } from 'vitest';
import { createPilotDatabase, withPilotAdmin } from './postgres-baseline.helpers.ts';
import { bindBaselineEnv, fixtureConnection, fixtureQuery } from './postgres-baseline.env.ts';

it('keeps data and test clocks isolated between database copies', async () => {
  const baseline = inject('agentdbFixtureBaseline');
  const first = await createPilotDatabase(baseline);
  const second = await createPilotDatabase(baseline);
  try {
    await withPilotAdmin(baseline, first.database, async (client) => {
      await client.query("SELECT core.set_test_clock('2000-01-01T00:00:00Z'::timestamptz)");
      await client.query('CREATE TABLE public.fixture_isolation_marker (value text)');
      await client.query("INSERT INTO public.fixture_isolation_marker VALUES ('only-first')");
    });
    await withPilotAdmin(baseline, second.database, async (client) => {
      expect(
        (await client.query('SELECT count(*)::int AS n FROM core.test_clock')).rows[0]?.['n'],
      ).toBe(0);
      expect(
        (await client.query("SELECT to_regclass('public.fixture_isolation_marker') AS marker"))
          .rows[0]?.['marker'],
      ).toBeNull();
    });
  } finally {
    await first.close();
    await second.close();
  }
});

it('restores database hardening and keeps runtime roles unprivileged', async () => {
  const baseline = inject('agentdbFixtureBaseline');
  const copy = await createPilotDatabase(baseline);
  const client = new pg.Client({
    host: '127.0.0.1',
    port: copy.port,
    database: copy.database,
    user: 'agentdb_api',
    password: copy.rolePassword,
  });
  try {
    await client.connect();
    expect((await client.query('SHOW timezone')).rows[0]?.['TimeZone']).toBe('UTC');
    expect((await client.query('SHOW search_path')).rows[0]?.['search_path']).toBe('pg_catalog');
    await expect(
      client.query('CREATE TABLE core.fixture_runtime_ddl (value text)'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(client.query('CREATE DATABASE fixture_runtime_escape')).rejects.toMatchObject({
      code: '42501',
    });
    await withPilotAdmin(baseline, 'postgres', async (admin) => {
      const result = await admin.query(
        "SELECT count(*)::int AS n FROM pg_database d, LATERAL aclexplode(d.datacl) a WHERE d.datname=$1 AND a.grantee=0 AND a.privilege_type='CONNECT'",
        [copy.database],
      );
      expect(result.rows[0]?.['n']).toBe(0);
    });
  } finally {
    await client.end();
    await copy.close();
  }
});

it('hardens concurrent copies without changing the administrative database schema', async () => {
  const baseline = inject('agentdbFixtureBaseline');
  const publicCreateCount = async (database: string): Promise<number> =>
    withPilotAdmin(baseline, database, async (client) => {
      const result = await client.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='CREATE'",
      );
      return result.rows[0]!.n;
    });
  const original = await publicCreateCount('postgres');
  let copies: PromiseSettledResult<Awaited<ReturnType<typeof createPilotDatabase>>>[] = [];
  try {
    await withPilotAdmin(baseline, 'postgres', async (client) => {
      await client.query('GRANT CREATE ON SCHEMA public TO PUBLIC');
    });
    copies = await Promise.allSettled(
      Array.from({ length: 4 }, () => createPilotDatabase(baseline)),
    );
    expect(copies.every((copy) => copy.status === 'fulfilled')).toBe(true);
    expect(await publicCreateCount('postgres')).toBe(1);
    for (const copy of copies) {
      if (copy.status === 'fulfilled') expect(await publicCreateCount(copy.value.database)).toBe(0);
    }
  } finally {
    const cleanup = await Promise.allSettled(
      copies.flatMap((copy) => (copy.status === 'fulfilled' ? [copy.value.close()] : [])),
    );
    if (original === 0) {
      await withPilotAdmin(baseline, 'postgres', async (client) => {
        await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
      });
    }
    const failures = cleanup.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : [],
    );
    if (failures.length > 0) throw new AggregateError(failures, 'Concurrent copy cleanup failed');
  }
});

it('keeps the baseline closed and drops only its owned database copy', async () => {
  const baseline = inject('agentdbFixtureBaseline');
  const copy = await createPilotDatabase(baseline);
  await Promise.all([copy.close(), copy.close()]);
  await copy.close();
  await withPilotAdmin(baseline, 'postgres', async (client) => {
    expect(
      (
        await client.query('SELECT count(*)::int AS n FROM pg_database WHERE datname=$1', [
          copy.database,
        ])
      ).rows[0]?.['n'],
    ).toBe(0);
    expect(
      (await client.query("SELECT datallowconn FROM pg_database WHERE datname='agentdb'"))
        .rows[0]?.['datallowconn'],
    ).toBe(false);
  });
});

it('rejects a different run ownership marker before creating a database', async () => {
  const baseline = inject('agentdbFixtureBaseline');
  const runId = baseline.runId === '000000000000' ? '111111111111' : '000000000000';
  await expect(
    createPilotDatabase({
      ...baseline,
      runId,
      project: `agentdb-fixture-pilot-${runId}`,
    }),
  ).rejects.toThrow('ownership marker does not match');
  await withPilotAdmin(baseline, 'postgres', async (client) => {
    const result = await client.query(
      'SELECT count(*)::int AS n FROM pg_database WHERE datname LIKE $1',
      [`agentdb_pilot_${runId}_%`],
    );
    expect(result.rows[0]?.['n']).toBe(0);
  });
});

it('routes runtime clients and copied fixture environments to the same owned database', async () => {
  const env = { ...process.env, AGENTDB_COMPOSE_PROJECT: 'unused-fixture-project' };
  const copy = await bindBaselineEnv(env);
  if (!copy) throw new Error('Fixture routing proof requires the migrated baseline');
  const client = new pg.Client(
    fixtureConnection(env, {
      host: '127.0.0.1',
      port: 1,
      database: 'unused_database',
      user: 'agentdb_api',
      password: 'unused_password',
    }),
  );
  try {
    await client.connect();
    expect(
      (await client.query('SELECT current_database() AS db, current_user AS role')).rows,
    ).toEqual([{ db: copy.database, role: 'agentdb_api' }]);
    const result = await fixtureQuery('SELECT current_database(), current_user', {
      env: { ...env },
    });
    expect(result.stdout).toContain(copy.database);
    expect(result.stdout).toContain('agentdb_fixture');
  } finally {
    await client.end();
    await copy.close();
  }
});
