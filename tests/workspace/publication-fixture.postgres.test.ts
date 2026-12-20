import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import pg from 'pg';
import { withReadOnlyTenantGucTransaction } from '../../packages/database/src/signals.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/index.ts';
import { bootstrapLocalTestAdmin } from '../../packages/database/src/commands/local-test-admin.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { startPostgresBaseline, stopPostgresBaseline } from './postgres-baseline.bootstrap.ts';
import { createPilotDatabase, withPilotAdmin } from './postgres-baseline.helpers.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';
import { seedPublication } from './query-wait.seed.ts';
import { httpJson, platformHeaders } from './publication-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { acceptRunQuery, startWorkLineageStack } from './work-lineage-settlement-kind.helpers.ts';

it('seeds publication before tenant ambiguity and preserves two-tenant isolation', async () => {
  const baseline = await startPostgresBaseline();
  try {
    const copy = await createPilotDatabase(baseline);
    const pool = new pg.Pool({
      host: '127.0.0.1',
      port: copy.port,
      database: copy.database,
      user: 'agentdb_api',
      password: copy.rolePassword,
    });
    const server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool),
      auth: createIntegrationTestAuthPorts(pool),
      port: 0,
    });
    try {
      // Use the packaged test-mode API's existing bootstrap, without owner auth shortcuts.
      await bootstrapLocalTestAdmin(pool);
      await server.listen();
      const base = server.address()!;
      const stack = {
        ids: {} as Record<string, string>,
        post: (path: string, body: unknown, headers: Record<string, string>) =>
          httpJson(base, 'POST', path, body, headers),
        inspectQuery: (sql: string, values: unknown[] = []) =>
          withPilotAdmin(baseline, copy.database, (client) => client.query(sql, values)),
      };
      await seedPublication(async (path, body, headers) => {
        const response = await stack.post(path, body, headers);
        expect(response.status, `${path}: ${JSON.stringify(response.body)}`).toBeLessThan(300);
        return response;
      }, stack.ids);
      const tenants = await stack.inspectQuery(
        "SELECT tenant_id FROM core.tenants WHERE lifecycle='active' ORDER BY tenant_id",
      );
      expect(tenants.rows.map((row) => row.tenant_id).sort()).toEqual(
        [stack.ids.tenantA, stack.ids.tenantB].sort(),
      );
      const ambiguous = await stack.post(
        '/v1/admin/publishers',
        { slug: 'ambiguous', displayName: 'Ambiguous' },
        platformHeaders('ambiguous-publisher'),
      );
      expect(ambiguous.status).toBe(400);
      expect(ambiguous.body).toMatchObject({ code: 'validation_failed' });
      const publishers = await stack.inspectQuery(
        'SELECT tenant_id,publisher_id FROM core.publishers',
      );
      expect(publishers.rows).toEqual([
        { tenant_id: stack.ids.tenantA, publisher_id: stack.ids.publisher },
      ]);
      const forged = await stack.post(
        '/v1/admin/publishers',
        { slug: 'forged', displayName: 'Forged', tenantId: stack.ids.tenantA },
        platformHeaders('forged-publisher'),
      );
      expect(forged.status).toBe(403);
      expect(forged.body).toMatchObject({ code: 'tenant_scope_violation' });
      const installation = await stack.inspectQuery(
        'SELECT tenant_id,definition_id,version_id FROM core.agent_installations WHERE installation_id=$1',
        [stack.ids.installationA],
      );
      expect(installation.rows).toHaveLength(1);
      expect(installation.rows[0].tenant_id).toBe(stack.ids.tenantA);
      // Existing publisher ancestry remains unambiguous after both tenants are active.
      const definition = await stack.post(
        '/v1/admin/agent-definitions',
        { publisherId: stack.ids.publisher, stableKey: 'packaged-probe', displayName: 'Probe' },
        platformHeaders('probe-definition'),
      );
      expect(definition.status).toBe(201);
      expect(
        (
          await stack.inspectQuery(
            'SELECT tenant_id FROM core.agent_definitions WHERE definition_id=$1',
            [definition.body['definitionId']],
          )
        ).rows,
      ).toEqual([{ tenant_id: stack.ids.tenantA }]);
      const crossTenant = await stack.post(
        '/v1/admin/installations',
        {
          tenantId: stack.ids.tenantB,
          definitionId: installation.rows[0].definition_id,
          versionId: installation.rows[0].version_id,
          agentPrincipalId: stack.ids.agent,
        },
        platformHeaders('cross-tenant-installation'),
      );
      expect(crossTenant.status).toBe(404);
      expect(crossTenant.body).toMatchObject({ code: 'not_found' });
      const catalog = (tenantId: string, principalId: string) =>
        withReadOnlyTenantGucTransaction(
          pool,
          { scope: 'tenant', tenantId, principalId },
          async (client) => (await client.query('SELECT publisher_id FROM core.publishers')).rows,
        );
      expect(await catalog(stack.ids.tenantA!, stack.ids.ada!)).toEqual([
        { publisher_id: stack.ids.publisher },
      ]);
      expect(await catalog(stack.ids.tenantB!, stack.ids.bev!)).toEqual([]);
    } finally {
      try {
        await server.close();
      } finally {
        try {
          await pool.end();
        } finally {
          await copy.close();
        }
      }
    }
  } finally {
    await stopPostgresBaseline(baseline);
  }
}, 180_000);

