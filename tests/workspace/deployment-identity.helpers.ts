import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { expect } from 'vitest';
import { provisionRoleStatements, runCoreMigrations } from '../../packages/db-core/src/index.ts';
import { bootstrapLocalTestAdmin } from '../../packages/database/src/commands/local-test-admin.ts';
import { initializeApplication } from '../../packages/deployment/src/modules/initialize.ts';
import { moduleSession, transaction } from '../../packages/deployment/src/modules/session.ts';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../..', import.meta.url));
const localAdmin = '11111111-1111-4111-8111-111111111111';
const image =
  process.env['AGENTDB_IDENTITY_POSTGRES_IMAGE'] ??
  'postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49';

export async function verifyDeploymentIdentity(): Promise<void> {
  const container = `agentdb-identity-${randomUUID()}`;
  const password = 'identity-regression-only';
  let pool: pg.Pool | undefined;
  try {
    await exec('docker', [
      'run',
      '-d',
      '--rm',
      '--name',
      container,
      '-p',
      '127.0.0.1::5432',
      '-e',
      `POSTGRES_PASSWORD=${password}`,
      '-e',
      'POSTGRES_DB=agentdb',
      image,
    ]);
    const { stdout } = await exec('docker', ['port', container, '5432/tcp']);
    const config = {
      host: '127.0.0.1',
      port: Number(stdout.trim().split(':').at(-1)),
      user: 'postgres',
      password,
      database: 'agentdb',
    };
    pool = new pg.Pool(config);
    for (let attempt = 0; ; attempt++) {
      try {
        await pool.query('SELECT 1');
        break;
      } catch (error) {
        if (attempt === 100) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    expect((await pool.query('SHOW server_version')).rows[0].server_version).toMatch(/^17\./);
    for (const sql of provisionRoleStatements({ AGENTDB_ROLE_CANARY: password }))
      await pool.query(sql);
    await pool.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
    const migrator = { ...config, user: 'agentdb_migrator' };
    await runCoreMigrations(root, migrator, { mode: 'up' });
    expect((await pool.query('SELECT count(*)::int AS n FROM core.principals')).rows[0].n).toBe(0);
    const run = (principalId: string | undefined) =>
      moduleSession(migrator, (client) =>
        transaction(
          client,
          principalId,
          async () => (await client.query('SELECT core.current_principal_id() AS id')).rows[0].id,
        ),
      );
    await expect(run(undefined)).rejects.toThrow('authentication_required');
    await expect(run(randomUUID())).rejects.toThrow('authentication_required');
    await bootstrapLocalTestAdmin(pool);
    await bootstrapLocalTestAdmin(pool);
    expect(await run(localAdmin)).toBe(localAdmin);
    const denied = randomUUID();
    await pool.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','Denied deployment actor')",
      [denied],
    );
    await expect(run(denied)).rejects.toThrow('permission_denied');
    const otherAdmin = randomUUID();
    await pool.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','Configured deployment actor')",
      [otherAdmin],
    );
    expect(await run(otherAdmin)).toBe(otherAdmin);
    await pool.query("UPDATE core.principals SET status='revoked' WHERE principal_id=$1", [
      otherAdmin,
    ]);
    await expect(run(otherAdmin)).rejects.toThrow('authentication_required');
    await pool.query("UPDATE core.principals SET status='revoked' WHERE principal_id=$1", [
      localAdmin,
    ]);
    await bootstrapLocalTestAdmin(pool);
    await expect(run(localAdmin)).rejects.toThrow('authentication_required');
    // Bootstrap must neither revive an identity nor repair an ordinary populated deployment.
    expect((await pool.query('SELECT count(*)::int AS n FROM core.principals')).rows[0].n).toBe(3);
    // Select a separately provisioned administrator; the operator remains a distinct tenant identity.
    const actor = randomUUID(),
      operator = randomUUID();
    await pool.query(
      "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','Setup actor'),($2,'user','Tenant operator')",
      [actor, operator],
    );
    const request = {
      applicationKey: 'test.identity',
      mode: 'create',
      operatorPrincipalId: operator,
    };
    await expect(initializeApplication(migrator, request)).rejects.toThrow(
      'authentication_required',
    );
    const tenantId = randomUUID();
    await moduleSession(migrator, (client) =>
      transaction(client, actor, async () => {
        await client.query('SELECT core.cmd_create_tenant($1,$2,$3,$4,$5,$6)', [
          tenantId,
          randomUUID(),
          'identity-regression',
          'Identity regression',
          'identity-regression',
          createHash('sha256').update('identity-regression').digest(),
        ]);
      }),
    );
    const events = await pool.query(
      'SELECT DISTINCT actor_principal_id FROM core.events WHERE tenant_id=$1',
      [tenantId],
    );
    expect(events.rows.length).toBeGreaterThan(0);
    expect(events.rows.every((row) => row.actor_principal_id === actor)).toBe(true);
  } finally {
    await pool?.end();
    await exec('docker', ['rm', '-f', container]).catch(() => undefined);
  }
}
