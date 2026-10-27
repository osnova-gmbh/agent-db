import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { queryOne } from '../../packages/database/src/sql.ts';
import { createAdminHttpServer } from '../../services/api/src/http.ts';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';

describe('public deployment lifecycle and publication repairs', () => {
  let stack: GovernanceStack;
  let deploymentId: string;
  let definitionId: string;
  let versionId: string;
  let runId: string;

  beforeAll(async () => {
    stack = await startGovernanceStack('cohort_api', 18891);
    const route = await stack.ownerQuery(
      `SELECT deployment_id,definition_id,version_id FROM core.agent_deployments
       WHERE tenant_id=$1::uuid AND installation_id=$2::uuid`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    deploymentId = String(route.rows[0]['deployment_id']);
    definitionId = String(route.rows[0]['definition_id']);
    versionId = String(route.rows[0]['version_id']);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  function body(tenantId = stack.ids.tenantA) {
    return { tenantId, deploymentId };
  }
  function path(action: string) {
    return `/v1/admin/installations/${stack.ids.installationA}/${action}`;
  }

  it('publishes a numeric-leading canonical UUID without owner SQL', async () => {
    const publisher = await stack.post(
      '/v1/admin/publishers',
      { slug: 'uuid-publisher', displayName: 'UUID' },
      platformHeaders('uuid-pub'),
    );
    expect(publisher.status).toBe(201);
    const stableKey = '30b8b7bf-9f03-445c-bf03-5407463e8da9';
    const created = await stack.post(
      '/v1/admin/agent-definitions',
      { publisherId: publisher.body['publisherId'], stableKey, displayName: 'UUID Agent' },
      platformHeaders('uuid-def'),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body['stableKey']).toBe(stableKey);
  });

  it('classifies an existing active installation collision as a nonretryable409', async () => {
    const result = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids.tenantA,
        definitionId,
        versionId,
        agentPrincipalId: stack.ids.agent,
      },
      platformHeaders('existing-active-route'),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(409);
    expect(result.body).toMatchObject({ code: 'invalid_transition', retryable: false });
  });

  it('rejects tenant/worker authority and cross-tenant cohort tuples', async () => {
    for (const [headers, status] of [
      [stack.ada('tenant-denied'), 403],
      [stack.worker('worker-1', 'worker-denied'), 401],
    ] as const) {
      const denied = await stack.post(path('retain'), body(), headers);
      expect(denied.status, JSON.stringify(denied.body)).toBe(status);
    }
    const denied = await stack.post(
      path('retain'),
      body(stack.ids.tenantB),
      platformHeaders('wrong-tenant'),
    );
    expect(denied.status).toBe(409);
    expect(denied.body['code']).toBe('invalid_transition');
    await expect(
      stack.tenantCommand(stack.ids.ada!, stack.ids.tenantA!, 'admin.cohorts.retain', {
        ...body(),
        installationId: stack.ids.installationA,
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
    const privilege = await stack.ownerQuery(
      `SELECT has_function_privilege('agentdb_api','core.retain_agent_cohort(uuid,uuid,uuid)','EXECUTE') AS old,
        has_function_privilege('agentdb_api','core.cmd_transition_agent_cohort(uuid,uuid,uuid,text,text,bytea)','EXECUTE') AS wrapper`,
    );
    expect(privilege.rows).toEqual([{ old: false, wrapper: true }]);
  });

  it('retains queued work, blocks retirement while unfinished, and supports exact replay', async () => {
    const input = await prepareQueryInput(
      stack,
      { text: 'queued before retention' },
      'cohort-input',
    );
    const queued = await stack.post('/v1/queries', { input }, stack.ada('cohort-query'));
    expect(queued.status, JSON.stringify(queued.body)).toBe(202);
    runId = String(queued.body['runId']);
    const retained = await stack.post(path('retain'), body(), platformHeaders('retain-cohort'));
    expect(retained.status, JSON.stringify(retained.body)).toBe(200);
    expect(retained.body).toEqual({
      installationId: stack.ids.installationA,
      deploymentId,
      status: 'retained',
    });
    const replay = await stack.post(path('retain'), body(), platformHeaders('retain-cohort'));
    expect(replay).toEqual(retained);
    const conflict = await stack.post(
      path('retain'),
      { ...body(), deploymentId: randomUUID() },
      platformHeaders('retain-cohort'),
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body['code']).toBe('idempotency_conflict');
    const blocked = await stack.post(path('retire'), body(), platformHeaders('retire-cohort'));
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(409);
    expect(blocked.body).toMatchObject({ code: 'invalid_transition', retryable: false });
  });

  it('retires a drained cohort while preserving version and digest pins', async () => {
    const before = await stack.ownerQuery(
      `SELECT version_id,encode(executable_sha256,'hex') AS executable,encode(manifest_sha256,'hex') AS manifest
       FROM core.agent_installations WHERE tenant_id=$1::uuid AND installation_id=$2::uuid`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    // Controlled fixture settlement; the public retirement command itself has
    // no authority to force-settle or modify queue history.
    await stack.ownerQuery(
      `UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      [stack.ids.tenantA, runId],
    );
    await stack.ownerQuery(
      `UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1::uuid AND work_item_id IN (SELECT work_item_id FROM core.work_items WHERE run_id=$2::uuid)`,
      [stack.ids.tenantA, runId],
    );
    await stack.ownerQuery(
      `UPDATE core.runs SET lifecycle='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      [stack.ids.tenantA, runId],
    );
    const retired = await stack.post(path('retire'), body(), platformHeaders('retire-cohort'));
    expect(retired.status, JSON.stringify(retired.body)).toBe(200);
    expect(retired.body['status']).toBe('disabled');
    expect(await stack.post(path('retire'), body(), platformHeaders('retire-cohort'))).toEqual(
      retired,
    );
    expect(
      (await stack.post(path('retain'), body(), platformHeaders('retain-cohort'))).body['status'],
    ).toBe('retained');
    const after = await stack.ownerQuery(
      `SELECT version_id,encode(executable_sha256,'hex') AS executable,encode(manifest_sha256,'hex') AS manifest
       FROM core.agent_installations WHERE tenant_id=$1::uuid AND installation_id=$2::uuid AND status='disabled'`,
      [stack.ids.tenantA, stack.ids.installationA],
    );
    expect(after.rows).toEqual(before.rows);
  });

  it('distinguishes real server cancellation from a client response deadline', async () => {
    const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await client.connect();
    try {
      await client.query('SET statement_timeout=10');
      await expect(queryOne(client, 'SELECT pg_sleep(0.05)')).rejects.toMatchObject({
        code: 'database_timeout',
        retryable: true,
      });
      await client.query('SET statement_timeout=0');
      const deadlineClient = new pg.Client({
        ...stack.apiConnection,
        user: 'agentdb_migrator',
        query_timeout: 10,
      });
      await deadlineClient.connect();
      try {
        await expect(queryOne(deadlineClient, 'SELECT pg_sleep(0.05)')).rejects.toMatchObject({
          code: 'database_response_timeout',
          retryable: false,
        });
      } finally {
        await deadlineClient.end();
      }
    } finally {
      await client.end();
    }
  });

  it('returns a sanitized nonretryable500 for a real unexpected SQL failure', async () => {
    const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await client.connect();
    await expect(
      client.query('SELECT * FROM agentdb_missing_internal_error_fixture'),
    ).rejects.toMatchObject({ code: '42P01' });
    const correlationId = randomUUID();
    const unavailable = async (): Promise<never> => {
      throw new Error('unused authentication port');
    };
    const server = createAdminHttpServer({
      port: 0,
      unitOfWork: {
        capability: 'api-request-unit-of-work',
        run: async () => {
          await queryOne(client, 'SELECT * FROM agentdb_missing_internal_error_fixture');
          return unavailable();
        },
      },
      auth: {
        requestAuthentication: {
          capability: 'request-authentication',
          authenticate: async () => ({
            scope: 'tenant',
            tenantId: stack.ids.tenantA!,
            principalId: stack.ids.ada!,
            requestId: randomUUID(),
            correlationId,
          }),
        },
        poolWorkerCredential: { capability: 'pool-worker-credential', verify: unavailable },
        attemptCredential: { capability: 'attempt-credential', verify: unavailable },
        providerCallbackVerification: {
          capability: 'provider-callback-verification',
          verify: unavailable,
        },
        providerCallbackPrincipalId: stack.ids.ada!,
      },
    });
    try {
      await server.listen();
      const response = await fetch(`${server.address()}/v1/cases`, {
        signal: AbortSignal.timeout(5_000),
        method: 'POST',
        headers: {
          authorization: 'Bearer fixture',
          'x-agentdb-correlation-id': correlationId,
          'content-type': 'application/json',
          'idempotency-key': 'real-internal-error-fixture',
        },
        body: JSON.stringify({ title: 'internal-error-fixture' }),
      });
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        code: 'internal_error',
        message: 'request failed',
        correlationId,
        retryable: false,
        details: {},
      });
    } finally {
      await server.close();
      await client.end();
    }
  });
});
