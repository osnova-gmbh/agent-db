import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../../packages/db-core/src/migration/index.ts';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const CANARY = 'CANARY_event_attribution_pg17_do_not_print';
const port = process.env['AGENTDB_EVENT_ATTRIBUTION_TEST_PORT'] ?? '55441';
const docker = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const image = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const ADMIN = { user: 'agentdb_local', password: 'replace-me-local-only' };

function config(user: string, password: string = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(port),
    user,
    password,
    database: 'agentdb',
    connectionTimeoutMillis: 5_000,
  };
}

async function psql(container: string, sql: string): Promise<void> {
  await execFileAsync(docker, [
    'exec',
    container,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    ADMIN.user,
    '-d',
    'agentdb',
    '-c',
    sql,
  ]);
}

async function start(container: string): Promise<void> {
  await execFileAsync(docker, ['rm', '-f', container]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', container, '-p', `127.0.0.1:${port}:5432`];
  for (const e of [
    `POSTGRES_USER=${ADMIN.user}`,
    `POSTGRES_PASSWORD=${ADMIN.password}`,
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
  ]) {
    args.push('-e', e);
  }
  const label = process.env['AGENTDB_DOCKER_LABEL'];
  if (label) args.push('--label', label);
  args.push(image, 'postgres', '-c', 'max_connections=50');
  await execFileAsync(docker, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client({ ...config(ADMIN.user, ADMIN.password) });
    const ok = await probe
      .connect()
      .then(() => probe.end().then(() => true))
      .catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`PostgreSQL container ${container} did not become ready`);
}

describe('core.events: direct runtime writes are attributed to the caller', () => {
  it('refuses reserved types and foreign actors, allows the caller, and keeps events append-only', async () => {
    const container = `agentdb-event-attribution-${randomUUID().slice(0, 8)}`;
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    try {
      await start(container);
      for (const sql of provisionRoleStatements(env)) await psql(container, sql);
      await psql(container, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, config('agentdb_migrator'), { mode: 'up' });

      const admin = new pg.Client(config(ADMIN.user, ADMIN.password));
      const api = new pg.Client(config('agentdb_api'));
      await admin.connect();
      await api.connect();
      try {
        const [tenant, member, other] = [randomUUID(), randomUUID(), randomUUID()];
        await admin.query(
          "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'event-writes','E')",
          [tenant],
        );
        await admin.query(
          "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','M'),($2,'user','O')",
          [member, other],
        );
        await admin.query(
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
          [tenant, member],
        );
        const write = async (eventType: string, actor: string | null): Promise<string> => {
          await api.query('BEGIN');
          try {
            await api.query(
              `SELECT set_config('agentdb.scope','tenant',true),
                      set_config('agentdb.tenant_id',$1,true),
                      set_config('agentdb.principal_id',$2,true),
                      set_config('agentdb.group_ids','',true)`,
              [tenant, member],
            );
            await api.query(
              `INSERT INTO core.events(tenant_id,event_type,actor_principal_id,payload,payload_sha256)
               VALUES($1,$2,$3,'{}'::jsonb,sha256('{}'))`,
              [tenant, eventType, actor],
            );
            return 'ok';
          } catch (error) {
            return (error as Error).message;
          } finally {
            await api.query('ROLLBACK');
          }
        };
        expect(await write('capability.granted', member)).toBe('permission_denied');
        expect(await write('recovery.frozen', null)).toBe('permission_denied');
        expect(await write('tenant.deleted', null)).toBe('permission_denied');
        expect(await write('signal.observed', other)).toBe('permission_denied');
        expect(await write('signal.observed', member)).toBe('ok');
        expect(await write('signal.observed', null)).toBe('ok');

        // Owner (superuser) inserts are not attributed; the append-only guard still holds.
        await admin.query(
          `INSERT INTO core.events(tenant_id,event_type,payload,payload_sha256)
           VALUES($1,'capability.granted','{}'::jsonb,sha256('{}'))`,
          [tenant],
        );
        await expect(
          admin.query('DELETE FROM core.events WHERE tenant_id = $1', [tenant]),
        ).rejects.toThrow(/append-only/);
        await expect(
          admin.query('UPDATE core.events SET payload = \'{"x":1}\' WHERE tenant_id = $1', [
            tenant,
          ]),
        ).rejects.toThrow(/immutable/);
      } finally {
        await api.end();
        await admin.end();
      }
    } finally {
      await execFileAsync(docker, ['rm', '-f', container]).catch(() => undefined);
    }
  }, 120_000);
});
