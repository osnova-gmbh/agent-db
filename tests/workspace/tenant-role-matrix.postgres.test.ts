import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput } from './artifact-finalize-required.helpers.ts';
import { RESULT_SHA } from './publication-stack.helpers.ts';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('tenant-negative and role-negative matrix', () => {
  let stack: ActionArtifactStack;
  const ids: Record<string, string> = {};
  const canary = 'CANARY_agentdb-tenant-role-matrix_do_not_print';

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-tenant-role-matrix',
      port: 55470,
      adminPort: 18110,
    });
    const workspace = await stack.ownerQuery(
      `SELECT workspace_id FROM core.workspaces WHERE tenant_id = $1::uuid ORDER BY created_at LIMIT 1`,
      [stack.ids.tenantA],
    );
    ids.workspaceA = String(workspace.rows[0]?.['workspace_id'] ?? '');
    const object = (await stack.tenantCommand(stack.ids.ada, stack.ids.tenantA, 'objects.create', {
      typeKey: 'case',
      workspaceId: ids.workspaceA,
    })) as { objectId?: string };
    ids.objectA = String(object.objectId ?? '');
    const createdCase = await stack.post('/v1/cases', { title: 'iso' }, stack.ada('m5-case'));
    expect(createdCase.status).toBe(201);
    ids.caseA = String(createdCase.body['caseId']);
    expect(ids.caseA.length).toBeGreaterThan(0);
    const queryInput = await prepareQueryInput(stack, { text: 'iso' }, 'm5-q-in');
    const query = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input: queryInput },
      stack.ada('m5-q'),
    );
    expect(query.status).toBe(202);
    ids.runA = String(query.body['runId']);
    expect(ids.runA.length).toBeGreaterThan(0);
    const upload = await stack.post(
      '/v1/artifact-uploads',
      { mediaType: 'text/plain', classification: 'internal' },
      stack.ada('m5-up'),
    );
    ids.uploadA = String(upload.body['uploadId']);
    const action = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'iso',
        operation: 'succeed',
        idempotencyKey: 'iso-act',
        inputSha256: RESULT_SHA,
      },
      stack.ada('m5-act'),
    );
    ids.actionA = String(action.body['actionId']);
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it.each([
    {
      family: 'admin',
      run: async () =>
        stack.post(
          `/v1/admin/tenants/${stack.ids.tenantA}/activate`,
          { expectedVersion: 1 },
          stack.bev('m5-admin'),
        ),
    },
    {
      family: 'query/run',
      run: async () => stack.get(`/v1/runs/${ids.runA}`, stack.bev('m5-run')),
    },
    {
      family: 'cases',
      run: async () => stack.get(`/v1/cases/${ids.caseA}`, stack.bev('m5-case-g')),
    },
    {
      family: 'artifacts',
      run: async () => stack.get(`/v1/artifacts/${ids.uploadA}`, stack.bev('m5-art')),
    },
    {
      family: 'actions',
      run: async () => stack.get(`/v1/actions/${ids.actionA}`, stack.bev('m5-act-g')),
    },
  ])('tenant B cannot observe family $family', async ({ run }) => {
    const before = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.runs WHERE tenant_id = $1::uuid) AS runs,
         (SELECT count(*)::int FROM core.cases WHERE tenant_id = $1::uuid) AS cases,
         (SELECT count(*)::int FROM core.actions WHERE tenant_id = $1::uuid) AS actions`,
      [stack.ids.tenantA],
    );
    const response = await run();
    expect([403, 404]).toContain(response.status);
    const after = await stack.ownerQuery(
      `SELECT
         (SELECT count(*)::int FROM core.runs WHERE tenant_id = $1::uuid) AS runs,
         (SELECT count(*)::int FROM core.cases WHERE tenant_id = $1::uuid) AS cases,
         (SELECT count(*)::int FROM core.actions WHERE tenant_id = $1::uuid) AS actions`,
      [stack.ids.tenantA],
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
  });

  it('objects and publication families stay tenant-closed for Bev', async () => {
    await expect(
      stack.tenantCommand(stack.ids.bev, stack.ids.tenantB, 'objects.relate', {
        fromObjectId: ids.objectA,
        toObjectId: stack.ids.tenantB,
        relationshipType: 'child',
      }),
    ).rejects.toThrow(/not_found/);
    const pub = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids.tenantA,
        definitionId: stack.ids.tenantA,
        versionId: stack.ids.tenantA,
        agentPrincipalId: stack.ids.bev,
      },
      stack.bev('m5-pub'),
    );
    expect([403, 404]).toContain(pub.status);
  });

  it.each([
    { role: 'agentdb_api', ddl: 'CREATE TABLE core.m5_api_ddl (id int)' },
    { role: 'agentdb_coordinator', ddl: 'CREATE TABLE core.m5_coord_ddl (id int)' },
    { role: 'agentdb_queue_api', ddl: 'CREATE TABLE pgboss.m5_queue_ddl (id int)' },
  ])('runtime role $role cannot DDL or write protected catalog', async ({ role, ddl }) => {
    const client = new pg.Client({
      host: '127.0.0.1',
      port: 55470,
      user: role,
      password: canary,
      database: 'agentdb',
    });
    await client.connect();
    try {
      await expect(client.query(ddl)).rejects.toThrow();
      await expect(
        client.query(`INSERT INTO core.component_versions(component, version) VALUES ('x', '1')`),
      ).rejects.toThrow();
    } finally {
      await client.end();
    }
  });
});
