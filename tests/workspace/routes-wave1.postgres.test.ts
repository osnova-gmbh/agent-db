import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  withReadOnlyTenantGucTransaction,
  withTenantGucTransaction,
} from '../../packages/database/src/signals.ts';
import {
  dispatchWave1Command,
  dispatchWave1Query,
} from '../../packages/database/src/commands/wave1-http.ts';
import { dispatchWave1Http } from '../../services/api/src/routes-wave1.ts';

/**
 * Drives the Wave 1 HTTP routes (signals, evolution ledger, per-item hold/release) through
 * services/api routes-wave1.ts and packages/database wave1-http.ts against a migrated PG17,
 * as the least-privileged agentdb_api role under tenant-scoped transaction GUCs.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_routes_wave1_pg17_do_not_print';
const testPort = process.env['AGENTDB_WAVE1_TEST_PORT'] ?? '55447';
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
    const ready = await execFileAsync(dockerBin, [
      'exec',
      containerName,
      'pg_isready',
      '-h',
      '127.0.0.1',
      '-U',
      'agentdb_local',
      '-d',
      'agentdb',
    ])
      .then(() => true)
      .catch(() => false);
    if (ready) {
      const probe = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
      const ok = await probe
        .connect()
        .then(async () => {
          await probe.end();
          return true;
        })
        .catch(async () => {
          await probe.end().catch(() => undefined);
          return false;
        });
      if (ok) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

async function execAdminSql(containerName: string, sql: string): Promise<void> {
  await execFileAsync(dockerBin, [
    'exec',
    containerName,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'agentdb_local',
    '-d',
    'agentdb',
    '-c',
    sql,
  ]);
}

type HttpResult = { status: number; body: unknown };

/** Binds the route's command/query callbacks to wave1-http.ts under the identity's tenant GUCs. */
function wave1Http(pool: pg.Pool, identity: RequestIdentity) {
  const ctx = {
    scope: 'tenant' as const,
    tenantId: identity.tenantId!,
    principalId: identity.principalId,
  };
  const command = async (name: string, input: object, status: number): Promise<HttpResult> => {
    const body = await withTenantGucTransaction(pool, ctx, async (client) => {
      const handled = dispatchWave1Command(client, name, input as Record<string, unknown>);
      if (handled === undefined) throw new Error(`unhandled command ${name}`);
      return handled;
    });
    return { status, body };
  };
  const query = async (name: string, input: Record<string, unknown>): Promise<HttpResult> => {
    const body = await withReadOnlyTenantGucTransaction(pool, ctx, async (client) => {
      const handled = dispatchWave1Query(client, name, input);
      if (handled === undefined) throw new Error(`unhandled query ${name}`);
      return handled;
    });
    return { status: 200, body };
  };
  return (
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    rawQuery?: Record<string, string>,
  ): Promise<HttpResult> => {
    const result = dispatchWave1Http(method, path, body, identity, command, query, rawQuery);
    if (result === undefined) throw new Error(`route not found ${method} ${path}`);
    return result;
  };
}

function itemsOf(body: unknown): Array<Record<string, unknown>> {
  return (body as { items: Array<Record<string, unknown>> }).items;
}

