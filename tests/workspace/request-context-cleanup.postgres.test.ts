import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPostgresBaseline, stopPostgresBaseline } from './postgres-baseline.bootstrap.ts';
import {
  createPilotDatabase,
  type PilotDatabase,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

const operator = randomUUID();
let baseline: PostgresBaseline;
let pilot: PilotDatabase;
let owner: pg.Client;
let contender: pg.Client;
let oldFunction: string;
let repairedFunction: string;

async function begin(client: pg.Client, principal = operator): Promise<void> {
  await client.query("SELECT core.begin_request('platform',NULL,$1,$2,$3,NULL)", [
    principal,
    randomUUID(),
    randomUUID(),
  ]);
}

async function seedExpired(count: number): Promise<void> {
  await owner.query(
    `INSERT INTO core.request_contexts
      (backend_pid,xact_id,scope,principal_id,request_id,correlation_id,established_at)
     SELECT -n,pg_current_xact_id(),'platform',$1,gen_random_uuid(),gen_random_uuid(),
       clock_timestamp()-interval '2 hours' FROM generate_series(1,$2::int) n`,
    [operator, count],
  );
}

describe('nonblocking request-context maintenance', () => {
  beforeAll(async () => {
    baseline = await startPostgresBaseline();
    pilot = await createPilotDatabase(baseline);
    const config = {
      host: '127.0.0.1',
      port: pilot.port,
      database: pilot.database,
      user: 'agentdb_fixture',
      password: baseline.adminPassword,
      connectionTimeoutMillis: 10_000,
    };
    owner = new pg.Client(config);
    contender = new pg.Client(config);
    await owner.connect();
    await contender.connect();
    await owner.query(
      "INSERT INTO core.principals(principal_id,kind,status,display_name) VALUES($1,'platform_admin','active','Cleanup test')",
      [operator],
    );
    const historical = await readFile(
      new URL('../../migrations/core/000023__m2_helpers.sql', import.meta.url),
      'utf8',
    );
    oldFunction = historical.slice(
      historical.indexOf('CREATE OR REPLACE FUNCTION core.begin_request('),
    );
    repairedFunction = String(
      (
        await owner.query(
          "SELECT pg_get_functiondef('core.begin_request(text,uuid,uuid,uuid,uuid,uuid)'::regprocedure) AS body",
        )
      ).rows[0]['body'],
    );
    await contender.query("SET statement_timeout='500ms'");
  }, 240_000);

  afterAll(async () => {
    await contender?.end();
    await owner?.end();
    await pilot?.close();
    if (baseline) await stopPostgresBaseline(baseline);
  }, 120_000);

  it('reproduces the old timeout and skips the same held stale row after repair', async () => {
    await seedExpired(1);
    await owner.query(oldFunction);
    await owner.query('BEGIN');
    try {
      await owner.query('SELECT 1 FROM core.request_contexts WHERE backend_pid=-1 FOR UPDATE');
      await expect(begin(contender)).rejects.toMatchObject({ code: '57014' });
      await contender.query(repairedFunction);
      await begin(contender);
      expect(
        (
          await contender.query(
            'SELECT count(*)::int AS n FROM core.request_contexts WHERE backend_pid=-1',
          )
        ).rows[0]['n'],
      ).toBe(1);
    } finally {
      await owner.query('ROLLBACK');
      await owner.query(repairedFunction);
    }
    await begin(contender);
    expect(
      (
        await owner.query(
          'SELECT count(*)::int AS n FROM core.request_contexts WHERE backend_pid=-1',
        )
      ).rows[0]['n'],
    ).toBe(0);
  });

  it('bounds stale cleanup and preserves fresh foreign contexts', async () => {
    expect(repairedFunction).toContain('LIMIT 100 FOR UPDATE SKIP LOCKED');
    expect(
      String(
        (
          await owner.query(
            "SELECT pg_get_functiondef('core.begin_request(text,uuid,uuid,uuid,uuid,uuid)'::regprocedure) AS body",
          )
        ).rows[0]['body'],
      ),
    ).toContain('LIMIT 100 FOR UPDATE SKIP LOCKED');
    await seedExpired(250);
    await begin(owner);
    await begin(contender);
    expect(
      (
        await owner.query(
          'SELECT count(*)::int AS n FROM core.request_contexts WHERE backend_pid<0',
        )
      ).rows[0]['n'],
    ).toBe(50);
    expect(
      (
        await owner.query(
          'SELECT count(*)::int AS n FROM core.request_contexts WHERE backend_pid=pg_backend_pid()',
        )
      ).rows[0]['n'],
    ).toBe(1);
    await begin(contender);
    expect(
      (
        await owner.query(
          'SELECT count(*)::int AS n FROM core.request_contexts WHERE backend_pid<0',
        )
      ).rows[0]['n'],
    ).toBe(0);
    expect(
      (
        await contender.query(
          'SELECT count(*)::int AS n FROM core.request_contexts WHERE backend_pid=pg_backend_pid()',
        )
      ).rows[0]['n'],
    ).toBe(1);
  });

  it('keeps authentication and role permissions unchanged', async () => {
    await expect(begin(contender, randomUUID())).rejects.toMatchObject({
      message: 'authentication_required',
    });
    await contender.query('SET ROLE agentdb_api');
    try {
      await begin(contender);
      await expect(contender.query('SELECT * FROM core.request_contexts')).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await contender.query('RESET ROLE');
    }
  });
});
