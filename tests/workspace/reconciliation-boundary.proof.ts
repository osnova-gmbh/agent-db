import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';

export async function proveReconciliationBoundary(
  admin: pg.Client,
  connection: (role: string) => pg.ClientConfig,
  ids: Record<string, string>,
): Promise<void> {
  const action = randomUUID();
  await admin.query(
    `INSERT INTO core.action_reconciliation_dispositions
    (tenant_id,action_id,disposition) VALUES ($1,$3,'applied'),($2,$3,'unknown')`,
    [ids.tenantA, ids.tenantB, action],
  );
  for (const role of ['agentdb_api', 'agentdb_coordinator']) {
    const client = new pg.Client(connection(role));
    await client.connect();
    try {
      expect(
        (await client.query('SELECT * FROM core.action_reconciliation_dispositions')).rows,
      ).toEqual([]);
      for (const [tenant, principal, disposition] of [
        [ids.tenantA, ids.ada, 'applied'],
        [ids.tenantB, ids.bev, 'unknown'],
      ]) {
        await client.query('BEGIN');
        await client.query('SELECT core.begin_request($1,$2,$3,$4,$5)', [
          'tenant',
          tenant,
          principal,
          randomUUID(),
          randomUUID(),
        ]);
        expect(
          (
            await client.query(
              `SELECT tenant_id,disposition FROM
          core.action_reconciliation_dispositions WHERE action_id=$1`,
              [action],
            )
          ).rows,
        ).toEqual([{ tenant_id: tenant, disposition }]);
        await expect(
          client.query(
            `UPDATE core.action_reconciliation_dispositions
          SET disposition='reconciled' WHERE action_id=$1`,
            [action],
          ),
        ).rejects.toMatchObject({ code: '42501' });
        await client.query('ROLLBACK');
      }
      await expect(
        client.query('SELECT core.cmd_record_action_disposition($1,$2)', [action, 'reconciled']),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(
        client.query(
          `INSERT INTO core.action_reconciliation_dispositions
        (tenant_id,action_id,disposition) VALUES ($1,$2,'unknown')`,
          [ids.tenantA, randomUUID()],
        ),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      await client.end();
    }
  }
  expect(
    (
      await admin.query(
        `SELECT disposition FROM core.action_reconciliation_dispositions
    WHERE action_id=$1 ORDER BY disposition`,
        [action],
      )
    ).rows,
  ).toEqual([{ disposition: 'applied' }, { disposition: 'unknown' }]);
  await admin.query('DELETE FROM core.action_reconciliation_dispositions WHERE action_id=$1', [
    action,
  ]);
}