describe('PG17 Wave 1 HTTP routes through wave1-http.ts', () => {
  it('ingests and lists signals, records the evolution ledger, and holds/releases a processing item', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-wave1-http-${randomUUID().slice(0, 8)}`;
    try {
      await startEphemeralPostgres(containerName);
      for (const sql of provisionRoleStatements(env)) {
        await execAdminSql(containerName, sql);
      }
      await execAdminSql(containerName, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const apiPool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
      // cannot write them directly.
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      apiPool.on('error', () => undefined);
      try {
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const principal = randomUUID();
        const publisher = randomUUID();
        const definition = randomUUID();
        const version = randomUUID();
        const installation = randomUUID();
        const processingId = randomUUID();

        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (client) => {
          await client.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, 'w1-tenant-a', 'Wave1 Tenant A'), ($2, 'w1-tenant-b', 'Wave1 Tenant B')`,
            [tenantA, tenantB],
          );
          await client.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'agent', 'Wave1 Agent')`,
            [principal],
          );
          await client.query(
            `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name)
             VALUES ($1, $2, 'osnova-w1', 'Osnova Wave1')`,
            [tenantA, publisher],
          );
          await client.query(
            `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name)
             VALUES ($1, $2, $3, 'w1-worker', 'Wave1 Worker')`,
            [tenantA, definition, publisher],
          );
          await client.query(
            `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
             VALUES ($1, $2, $3, '1.0.0')`,
            [tenantA, version, definition],
          );
          await client.query(
            `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [tenantA, installation, definition, version, principal],
          );
          // A processing item is an intake row of the single queue, routed by its definition
          // and installation and admitted by the agent principal.
          await client.query(
            `INSERT INTO core.queue
               (tenant_id, item_id, definition_id, installation_id, kind, external_key, payload)
             VALUES ($1, $2, $3, $4, 'intake', 'w1-item-1', jsonb_build_object('admittedBy', $5::text))`,
            [tenantA, processingId, definition, installation, principal],
          );
        });

        const identityA: RequestIdentity = {
          scope: 'tenant',
          tenantId: tenantA,
          principalId: principal,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        };
        const identityB: RequestIdentity = { ...identityA, tenantId: tenantB };
        const httpA = wave1Http(apiPool, identityA);
        const httpB = wave1Http(apiPool, identityB);

        // Signals: POST /v1/signals ingests for the identity's tenant; GET lists by role.
        const ingested = await httpA('POST', '/v1/signals', {
          sourceIdentity: 'hook:ci:w1-case-1',
          signalTypeKey: 'coding.hook_feedback',
          severity: 'medium',
          recoverability: 'agent_replan',
          consumerPlanes: ['coding_agent'],
          normalizedCode: 'typecheck_failed',
          requestId: 'req-w1-1',
          details: { hint: 'missing return type' },
        });
        expect(ingested.status).toBe(201);
        const ingestBody = ingested.body as {
          deduplicated: boolean;
          signal: { signalId: string; tenantId: string; normalizedCode: string };
        };
        expect(ingestBody.deduplicated).toBe(false);
        expect(ingestBody.signal.tenantId).toBe(tenantA);
        expect(ingestBody.signal.normalizedCode).toBe('TYPECHECK_FAILED');
        const signalId = ingestBody.signal.signalId;

        const ownerList = await httpA('GET', '/v1/signals', undefined, {
          role: 'owner',
          limit: '10',
        });
        expect(ownerList.status).toBe(200);
        expect((ownerList.body as { role: string }).role).toBe('owner');
        expect(itemsOf(ownerList.body).map((s) => s['signalId'])).toContain(signalId);
        const otherTenantSignals = await httpB('GET', '/v1/signals', undefined, { role: 'owner' });
        expect(itemsOf(otherTenantSignals.body)).toHaveLength(0);

        // Compare the composite row with the ordinary filtered query, including
        // bytea, timestamps, arrays and nested JSON for each projection.
        for (const role of ['owner', 'orchestrator', 'worker', 'auditor']) {
          const full = await httpA('GET', '/v1/signals', undefined, { role });
          const filtered = await httpA('GET', '/v1/signals', undefined, {
            role,
            requestId: 'req-w1-1',
          });
          expect(full).toEqual(filtered);
        }

        // Saturate the pool and reuse each prepared plan across tenant boundaries.
        await Promise.all(
          Array.from({ length: 60 }, async (_, i) => {
            const role = ['owner', 'worker', 'orchestrator'][i % 3]!;
            const result = await (i % 2 ? httpA : httpB)('GET', '/v1/signals', undefined, { role });
            expect(result.status).toBe(200);
            const items = itemsOf(result.body);
            if (i % 2 === 0) {
              expect(items).toEqual([]);
            } else {
              expect(items).toMatchObject([{ signalId, viewRole: role }]);
              if (role === 'worker') expect(items[0]).not.toHaveProperty('sourceIdentity');
              else expect(items[0]).toHaveProperty('sourceIdentity');
            }
          }),
        );

        const ctx = {
          scope: 'tenant' as const,
          tenantId: tenantA,
          principalId: principal,
          groupIds: [randomUUID()],
        };
        let ran = false;
        await expect(
          withReadOnlyTenantGucTransaction(
            apiPool,
            { ...ctx, tenantId: 'bad\0value' },
            async () => {
              ran = true;
            },
          ),
        ).rejects.toMatchObject({ code: '22021' });
        expect(ran).toBe(false);
        await expect(
          withReadOnlyTenantGucTransaction(apiPool, ctx, (c) =>
            c.query('UPDATE core.signals SET status = status WHERE false'),
          ),
        ).rejects.toMatchObject({ code: 'permission_denied' });
        await expect(
          withReadOnlyTenantGucTransaction(apiPool, ctx, async (c) => {
            await c.query('SELECT 1/0').catch(() => undefined);
          }),
        ).rejects.toThrow('Read transaction did not commit');

        await execAdminSql(containerName, 'REVOKE SELECT ON core.signals FROM agentdb_api');
        try {
          await expect(
            httpA('GET', '/v1/signals', undefined, { role: 'owner' }),
          ).rejects.toMatchObject({ code: 'internal_error' });
        } finally {
          await execAdminSql(containerName, 'GRANT SELECT ON core.signals TO agentdb_api');
        }
        expect(
          itemsOf((await httpA('GET', '/v1/signals', undefined, { role: 'owner' })).body),
        ).toMatchObject([{ signalId }]);

        const sessions = await Promise.all(Array.from({ length: 4 }, () => apiPool.connect()));
        try {
          for (const client of sessions) {
            expect(client.getTransactionStatus()).toBe('I');
            const check =
              await client.query(`SELECT nullif(current_setting('agentdb.' || key, true), '') AS value
              FROM unnest(ARRAY['scope', 'tenant_id', 'principal_id', 'group_ids']) AS key`);
            expect(check.rows.map((row) => row.value)).toEqual([null, null, null, null]);
          }
        } finally {
          for (const client of sessions) client.release();
        }

        // Evolution ledger: learnings and experiments create and list with typed filters.
        const learning = await httpA('POST', '/v1/evolution/learnings', {
          proposalKey: 'w1-prompt-refinement',
          targetSurface: 'worker_prompt_template',
          tier: 1,
          rationale: 'Reduce typecheck failures',
          evidenceSignalIds: [signalId],
        });
        expect(learning.status).toBe(201);
        const learningBody = learning.body as {
          learningId: string;
          status: string;
          proposedByPrincipalId: string | null;
        };
        expect(learningBody.status).toBe('proposed');
        expect(learningBody.proposedByPrincipalId).toBe(principal);

        const experiment = await httpA('POST', '/v1/evolution/experiments', {
          learningId: learningBody.learningId,
          experimentKind: 'paired_ablation',
          controlFingerprint: { prompt_digest: 'sha256:old' },
          treatmentFingerprint: { prompt_digest: 'sha256:new' },
        });
        expect(experiment.status).toBe(201);
        const experimentId = (experiment.body as { experimentId: string }).experimentId;

        const learnings = await httpA('GET', '/v1/evolution/learnings', undefined, {
          status: 'proposed',
          targetSurface: 'worker_prompt_template',
          limit: '5',
        });
        expect(itemsOf(learnings.body).map((l) => l['learningId'])).toEqual([
          learningBody.learningId,
        ]);
        const adopted = await httpA('GET', '/v1/evolution/learnings', undefined, {
          status: 'adopted',
        });
        expect(itemsOf(adopted.body)).toHaveLength(0);

        const experiments = await httpA('GET', '/v1/evolution/experiments', undefined, {
          learningId: learningBody.learningId,
          experimentKind: 'paired_ablation',
          limit: '5',
        });
        expect(itemsOf(experiments.body).map((e) => e['experimentId'])).toEqual([experimentId]);
        const otherKind = await httpA('GET', '/v1/evolution/experiments', undefined, {
          experimentKind: 'shadow_trial',
        });
        expect(itemsOf(otherKind.body)).toHaveLength(0);
        const otherTenantLearnings = await httpB('GET', '/v1/evolution/learnings', undefined, {});
        expect(itemsOf(otherTenantLearnings.body)).toHaveLength(0);

        // Per-item hold and release. On the single queue `version` is the item's generation,
        // which a hold or a release does not advance.
        const held = await httpA('POST', `/v1/processing-items/${processingId}/hold`, {
          reason: 'operator audit',
        });
        expect(held).toMatchObject({
          status: 200,
          body: {
            processingId,
            state: 'held',
            holdReason: 'operator audit',
            heldByPrincipalId: principal,
            generation: 1,
            version: 1,
          },
        });

        await expect(
          httpB('POST', `/v1/processing-items/${processingId}/hold`, { reason: 'cross-tenant' }),
        ).rejects.toThrow();

        const released = await httpA('POST', `/v1/processing-items/${processingId}/release`);
        expect(released).toMatchObject({
          status: 200,
          body: {
            processingId,
            kind: 'intake',
            state: 'ready',
            definitionId: definition,
            installationId: installation,
            releasedByPrincipalId: principal,
            generation: 1,
            version: 1,
          },
        });
        await expect(
          httpA('POST', `/v1/processing-items/${processingId}/release`),
        ).rejects.toThrow();

        const row = await withReadOnlyTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: tenantA, principalId: principal },
          (client) =>
            client.query<{ tenant_id: string; state: string; hold_reason: string | null }>(
              `SELECT tenant_id, state, hold_reason FROM core.queue
                WHERE tenant_id = $1 AND item_id = $2`,
              [tenantA, processingId],
            ),
        );
        expect(row.rows).toEqual([{ tenant_id: tenantA, state: 'ready', hold_reason: null }]);
      } finally {
        await seedPool.end();
        await apiPool.end();
      }
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});