it('bootstraps the cold shared replay fixture without reviving an administrator identity', async () => {
  const stack = await startWorkLineageStack({
    project: `publication-cold-${randomUUID()}`,
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const tenants = await stack.ownerQuery(
      "SELECT tenant_id FROM core.tenants WHERE lifecycle='active' ORDER BY tenant_id",
    );
    expect(tenants.rows.map((row) => row.tenant_id).sort()).toEqual(
      [stack.ids.tenantA, stack.ids.tenantB].sort(),
    );
    expect(
      (await stack.ownerQuery('SELECT tenant_id,publisher_id FROM core.publishers')).rows,
    ).toEqual([{ tenant_id: stack.ids.tenantA, publisher_id: stack.ids.publisher }]);
    const publish = (headers: Record<string, string>) =>
      stack.post(
        '/v1/admin/publishers',
        { slug: 'cold-probe', displayName: 'Cold probe' },
        headers,
      );
    expect((await publish(platformHeaders('cold-ambiguous'))).status).toBe(400);
    expect(
      (
        await stack.post(
          '/v1/admin/publishers',
          { slug: 'cold-forged', displayName: 'Forged', tenantId: stack.ids.tenantA },
          platformHeaders('cold-forged'),
        )
      ).status,
    ).toBe(403);
    expect((await publish({ authorization: 'Bearer unknown-admin' })).status).toBe(401);

    // Replay fixtures must resolve the job bound by current HTTP admission.
    const admitted = await acceptRunQuery(stack, 'cold-dispatch');
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const dispatch = String(admitted.body['dispatchId']);
    expect(dispatch).toBe(admitted.body['workItemId']);
    await stack.admitFixtureDispatch(dispatch);
    const claim = await stack.withOnlyFixtureDispatch(dispatch, () =>
      stack.post(
        '/v1/worker/claims',
        { poolId: stack.ids.pool },
        stack.worker('worker-1', randomUUID()),
      ),
    );
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    expect(claim.body['workItemId']).toBe(dispatch);
    await stack.expireFixtureAttempt(String(claim.body['attemptId']));
    const redelivery = await stack.ownerQuery(
      `SELECT j.state FROM pgboss.job j JOIN core.work_items wi
         ON wi.job_id=j.id AND wi.queue_name=j.name WHERE wi.work_item_id=$1::uuid`,
      [dispatch],
    );
    expect(redelivery.rows).toEqual([{ state: 'retry' }]);

    await stack.ownerQuery(
      `UPDATE core.principal_identities SET revoked_at=clock_timestamp()
       WHERE issuer='agentdb.local' AND subject='platform-admin'`,
    );
    const pool = new pg.Pool(stack.apiConnection);
    // Use a fresh authenticator to test bootstrap persistence, not cache expiry.
    const server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(pool),
      auth: createIntegrationTestAuthPorts(pool),
      port: 0,
    });
    try {
      await bootstrapLocalTestAdmin(pool);
      await server.listen();
      const revoked = await httpJson(
        server.address()!,
        'POST',
        '/v1/admin/publishers',
        { slug: 'cold-revoked', displayName: 'Revoked' },
        platformHeaders('cold-revoked-admin'),
      );
      expect(revoked.status).toBe(401);
      expect(revoked.body).toMatchObject({ code: 'authentication_required' });
    } finally {
      try {
        await server.close();
      } finally {
        await pool.end();
      }
    }
  } finally {
    await stack.stop();
  }
}, 240_000);
