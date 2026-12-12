import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  finalizeArtifactViaApi,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { EVIDENCE_SHA, RESULT_SHA, platformHeaders } from './publication-stack.helpers.ts';

/**
 * Shared pool workers are bound to the claimed attempt's tenant (migration 320).
 * worker-1 serves one pool that both tenant A (Ada) and tenant B (Bev) route to.
 */
describe('pool worker requests are bound to the claimed attempt tenant', () => {
  let stack: ClaimMaterializationStack;
  let tenantA: string;
  let tenantB: string;
  let installationB: string;
  const REFUSED = [401, 403, 404];

  const bevArtifacts = () => ({ ...stack, ada: stack.bev });

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-worker-tenant-binding',
      port: 55867,
      adminPort: 18867,
    });
    tenantA = stack.ids.tenantA!;
    tenantB = stack.ids.tenantB!;
    // Route tenant B to the same shared pool (and so the same worker principals) as A.
    const route = await stack.ownerQuery(
      `SELECT definition_id, version_id, pool_id FROM core.agent_deployments
        WHERE tenant_id=$1::uuid AND status='active' LIMIT 1`,
      [tenantA],
    );
    const row = route.rows[0]!;
    const installation = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: tenantB,
        definitionId: row['definition_id'],
        versionId: row['version_id'],
        agentPrincipalId: stack.ids.agent,
      },
      platformHeaders(`binding-inst-b-${randomUUID()}`),
    );
    expect(installation.status, JSON.stringify(installation.body)).toBe(201);
    installationB = String(installation.body['installationId']);
    const deployment = await stack.post(
      '/v1/admin/deployments',
      { tenantId: tenantB, installationId: installationB, poolId: row['pool_id'] },
      platformHeaders(`binding-dep-b-${randomUUID()}`),
    );
    expect(deployment.status, JSON.stringify(deployment.body)).toBe(201);
    // Worker-prepared actions for A; tenant-prepared actions for B.
    for (const [tenant, principal] of [
      [tenantA, stack.ids.worker1],
      [tenantB, stack.ids.bev],
    ] as const) {
      await stack.ownerQuery(
        `INSERT INTO core.capability_grants (tenant_id, grant_id, principal_id, capability, scope)
         VALUES ($1::uuid, gen_random_uuid(), $2::uuid, 'action.execute', '{}'::jsonb)`,
        [tenant, principal],
      );
      await stack.coordinatorQuery('SELECT core.cmd_configure_provider_resource($1,$2,$3,$4)', [
        tenant,
        'test',
        'binding-account',
        'binding-account',
      ]);
    }
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  type Active = {
    attemptId: string;
    generation: number;
    token: string;
    workItemId: string;
    executionId: string;
    inputArtifactId: string;
  };

  async function startExecution(
    resource: { attemptId: string; generation: number; token: string },
    key: string,
  ): Promise<string> {
    const started = await stack.post(
      `/v1/worker/attempts/${resource.attemptId}/executions`,
      { generation: resource.generation },
      stack.workerAttempt(resource.token, `${key}-start`),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    return String(started.body['executionId']);
  }

  /** Tenant A work claimed by worker-1, with a running execution. */
  async function activeA(key: string): Promise<Active> {
    const { query, input } = await acceptQueryWithFinalizedInput(
      stack,
      key,
      JSON.stringify({ instruction: key }),
    );
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const { resource } = await claimAndParse(stack, String(query.body['dispatchId']), `${key}-c`);
    expect(resource.tenantId).toBe(tenantA);
    return {
      attemptId: resource.attemptId,
      generation: resource.generation,
      token: resource.token,
      workItemId: String(query.body['workItemId']),
      executionId: await startExecution(resource, key),
      inputArtifactId: input.artifactId,
    };
  }

  /** Tenant B work, accepted by Bev, claimed by the same worker-1, with a running execution. */
  async function activeB(key: string): Promise<Active> {
    const input = await finalizeArtifactViaApi(
      bevArtifacts(),
      JSON.stringify({ instruction: key }),
      `${key}-in`,
    );
    const query = await stack.post(
      '/v1/queries',
      { installationId: installationB, input: { sha256: input.sha256 } },
      stack.bev(`${key}-${randomUUID()}`),
    );
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const { resource } = await claimAndParse(stack, String(query.body['dispatchId']), `${key}-c`);
    expect(resource.tenantId).toBe(tenantB);
    return {
      attemptId: resource.attemptId,
      generation: resource.generation,
      token: resource.token,
      workItemId: String(query.body['workItemId']),
      executionId: await startExecution(resource, key),
      inputArtifactId: input.artifactId,
    };
  }

  async function snapshotB(b: Active) {
    const rows = await stack.ownerQuery(
      `SELECT
         (SELECT to_jsonb(a) FROM core.work_attempts a WHERE a.attempt_id=$1::uuid) AS attempt,
         (SELECT to_jsonb(w) FROM core.work_items w WHERE w.work_item_id=$2::uuid) AS work,
         (SELECT to_jsonb(e) FROM core.executions e WHERE e.execution_id=$3::uuid) AS execution,
         (SELECT count(*)::int FROM core.executions e WHERE e.attempt_id=$1::uuid) AS executions,
         (SELECT count(*)::int FROM core.events WHERE tenant_id=$4::uuid) AS events,
         (SELECT count(*)::int FROM core.artifacts WHERE tenant_id=$4::uuid) AS artifacts,
         (SELECT count(*)::int FROM core.checkpoints WHERE tenant_id=$4::uuid) AS checkpoints`,
      [b.attemptId, b.workItemId, b.executionId, tenantB],
    );
    return rows.rows[0];
  }

  describe('API worker path', () => {
    let a: Active;
    let b: Active;
    beforeAll(async () => {
      a = await activeA('bind-api-a');
      b = await activeB('bind-api-b');
    }, 120_000);

    it("keeps A's own attempt routes working (positive control)", async () => {
      const heartbeat = await stack.post(
        `/v1/worker/attempts/${a.attemptId}/heartbeat`,
        { generation: a.generation },
        stack.workerAttempt(a.token, 'bind-own-heartbeat'),
      );
      expect(heartbeat.status, JSON.stringify(heartbeat.body)).toBe(200);
      const own = await stack.get(
        `/v1/worker/attempts/${a.attemptId}/artifacts/${a.inputArtifactId}/content`,
        stack.workerAttempt(a.token, 'bind-own-read'),
      );
      expect(own.status, JSON.stringify(own.body)).toBe(200);
      expect(own.body['content']).toBe(JSON.stringify({ instruction: 'bind-api-a' }));
      // B's worker request on its own attempt also works: both tenants share worker-1.
      const heartbeatB = await stack.post(
        `/v1/worker/attempts/${b.attemptId}/heartbeat`,
        { generation: b.generation },
        stack.workerAttempt(b.token, 'bind-own-heartbeat-b'),
      );
      expect(heartbeatB.status, JSON.stringify(heartbeatB.body)).toBe(200);
    }, 60_000);

    it("refuses B's finalized artifact on A's own attempt path", async () => {
      const artifactB = await finalizeArtifactViaApi(
        bevArtifacts(),
        'tenant B private bytes',
        `bind-artifact-b-${randomUUID()}`,
      );
      for (const suffix of ['', '/content']) {
        const read = await stack.get(
          `/v1/worker/attempts/${a.attemptId}/artifacts/${artifactB.artifactId}${suffix}`,
          stack.workerAttempt(a.token, `bind-foreign-artifact${suffix}`),
        );
        expect(REFUSED, `${suffix} ${read.status} ${JSON.stringify(read.body)}`).toContain(
          read.status,
        );
        expect(JSON.stringify(read.body)).not.toContain('tenant B private bytes');
      }
      // B's claimed input as well: it is readable by B's attempt but not through A's.
      const viaA = await stack.get(
        `/v1/worker/attempts/${a.attemptId}/artifacts/${b.inputArtifactId}/content`,
        stack.workerAttempt(a.token, 'bind-foreign-input'),
      );
      expect(REFUSED, JSON.stringify(viaA.body)).toContain(viaA.status);
      const viaB = await stack.get(
        `/v1/worker/attempts/${b.attemptId}/artifacts/${b.inputArtifactId}/content`,
        stack.workerAttempt(b.token, 'bind-own-input-b'),
      );
      expect(viaB.status, JSON.stringify(viaB.body)).toBe(200);
    }, 60_000);

    it("refuses B's action through A's attempt and keeps A's own action readable", async () => {
      const evidence = await stack.post(
        `/v1/worker/executions/${a.executionId}/artifacts`,
        { generation: a.generation, mediaType: 'application/json', content: '{"plan":"a"}' },
        stack.workerAttempt(a.token, 'bind-action-a-input'),
      );
      expect(evidence.status, JSON.stringify(evidence.body)).toBe(201);
      const ownKeys = {
        provider: 'test',
        credentialAccount: 'binding-account',
        operation: 'succeed',
        idempotencyKey: 'bind-action-a',
      };
      const ownAction = await stack.post(
        `/v1/worker/executions/${a.executionId}/actions`,
        {
          generation: a.generation,
          ...ownKeys,
          inputSha256: evidence.body['sha256'],
          inputArtifactId: evidence.body['artifactId'],
        },
        stack.workerAttempt(a.token, 'bind-action-a'),
      );
      expect(ownAction.status, JSON.stringify(ownAction.body)).toBe(201);
      const ownGet = await stack.get(
        `/v1/worker/attempts/${a.attemptId}/actions/${String(ownAction.body['actionId'])}`,
        stack.workerAttempt(a.token, 'bind-action-a-get'),
      );
      expect(ownGet.status, JSON.stringify(ownGet.body)).toBe(200);
      const ownLookup = await stack.post(
        `/v1/worker/attempts/${a.attemptId}/actions/lookup`,
        ownKeys,
        stack.workerAttempt(a.token, 'bind-action-a-lookup'),
      );
      expect(ownLookup.status, JSON.stringify(ownLookup.body)).toBe(200);

      const inputB = await finalizeArtifactViaApi(
        bevArtifacts(),
        JSON.stringify({ plan: 'b' }),
        `bind-action-b-${randomUUID()}`,
        { mediaType: 'application/json' },
      );
      const keysB = { ...ownKeys, idempotencyKey: 'bind-action-b' };
      const actionB = await stack.post(
        '/v1/actions',
        {
          ...keysB,
          inputSha256: inputB.sha256,
          inputArtifactId: inputB.artifactId,
          inputAttachments: [],
        },
        stack.bev(`bind-action-b-${randomUUID()}`),
      );
      expect(actionB.status, JSON.stringify(actionB.body)).toBe(201);
      const foreignGet = await stack.get(
        `/v1/worker/attempts/${a.attemptId}/actions/${String(actionB.body['actionId'])}`,
        stack.workerAttempt(a.token, 'bind-action-b-get'),
      );
      expect(REFUSED, JSON.stringify(foreignGet.body)).toContain(foreignGet.status);
      // The same keys as B's action resolve to nothing on A's attempt.
      const foreignLookup = await stack.post(
        `/v1/worker/attempts/${a.attemptId}/actions/lookup`,
        keysB,
        stack.workerAttempt(a.token, 'bind-action-b-lookup'),
      );
      expect(REFUSED, JSON.stringify(foreignLookup.body)).toContain(foreignLookup.status);
    }, 60_000);

    it("refuses A's token on B's attempt and execution routes and leaves B unchanged", async () => {
      const before = await snapshotB(b);
      const auth = (key: string) => stack.workerAttempt(a.token, `bind-cross-${key}`);
      const attemptPath = `/v1/worker/attempts/${b.attemptId}`;
      const executionPath = `/v1/worker/executions/${b.executionId}`;
      const attempts: Array<[string, () => ReturnType<ClaimMaterializationStack['post']>]> = [
        [
          'heartbeat',
          () => stack.post(`${attemptPath}/heartbeat`, { generation: b.generation }, auth('hb')),
        ],
        [
          'executions',
          () =>
            stack.post(`${attemptPath}/executions`, { generation: b.generation }, auth('start')),
        ],
        [
          'complete',
          () =>
            stack.post(
              `${attemptPath}/complete`,
              { generation: b.generation, resultSha256: RESULT_SHA },
              auth('complete'),
            ),
        ],
        [
          'fail',
          () => stack.post(`${attemptPath}/fail`, { generation: b.generation }, auth('fail')),
        ],
        [
          'artifact',
          () => stack.get(`${attemptPath}/artifacts/${b.inputArtifactId}/content`, auth('read')),
        ],
        [
          'evidence',
          () =>
            stack.post(
              `${executionPath}/evidence`,
              { generation: b.generation, sha256: EVIDENCE_SHA },
              auth('evidence'),
            ),
        ],
        [
          'finish',
          () =>
            stack.post(
              `${executionPath}/finish`,
              { generation: b.generation, lifecycle: 'succeeded' },
              auth('finish'),
            ),
        ],
        [
          'execution-artifact',
          () =>
            stack.post(
              `${executionPath}/artifacts`,
              { generation: b.generation, mediaType: 'text/plain', content: 'forged' },
              auth('artifact'),
            ),
        ],
      ];
      const outcomes: Record<string, number> = {};
      for (const [name, call] of attempts) {
        const response = await call();
        outcomes[name] = response.status;
        expect(
          [401, 403],
          `${name}: ${response.status} ${JSON.stringify(response.body)}`,
        ).toContain(response.status);
      }
      // A's own generation on B's execution, too: the edge pins execution to the token.
      const finishWithAGeneration = await stack.post(
        `${executionPath}/finish`,
        { generation: a.generation, lifecycle: 'failed' },
        auth('finish-a-generation'),
      );
      expect([401, 403]).toContain(finishWithAGeneration.status);
      expect(await snapshotB(b)).toEqual(before);
      // B's own token still drives B: nothing was consumed by the refused calls.
      const ownB = await stack.post(
        `${executionPath}/finish`,
        { generation: b.generation, lifecycle: 'succeeded' },
        stack.workerAttempt(b.token, 'bind-cross-own-finish-b'),
      );
      expect(ownB.status, JSON.stringify(ownB.body)).toBe(200);
      // And A keeps working afterwards.
      const ownA = await stack.post(
        `/v1/worker/attempts/${a.attemptId}/heartbeat`,
        { generation: a.generation },
        stack.workerAttempt(a.token, 'bind-cross-own-heartbeat-a'),
      );
      expect(ownA.status, JSON.stringify(ownA.body)).toBe(200);
    }, 60_000);
  });

  describe('SQL binding as the runtime role', () => {
    let a: Active;
    let b: Active;
    let client: pg.Client;
    beforeAll(async () => {
      a = await activeA('bind-sql-a');
      b = await activeB('bind-sql-b');
      client = new pg.Client(stack.apiConnection);
      client.on('error', () => undefined);
      await client.connect();
    }, 120_000);
    afterAll(async () => {
      await client?.query('ROLLBACK').catch(() => undefined);
      await client?.end().catch(() => undefined);
    });

    async function beginWorker(attemptId: string | null) {
      await client.query('BEGIN');
      await client.query(
        'SELECT core.begin_request($1, NULL, $2::uuid, $3::uuid, $4::uuid, $5::uuid)',
        ['worker', stack.ids.worker1, randomUUID(), randomUUID(), attemptId],
      );
    }

    /** Runs one statement under a savepoint and returns its error code, or null. */
    async function failure(text: string, values: unknown[] = []): Promise<string | null> {
      await client.query('SAVEPOINT probe');
      try {
        await client.query(text, values);
        await client.query('RELEASE SAVEPOINT probe');
        return null;
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT probe');
        const e = error as { code?: string; message?: string };
        return e.code === 'P0001' ? String(e.message) : `sqlstate:${String(e.code)}`;
      }
    }

    async function tenantTables(): Promise<string[]> {
      const tables = await client.query<{ relname: string }>(
        `SELECT c.relname FROM pg_class c
           JOIN pg_namespace n ON n.oid=c.relnamespace
           JOIN pg_attribute t ON t.attrelid=c.oid AND t.attname='tenant_id' AND NOT t.attisdropped
          WHERE n.nspname='core' AND c.relkind IN ('r','p') AND c.relrowsecurity
            AND has_table_privilege(c.oid, 'SELECT')
          ORDER BY c.relname`,
      );
      return tables.rows.map((row) => row.relname);
    }

    /** Counts the rows of each table visible to this transaction: A's and any other tenant's.
     * Rows without a tenant (platform-owned, visible to every scope by policy) are not counted. */
    async function visibleRows(tables: string[]) {
      const counts: Record<string, { own: number; foreign: number }> = {};
      for (const table of tables) {
        await client.query('SAVEPOINT count_rows');
        try {
          const row = await client.query<{ own: number; foreign: number }>(
            `SELECT count(*) FILTER (WHERE tenant_id=$1::uuid)::int AS own,
                    count(*) FILTER (WHERE tenant_id<>$1::uuid)::int AS foreign
               FROM core.${table}`,
            [tenantA],
          );
          counts[table] = row.rows[0]!;
          await client.query('RELEASE SAVEPOINT count_rows');
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT count_rows');
        }
      }
      return counts;
    }

    it('binds the context to A and shows the runtime role no B rows', async () => {
      await beginWorker(a.attemptId);
      try {
        await client.query('SELECT core.bind_worker_attempt($1::uuid, $2)', [a.attemptId, a.token]);
        const tenant = await client.query('SELECT core.current_tenant_id() AS t');
        expect(tenant.rows[0]['t']).toBe(tenantA);
        // Binding the same attempt again is a no-op.
        expect(
          await failure('SELECT core.bind_worker_attempt($1::uuid, $2)', [a.attemptId, a.token]),
        ).toBeNull();
        const tables = await tenantTables();
        expect(tables.length).toBeGreaterThan(0);
        const counts = await visibleRows(tables);
        const foreign = Object.entries(counts).filter(([, c]) => c.foreign > 0);
        expect(foreign, JSON.stringify(foreign)).toEqual([]);
        // Non-vacuous: A's rows are visible, and B rows exist in the same tables.
        expect(Object.values(counts).some((c) => c.own > 0)).toBe(true);
        let ownerSeesB = 0;
        for (const table of Object.keys(counts)) {
          const row = await stack.ownerQuery(
            `SELECT count(*)::int AS n FROM core.${table} WHERE tenant_id=$1::uuid`,
            [tenantB],
          );
          ownerSeesB += Number(row.rows[0]?.['n'] ?? 0);
        }
        expect(ownerSeesB).toBeGreaterThan(0);
      } finally {
        await client.query('ROLLBACK');
      }
    }, 60_000);

    it('refuses rebinding, wrong tokens, context replacement and direct context writes', async () => {
      await beginWorker(a.attemptId);
      try {
        await client.query('SELECT core.bind_worker_attempt($1::uuid, $2)', [a.attemptId, a.token]);
        expect(
          await failure('SELECT core.bind_worker_attempt($1::uuid, $2)', [b.attemptId, b.token]),
        ).toBe('tenant_scope_violation');
        expect(
          await failure('SELECT core.bind_worker_attempt($1::uuid, $2)', [a.attemptId, b.token]),
        ).toBe('authentication_required');
        // A second begin_request cannot replace the bound context with B's tenant scope.
        expect(
          await failure(
            'SELECT core.begin_request($1, $2::uuid, $3::uuid, $4::uuid, $5::uuid, NULL)',
            ['tenant', tenantB, stack.ids.bev, randomUUID(), randomUUID()],
          ),
        ).not.toBeNull();
        expect(
          await failure(
            'SELECT core.begin_request($1, NULL, $2::uuid, $3::uuid, $4::uuid, $5::uuid)',
            ['worker', stack.ids.worker1, randomUUID(), randomUUID(), b.attemptId],
          ),
        ).not.toBeNull();
        // The runtime role cannot rewrite or drop the context row.
        expect(
          await failure(
            'UPDATE core.request_contexts SET tenant_id=$1::uuid, worker_tenant_id=$1::uuid WHERE backend_pid=pg_backend_pid()',
            [tenantB],
          ),
        ).not.toBeNull();
        expect(
          await failure('DELETE FROM core.request_contexts WHERE backend_pid=pg_backend_pid()'),
        ).not.toBeNull();
        // The bound attempt guard, where the runtime role may call it directly.
        const canRequire = await client.query(
          `SELECT has_function_privilege('core.require_current_attempt(uuid,integer)','EXECUTE') AS ok`,
        );
        if (canRequire.rows[0]['ok']) {
          expect(
            await failure('SELECT core.require_current_attempt($1::uuid, $2)', [
              b.attemptId,
              b.generation,
            ]),
          ).toBe('authentication_required');
          expect(
            await failure('SELECT core.require_current_attempt($1::uuid, $2)', [
              a.attemptId,
              a.generation,
            ]),
          ).toBeNull();
        }
        // The context is still A's after every refused attempt.
        const tenant = await client.query('SELECT core.current_tenant_id() AS t');
        expect(tenant.rows[0]['t']).toBe(tenantA);
      } finally {
        await client.query('ROLLBACK');
      }
      // A wrong token on a fresh, unbound context.
      await beginWorker(a.attemptId);
      try {
        expect(
          await failure('SELECT core.bind_worker_attempt($1::uuid, $2)', [a.attemptId, b.token]),
        ).toBe('authentication_required');
        expect(
          await failure('SELECT core.bind_worker_attempt($1::uuid, $2)', [b.attemptId, b.token]),
        ).toBe('tenant_scope_violation');
      } finally {
        await client.query('ROLLBACK');
      }
    }, 60_000);

    it('shows an unbound worker context no tenant rows', async () => {
      await beginWorker(null);
      try {
        const tenant = await client.query('SELECT core.current_tenant_id() AS t');
        expect(tenant.rows[0]['t']).toBeNull();
        const counts = await visibleRows(await tenantTables());
        const visible = Object.entries(counts).filter(([, c]) => c.own + c.foreign > 0);
        expect(visible, JSON.stringify(visible)).toEqual([]);
      } finally {
        await client.query('ROLLBACK');
      }
    }, 60_000);

    it('refuses to bind an attempt whose tenant is suspended', async () => {
      const version = async () =>
        (
          await stack.ownerQuery('SELECT version FROM core.tenants WHERE tenant_id=$1::uuid', [
            tenantB,
          ])
        ).rows[0]?.['version'];
      const suspended = await stack.post(
        `/v1/admin/tenants/${tenantB}/suspend`,
        { expectedVersion: Number(await version()) },
        platformHeaders(`bind-suspend-b-${randomUUID()}`),
      );
      expect(suspended.status, JSON.stringify(suspended.body)).toBe(200);
      try {
        await beginWorker(b.attemptId);
        try {
          expect(
            await failure('SELECT core.bind_worker_attempt($1::uuid, $2)', [b.attemptId, b.token]),
          ).toBe('permission_denied');
        } finally {
          await client.query('ROLLBACK');
        }
        const viaApi = await stack.post(
          `/v1/worker/attempts/${b.attemptId}/heartbeat`,
          { generation: b.generation },
          stack.workerAttempt(b.token, 'bind-suspended-heartbeat'),
        );
        expect(viaApi.status, JSON.stringify(viaApi.body)).toBeGreaterThanOrEqual(400);
      } finally {
        const reactivated = await stack.post(
          `/v1/admin/tenants/${tenantB}/activate`,
          { expectedVersion: Number(await version()) },
          platformHeaders(`bind-reactivate-b-${randomUUID()}`),
        );
        expect(reactivated.status, JSON.stringify(reactivated.body)).toBe(200);
      }
    }, 60_000);
  });
});
