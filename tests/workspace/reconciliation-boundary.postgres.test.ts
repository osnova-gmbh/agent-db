import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  acquireCoreMigrationLock,
  applyPending,
  discoverCoreMigrations,
  ensureLedger,
  loadApplied,
} from '../../packages/db-core/src/migration/index.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { createProofContext, closeProofContext } from '../../scripts/pgboss-proof/context.mjs';

it('upgrades populated schema-145 reconciliation records without modifying prior migrations', async () => {
  const ctx = await createProofContext();
  const admin = new pg.Client({
    ...ctx.connection('agentdb_local'),
    password: ctx.env.POSTGRES_PASSWORD,
  });
  const root = fileURLToPath(new URL('../..', import.meta.url));
  try {
    await composeUp({ paths: ctx.paths, env: ctx.env });
    await admin.connect();
    for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
    for (const sql of databaseHardenStatements()) await admin.query(sql);
    await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    const lock = await acquireCoreMigrationLock(ctx.connection('agentdb_migrator'));
    try {
      await ensureLedger(lock.client);
      const before = discoverCoreMigrations(root).filter((migration) => migration.sequence <= 145);
      await applyPending(lock.client, before.slice((await loadApplied(lock.client)).length));
    } finally {
      await lock.release();
    }
    const marker = randomUUID();
    await admin.query(
      `INSERT INTO core.action_reconciliation_dispositions
      (tenant_id,action_id,disposition) VALUES ($1,$2,'applied'),($3,$2,'unknown')`,
      [randomUUID(), marker, randomUUID()],
    );
    const prior = (
      await admin.query('SELECT identity,digest FROM core.schema_migrations ORDER BY sequence')
    ).rows;
    const result = await runCoreMigrations(root, ctx.connection('agentdb_migrator'), {
      mode: 'up',
    });
    expect(result.applied.map((migration) => migration.identity)).toEqual([
      '000146__reconciliation_tenant_boundary',
    ]);
    expect(
      (
        await admin.query(
          'SELECT identity,digest FROM core.schema_migrations WHERE sequence <=145 ORDER BY sequence',
        )
      ).rows,
    ).toEqual(prior);
    expect(
      (
        await admin.query(
          'SELECT disposition FROM core.action_reconciliation_dispositions WHERE action_id=$1 ORDER BY disposition',
          [marker],
        )
      ).rows,
    ).toEqual([{ disposition: 'applied' }, { disposition: 'unknown' }]);
    expect(
      (
        await admin.query(`SELECT relrowsecurity,relforcerowsecurity FROM pg_class
      WHERE oid='core.action_reconciliation_dispositions'::regclass`)
      ).rows[0],
    ).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    for (const role of ['agentdb_api', 'agentdb_coordinator']) {
      const client = new pg.Client(ctx.connection(role));
      await client.connect();
      try {
        expect(
          (await client.query('SELECT * FROM core.action_reconciliation_dispositions')).rows,
        ).toEqual([]);
        await expect(
          client.query(
            `UPDATE core.action_reconciliation_dispositions SET disposition='reconciled'`,
          ),
        ).rejects.toMatchObject({ code: '42501' });
      } finally {
        await client.end();
      }
    }
  } finally {
    await admin.end().catch(() => undefined);
    await closeProofContext(ctx);
  }
}, 240_000);
