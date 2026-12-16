import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import {
  createUniversalPolicyFixture,
  waitForPolicyLock,
} from './universal-policy-postgres.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';

const contractVersion = 'universal-policy.v1';
let stack: GovernanceStack;
const { target } = createUniversalPolicyFixture(() => stack);
describe('unambiguous direct agent installation identity', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('universal_identity', 18880);
    // The action insert requires execution authority. Leave membership and policy identity independent.
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
       SELECT tenant_id,gen_random_uuid(),agent_principal_id,'action.execute','{}'
       FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2`,
      [stack.ids['tenantA'], stack.ids['installationA']],
    );
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'universal.policy.target','{}')",
      [stack.ids['tenantA'], stack.ids['approver']],
    );
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);
  it.each(['expired', 'revoked'] as const)(
    'never replaces explicit %s agent membership with installation authority',
    async (state) => {
      const installed = (
        await stack.ownerQuery(
          'SELECT agent_principal_id FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2',
          [stack.ids['tenantA'], stack.ids['installationA']],
        )
      ).rows[0]!['agent_principal_id'];
      const membership = await stack.ownerQuery(
        `INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name,valid_from,valid_until,revoked_at)
         VALUES($1,gen_random_uuid(),$2,'member',clock_timestamp()-interval '1 hour',
          CASE WHEN $3='expired' THEN clock_timestamp()-interval '1 minute' ELSE NULL END,
          CASE WHEN $3='revoked' THEN clock_timestamp() ELSE NULL END) RETURNING membership_id`,
        [stack.ids['tenantA'], installed, state],
      );
      const actionId = randomUUID();
      const input = 'd'.repeat(64);
      try {
        await stack.ownerQuery(
          "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'action',1)",
          [stack.ids['tenantA'], actionId],
        );
        await stack.ownerQuery(
          "INSERT INTO core.actions(tenant_id,action_id,lifecycle,provider,credential_account,operation,idempotency_key,principal_id,risk_class,requires_approval,input_sha256) VALUES($1,$2,'awaiting_approval','test','membership-fixture','approve_me',$3,$4,'high',true,decode($5,'hex'))",
          [stack.ids['tenantA'], actionId, randomUUID(), installed, input],
        );
        await target({ actionId, inputSha256: input });
        const denied = await stack.post(
          '/v1/universal-policy/evaluations',
          { contractVersion, actionId },
          stack.approver(randomUUID()),
        );
        expect(denied.status, JSON.stringify(denied.body)).toBe(403);
        expect(denied.body['code']).toBe('permission_denied');
      } finally {
        // This owner-only deletion removes synthetic fixture history only.
        await stack.ownerQuery('DELETE FROM core.memberships WHERE membership_id=$1', [
          membership.rows[0]!['membership_id'],
        ]);
      }
    },
  );
  it('accepts one exact installation and rejects a second definition introduced during resolution', async () => {
    const original = (
      await stack.ownerQuery(
        'SELECT i.*,d.publisher_id FROM core.agent_installations i JOIN core.agent_definitions d USING(definition_id) WHERE i.tenant_id=$1 AND i.installation_id=$2',
        [stack.ids['tenantA'], stack.ids['installationA']],
      )
    ).rows[0]!;
    const actionId = randomUUID();
    const input = 'e'.repeat(64);
    await stack.ownerQuery(
      "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'action',1)",
      [stack.ids['tenantA'], actionId],
    );
    await stack.ownerQuery(
      "INSERT INTO core.actions(tenant_id,action_id,lifecycle,provider,credential_account,operation,idempotency_key,principal_id,risk_class,requires_approval,input_sha256) VALUES($1,$2,'awaiting_approval','test','direct-agent-fixture','approve_me',$3,$4,'high',true,decode($5,'hex'))",
      [stack.ids['tenantA'], actionId, randomUUID(), original['agent_principal_id'], input],
    );
    await target({ actionId, inputSha256: input });
    const before = await stack.post(
      '/v1/universal-policy/evaluations',
      { contractVersion, actionId },
      stack.approver(randomUUID()),
    );
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(before.body['expiresAt']).toBeNull();
    expect(before.body['applicability']).toBe('no_applicable_policy');
    expect(
      (
        await stack.ownerQuery(
          'SELECT count(*)::int AS memberships FROM core.memberships WHERE tenant_id=$1 AND principal_id=$2',
          [stack.ids['tenantA'], original['agent_principal_id']],
        )
      ).rows[0]!['memberships'],
    ).toBe(0);
    expect(before.body['subject']).toMatchObject({
      agentId: original['definition_id'],
      installationId: original['installation_id'],
      actorPrincipalId: original['agent_principal_id'],
    });
    const definition = await stack.post(
      '/v1/admin/agent-definitions',
      {
        publisherId: original['publisher_id'],
        stableKey: `identity-fixture-${randomUUID()}`,
        displayName: 'Synthetic ambiguous direct embedding',
      },
      platformHeaders(randomUUID()),
    );
    expect(definition.status, JSON.stringify(definition.body)).toBe(201);
    const version = await stack.post(
      `/v1/admin/agent-definitions/${String(definition.body['definitionId'])}/versions`,
      {
        versionLabel: 'fixture.v1',
        executableSha256: 'a'.repeat(64),
        manifestSha256: 'b'.repeat(64),
      },
      platformHeaders(randomUUID()),
    );
    expect(version.status, JSON.stringify(version.body)).toBe(201);
    const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await holder.connect();
    let resolving: Promise<{ status: number; body: Record<string, unknown> }> | undefined;
    try {
      await holder.query('SET ROLE agentdb_owner');
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,205))', [
        String(stack.ids['tenantA']) + String(original['agent_principal_id']),
      ]);
      resolving = stack.post(
        '/v1/universal-policy/evaluations',
        { contractVersion, actionId },
        stack.approver(randomUUID()),
      );
      await waitForPolicyLock(holder);
      await holder.query(
        "INSERT INTO core.agent_installations(tenant_id,installation_id,definition_id,version_id,agent_principal_id,status,executable_sha256,manifest_sha256) SELECT $1,$2,definition_id,version_id,$3,'active',executable_sha256,manifest_sha256 FROM core.agent_versions WHERE version_id=$4",
        [
          stack.ids['tenantA'],
          randomUUID(),
          original['agent_principal_id'],
          version.body['versionId'],
        ],
      );
      await holder.query('COMMIT');
      const during = await resolving;
      expect(during.status, JSON.stringify(during.body)).toBe(403);
      expect(during.body['code']).toBe('permission_denied');
      const after = await stack.post(
        '/v1/universal-policy/evaluations',
        { contractVersion, actionId },
        stack.approver(randomUUID()),
      );
      expect(after.status).toBe(403);
      const effect = await stack.post(
        `/v1/actions/${actionId}/approve`,
        { expectedVersion: 1 },
        stack.approver(randomUUID()),
      );
      expect(effect.status).toBe(403);
      expect(stack.provider.calls).toHaveLength(0);
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined);
      await holder.end();
      if (resolving) await resolving;
    }
  });
});
