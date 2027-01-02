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
import {
  ingestSignal,
  listSignalsPageForRole,
  withReadOnlyTenantGucTransaction,
  withTenantGucTransaction,
} from '../../../packages/database/src/signals.ts';
import { parseListSignalsQuery } from '../../../packages/contracts/src/signal-v2-parse.ts';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const CANARY = 'CANARY_signals_pagination_do_not_print';
const testPort = process.env['AGENTDB_SIGNALS_PAGINATION_TEST_PORT'] ?? '55441';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const SUPERUSER = { user: 'agentdb_local', password: 'replace-me-local-only' };

function config(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    user,
    password,
    database: 'agentdb',
    connectionTimeoutMillis: 5_000,
  };
}

async function startPostgres(name: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  const label = process.env['AGENTDB_DOCKER_LABEL'];
  await execFileAsync(dockerBin, [
    'run',
    '-d',
    '--rm',
    '--name',
    name,
    '--cpus',
    '1',
    '--memory',
    '1g',
    '-p',
    `127.0.0.1:${testPort}:5432`,
    '-e',
    `POSTGRES_USER=${SUPERUSER.user}`,
    '-e',
    `POSTGRES_PASSWORD=${SUPERUSER.password}`,
    '-e',
    'POSTGRES_DB=agentdb',
    '-e',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    ...(label ? ['--label', label] : []),
    pgImage,
    'postgres',
    '-c',
    'statement_timeout=30s',
  ]);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(config(SUPERUSER.user, SUPERUSER.password));
    const ok = await probe.connect().then(
      async () => {
        await probe.query('SELECT 1');
        await probe.end();
        return true;
      },
      async () => {
        await probe.end().catch(() => undefined);
        return false;
      },
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${name} did not become ready in time`);
}

async function adminSql(name: string, sql: string): Promise<void> {
  await execFileAsync(dockerBin, [
    'exec',
    name,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    SUPERUSER.user,
    '-d',
    'agentdb',
    '-c',
    sql,
  ]);
}

describe('GET /v1/signals pagination on PostgreSQL 17', () => {
  it('walks rows that share a timestamp or a millisecond exactly once, in order', async () => {
    const name = `agentdb-signals-pagination-${randomUUID().slice(0, 8)}`;
    try {
      await startPostgres(name);
      for (const sql of provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY })) {
        await adminSql(name, sql);
      }
      await adminSql(name, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, config('agentdb_migrator'), { mode: 'up' });

      const apiPool = new pg.Pool({ ...config('agentdb_api'), max: 2 });
      const seedPool = new pg.Pool({ ...config(SUPERUSER.user, SUPERUSER.password), max: 1 });
      apiPool.on('error', () => undefined);
      seedPool.on('error', () => undefined);
      try {
        const tenantId = randomUUID();
        const principalId = randomUUID();
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (client) => {
          await client.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, 'sig-page-tenant', 'Signal Pagination Tenant')`,
            [tenantId],
          );
          await client.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'agent', 'Signal Pagination Agent')`,
            [principalId],
          );
        });
        const ctx = { scope: 'tenant' as const, tenantId, principalId };

        const ids: string[] = [];
        for (let index = 0; index < 9; index += 1) {
          const { signal } = await withTenantGucTransaction(apiPool, ctx, (client) =>
            ingestSignal(client, {
              tenantId,
              actorPrincipalId: principalId,
              contractVersion: 'agentdb.signal-instance.v1',
              sourceIdentity: `hook:ci:page-${index}`,
              signalTypeKey: 'coding.hook_feedback',
              severity: 'medium',
              recoverability: 'agent_replan',
              consumerPlanes: ['coding_agent'],
              normalizedCode: 'typecheck_failed',
              requestId: `req-page-${index}`,
              ruleId: 'rule-page',
              configFingerprint: { policy_set_digest: 'sha256:page' },
              details: { index },
            }),
          );
          ids.push(signal.signalId);
        }
        // Five rows share one microsecond timestamp; two more differ only below the
        // millisecond that `recordedAt` shows; two stand alone.
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (client) => {
          const times = [
            '2026-06-01T10:00:00.123456Z',
            '2026-06-01T10:00:00.123456Z',
            '2026-06-01T10:00:00.123456Z',
            '2026-06-01T10:00:00.123456Z',
            '2026-06-01T10:00:00.123456Z',
            '2026-06-01T10:00:00.500900Z',
            '2026-06-01T10:00:00.500100Z',
            '2026-06-01T09:59:59.000000Z',
            '2026-06-01T10:00:01.000000Z',
          ];
          for (const [index, at] of times.entries()) {
            await client.query(
              'UPDATE core.signals SET recorded_at = $2::timestamptz WHERE signal_id = $1',
              [ids[index], at],
            );
          }
        });

        const expected = await withTenantGucTransaction(
          seedPool,
          { scope: 'platform' },
          async (client) =>
            (
              await client.query<{ signal_id: string }>(
                `SELECT signal_id FROM core.signals WHERE tenant_id = $1
                 ORDER BY recorded_at DESC, signal_id DESC`,
                [tenantId],
              )
            ).rows.map((row) => row.signal_id),
        );
        expect(expected).toHaveLength(9);

        for (const limit of [1, 2, 3, 4]) {
          const seen: string[] = [];
          let cursor: Record<string, string> = {};
          for (let page = 0; page < 20; page += 1) {
            // The cursor travels through the public query parser, as a client would send it.
            const query = parseListSignalsQuery({ role: 'owner', limit, ...cursor });
            const result = await withReadOnlyTenantGucTransaction(apiPool, ctx, (client) =>
              listSignalsPageForRole(client, { tenantId, ...query }),
            );
            seen.push(...result.items.map((item) => item.signalId));
            if (result.nextCursorRecordedAt === null) {
              expect(result.nextCursorSignalId).toBeNull();
              break;
            }
            expect(result.nextCursorRecordedAt).toMatch(/\.\d{6}Z$/);
            cursor = {
              cursorRecordedAt: result.nextCursorRecordedAt,
              cursorSignalId: result.nextCursorSignalId!,
            };
          }
          expect(seen, `limit ${limit}`).toEqual(expected);
        }

        // Resuming from an item's millisecond `recordedAt` alone, as before this fix, loses rows.
        const firstPage = await withReadOnlyTenantGucTransaction(apiPool, ctx, (client) =>
          listSignalsPageForRole(client, { tenantId, role: 'owner', limit: 2 }),
        );
        const legacy = await withReadOnlyTenantGucTransaction(apiPool, ctx, (client) =>
          listSignalsPageForRole(client, {
            tenantId,
            role: 'owner',
            limit: 50,
            cursorRecordedAt: firstPage.items.at(-1)!.recordedAt,
          }),
        );
        expect(firstPage.items.length + legacy.items.length).toBeLessThan(expected.length);
      } finally {
        await apiPool.end();
        await seedPool.end();
      }
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
