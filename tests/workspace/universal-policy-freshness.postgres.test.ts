import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import {
  createUniversalPolicyFixture,
  waitForPolicyLock,
} from './universal-policy-postgres.helpers.ts';
import { workerPolicyAction } from './universal-policy-worker.helpers.ts';

const contractVersion = 'universal-policy.v1';
let stack: GovernanceStack;
const { publish, bind, action, target, evaluate, approve } = createUniversalPolicyFixture(
  () => stack,
);
describe('protected transition freshness after blocking reservation locks', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('universal_freshness', 18881);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'universal.policy.target','{}'),($1,gen_random_uuid(),$2,'universal.policy.evidence','{}')",
      [stack.ids['tenantA'], stack.ids['approver']],
    );
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
       VALUES($1,gen_random_uuid(),$2,'expiry.probe','{}'),
       ($1,gen_random_uuid(),$3,'universal.policy.target','{}'),
       ($1,gen_random_uuid(),$4,'human.decide','{}')`,
      [stack.ids['tenantA'], stack.ids['ada'], stack.ids['a2-scanner'], stack.ids['cam']],
    );
  }, 300000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);
  it.each(['advisory', 'reservation_row'])(
    'rejects expired binary semantic evidence after waiting on %s',
    async (kind) => {
      const parameters = {
        producerPrincipalId: stack.ids['approver'],
        modelId: 'synthetic-expiry-model',
        modelVersion: 'fixture.v1',
        question: 'Synthetic pass/deny evidence only; no review required.',
        criteriaSha256: 'd'.repeat(64),
        labels: ['allowed', 'denied'],
        outcomes: ['pass', 'deny'],
        minimumProbability: 0.75,
        maxAgeSeconds: 60,
      };
      // Binary semantic policies have nine base keys, with no irrelevant review parameters.
      const version = await publish('organization', 'semantic.v1', parameters);
      const binding = await bind(version, 'organization');
      const a = await action(`reservation freshness ${kind}`);
      const registered = await target(a);
      const initial = await evaluate(a);
      const expiresAt = new Date(Date.now() + 2000).toISOString();
      const accepted = await stack.post(
        '/v1/universal-policy/evidence',
        {
          contractVersion,
          actionId: a['actionId'],
          policyVersionId: version['policyVersionId'],
          criteriaSha256: parameters.criteriaSha256,
          modelId: parameters.modelId,
          modelVersion: parameters.modelVersion,
          inputSha256: a['inputSha256'],
          factsRevision: initial['factsRevision'],
          labels: parameters.labels,
          probabilities: [0.95, 0.05],
          confidence: 0.9,
          observedAt: new Date(Date.now() - 100).toISOString(),
          expiresAt,
        },
        stack.approver(randomUUID()),
      );
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(201);
      expect((await evaluate(a))['outcome']).toBe('allow');
      if (kind === 'reservation_row') expect((await approve(a)).status).toBe(200);
      const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
      await holder.connect();
      let transition: Promise<{ rejected: boolean; code?: unknown }> | undefined;
      try {
        await holder.query('SET ROLE agentdb_owner');
        await holder.query('BEGIN');
        if (kind === 'advisory')
          await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,206))', [
            String(stack.ids['tenantA']) + String(registered['operationKey']),
          ]);
        else
          await holder.query(
            'SELECT 1 FROM core.universal_policy_operations WHERE tenant_id=$1 AND action_id=$2 FOR UPDATE',
            [stack.ids['tenantA'], a['actionId']],
          );
        transition =
          kind === 'advisory'
            ? approve(a).then((result) => ({
                rejected: result.status === 400,
                code: result.body['code'],
              }))
            : stack
                .ownerQuery(
                  "UPDATE core.actions SET lifecycle='dispatching',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
                  [stack.ids['tenantA'], a['actionId']],
                )
                .then(
                  () => ({ rejected: false }),
                  () => ({ rejected: true, code: 'policy_denied' }),
                );
        await waitForPolicyLock(holder);
        await new Promise((done) =>
          setTimeout(done, Math.max(0, Date.parse(expiresAt) - Date.now() + 100)),
        );
        const expired = await holder.query('SELECT clock_timestamp()>$1::timestamptz AS expired', [
          expiresAt,
        ]);
        expect(expired.rows[0]!['expired']).toBe(true);
        await holder.query('COMMIT');
        expect(await transition).toMatchObject({ rejected: true, code: 'policy_denied' });
        const persisted = await stack.ownerQuery(
          'SELECT lifecycle FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
          [stack.ids['tenantA'], a['actionId']],
        );
        expect(persisted.rows[0]!['lifecycle']).toBe(
          kind === 'advisory' ? 'awaiting_approval' : 'approved',
        );
        expect(stack.provider.calls).toHaveLength(0);
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        await holder.end();
        if (transition) await transition;
        await bind(version, 'organization', { expectedVersion: binding['version'], active: false });
      }
    },
  );

  it.each(['membership_business', 'membership_policy', 'capability'] as const)(
    'rechecks the actual tenant requester after contended %s authority',
    async (authority) => {
      const version =
        authority === 'membership_policy'
          ? await publish('organization', 'required_capability.v1', { capability: 'expiry.probe' })
          : undefined;
      const binding = version === undefined ? undefined : await bind(version, 'organization');
      const a = await action(`actual requester ${authority}`);
      // The caller is neither the proposer nor this independently trusted target
      // publisher; an empty policy set must not hide its expired/revoked authority.
      const registered = await stack.post(
        '/v1/universal-policy/targets',
        {
          contractVersion,
          actionId: a['actionId'],
          businessKey: randomUUID(),
          targetVersion: 'fixture.v1',
          payloadSha256: a['inputSha256'],
        },
        stack.scanner(randomUUID()),
      );
      expect(registered.status, JSON.stringify(registered.body)).toBe(201);
      expect((await evaluate(a))['applicability']).toBe(
        version === undefined ? 'no_applicable_policy' : 'policies',
      );
      const until = new Date(Date.now() + 2000).toISOString();
      const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
      await holder.connect();
      let transition: ReturnType<typeof approve> | undefined;
      try {
        if (authority !== 'capability')
          await stack.ownerQuery(
            'UPDATE core.memberships SET valid_until=$3 WHERE tenant_id=$1 AND principal_id=$2',
            [stack.ids['tenantA'], stack.ids['approver'], until],
          );
        await holder.query('SET ROLE agentdb_owner');
        await holder.query('BEGIN');
        if (authority === 'membership_policy')
          await holder.query(
            "SELECT 1 FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability='expiry.probe' FOR UPDATE",
            [stack.ids['tenantA'], stack.ids['ada']],
          );
        else
          await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,206))', [
            String(stack.ids['tenantA']) + String(registered.body['operationKey']),
          ]);
        transition = approve(a);
        await waitForPolicyLock(holder);
        if (authority === 'capability')
          await holder.query(
            "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.approve'",
            [stack.ids['tenantA'], stack.ids['approver']],
          );
        else
          await new Promise((done) =>
            setTimeout(done, Math.max(0, Date.parse(until) - Date.now() + 100)),
          );
        await holder.query('COMMIT');
        const response = await transition;
        const state = (
          await stack.ownerQuery('SELECT lifecycle FROM core.actions WHERE action_id=$1', [
            a['actionId'],
          ])
        ).rows[0]!;
        expect(response.status, JSON.stringify({ body: response.body, state })).toBe(
          authority === 'membership_policy' ? 400 : 403,
        );
        expect(response.body['code']).toBe(
          authority === 'membership_policy' ? 'policy_denied' : 'permission_denied',
        );
        expect(state['lifecycle']).toBe('awaiting_approval');
        expect(stack.provider.calls).toHaveLength(0);
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        await holder.end();
        if (transition) await transition;
        await stack.ownerQuery(
          'UPDATE core.memberships SET valid_until=NULL WHERE tenant_id=$1 AND principal_id=$2',
          [stack.ids['tenantA'], stack.ids['approver']],
        );
        await stack.ownerQuery(
          "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.approve'",
          [stack.ids['tenantA'], stack.ids['approver']],
        );
        if (version && binding)
          await bind(version, 'organization', {
            expectedVersion: binding['version'],
            active: false,
          });
      }
    },
  );

  it.each(['actor', 'target_producer', 'evidence_producer', 'reviewer'] as const)(
    'rejects %s membership expiry while a later policy capability lock is held',
    async (authority) => {
      const configured: Array<{
        version: Record<string, unknown>;
        binding: Record<string, unknown>;
        scope: string;
      }> = [];
      const producer = stack.ids['approver'];
      const parameters = {
        producerPrincipalId: producer,
        modelId: 'synthetic-authority-expiry',
        modelVersion: 'fixture.v1',
        question: 'Synthetic authority-expiry regression only.',
        criteriaSha256: 'e'.repeat(64),
        labels: ['allowed', 'denied'],
        outcomes: ['pass', 'deny'],
        minimumProbability: 0.75,
        maxAgeSeconds: 60,
      };
      // The internal platform tenant sorts before the ordinary tenant. Its
      // evidence/review is therefore accepted before the contended final check.
      if (authority === 'evidence_producer' || authority === 'reviewer') {
        const version = await publish(
          'platform',
          authority === 'reviewer' ? 'required_review.v1' : 'semantic.v1',
          authority === 'reviewer'
            ? { reviewerPrincipalId: stack.ids['cam'], deadlineSeconds: 3600 }
            : parameters,
        );
        configured.push({ version, binding: await bind(version, 'platform'), scope: 'platform' });
      }
      const version = await publish('organization', 'required_capability.v1', {
        capability: 'expiry.probe',
      });
      configured.push({
        version,
        binding: await bind(version, 'organization'),
        scope: 'organization',
      });
      const a = await action(`authority expires ${authority}`);
      const registered = await stack.post(
        '/v1/universal-policy/targets',
        {
          contractVersion,
          actionId: a['actionId'],
          businessKey: randomUUID(),
          targetVersion: 'fixture.v1',
          payloadSha256: a['inputSha256'],
        },
        stack.scanner(randomUUID()),
      );
      expect(registered.status, JSON.stringify(registered.body)).toBe(201);
      const initial = await evaluate(a);
      if (authority === 'evidence_producer') {
        const accepted = await stack.post(
          '/v1/universal-policy/evidence',
          {
            contractVersion,
            actionId: a['actionId'],
            policyVersionId: configured[0]!.version['policyVersionId'],
            criteriaSha256: parameters.criteriaSha256,
            modelId: parameters.modelId,
            modelVersion: parameters.modelVersion,
            inputSha256: a['inputSha256'],
            factsRevision: initial['factsRevision'],
            labels: parameters.labels,
            probabilities: [0.95, 0.05],
            confidence: 0.9,
            observedAt: new Date(Date.now() - 100).toISOString(),
            expiresAt: new Date(Date.now() + 30000).toISOString(),
          },
          stack.approver(randomUUID()),
        );
        expect(accepted.status, JSON.stringify(accepted.body)).toBe(201);
      } else if (authority === 'reviewer') {
        const reviews = initial['reviews'] as Array<Record<string, unknown>>;
        const accepted = await stack.post(
          '/v1/universal-policy/reviews',
          {
            contractVersion,
            actionId: a['actionId'],
            requirementKey: reviews[0]!['requirementKey'],
            decision: 'approve',
          },
          stack.cam(randomUUID()),
        );
        expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
      }
      expect((await evaluate(a))['outcome']).toBe('allow');
      const expiring =
        authority === 'actor'
          ? stack.ids['ada']
          : authority === 'target_producer'
            ? stack.ids['a2-scanner']
            : authority === 'reviewer'
              ? stack.ids['cam']
              : producer;
      const until = new Date(Date.now() + 2000).toISOString();
      const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
      await holder.connect();
      let transition: ReturnType<typeof approve> | undefined;
      try {
        await stack.ownerQuery(
          'UPDATE core.memberships SET valid_until=$3 WHERE tenant_id=$1 AND principal_id=$2',
          [stack.ids['tenantA'], expiring, until],
        );
        await holder.query('SET ROLE agentdb_owner');
        await holder.query('BEGIN');
        await holder.query(
          "SELECT 1 FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability='expiry.probe' FOR UPDATE",
          [stack.ids['tenantA'], stack.ids['ada']],
        );
        transition = approve(a);
        await waitForPolicyLock(holder);
        await new Promise((done) =>
          setTimeout(done, Math.max(0, Date.parse(until) - Date.now() + 100)),
        );
        await holder.query('COMMIT');
        const response = await transition;
        expect(response.status, JSON.stringify(response.body)).toBe(400);
        expect(response.body['code']).toBe('policy_denied');
        const persisted = await stack.ownerQuery(
          'SELECT lifecycle FROM core.actions WHERE action_id=$1',
          [a['actionId']],
        );
        expect(persisted.rows[0]!['lifecycle']).toBe('awaiting_approval');
        expect(stack.provider.calls).toHaveLength(0);
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        await holder.end();
        if (transition) await transition;
        await stack.ownerQuery(
          'UPDATE core.memberships SET valid_until=NULL WHERE tenant_id=$1 AND principal_id=$2',
          [stack.ids['tenantA'], expiring],
        );
        for (const item of configured)
          await bind(item.version, item.scope, {
            expectedVersion: item.binding['version'],
            active: false,
          });
      }
    },
  );

  it.each(['represented_user', 'delegation'] as const)(
    'rejects %s expiry after the installed agent subject was resolved',
    async (authority) => {
      const work = await workerPolicyAction(stack);
      await stack.ownerQuery(
        "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name) VALUES($1,gen_random_uuid(),$2,'member')",
        [stack.ids['tenantA'], work.agentPrincipalId],
      );
      await stack.ownerQuery(
        "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'expiry.probe','{}')",
        [stack.ids['tenantA'], work.agentPrincipalId],
      );
      const delegated = await stack.post(
        '/v1/universal-policy/delegations',
        {
          contractVersion,
          executionId: work.executionId,
          representedUserPrincipalId: stack.ids['ada'],
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          active: true,
          expectedVersion: 0,
        },
        stack.ada(randomUUID()),
      );
      expect(delegated.status, JSON.stringify(delegated.body)).toBe(200);
      await target(work.action);
      const version = await publish('organization', 'required_capability.v1', {
        capability: 'expiry.probe',
      });
      const binding = await bind(version, 'organization');
      const until = new Date(Date.now() + 2000).toISOString();
      const holder = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
      await holder.connect();
      let transition: ReturnType<typeof approve> | undefined;
      try {
        if (authority === 'represented_user')
          await stack.ownerQuery(
            'UPDATE core.memberships SET valid_until=$3 WHERE tenant_id=$1 AND principal_id=$2',
            [stack.ids['tenantA'], stack.ids['ada'], until],
          );
        else
          await stack.ownerQuery(
            'UPDATE core.universal_policy_delegations SET expires_at=$2 WHERE execution_id=$1',
            [work.executionId, until],
          );
        await holder.query('SET ROLE agentdb_owner');
        await holder.query('BEGIN');
        await holder.query(
          "SELECT 1 FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$2 AND capability='expiry.probe' FOR UPDATE",
          [stack.ids['tenantA'], work.agentPrincipalId],
        );
        transition = approve(work.action);
        await waitForPolicyLock(holder);
        await new Promise((done) =>
          setTimeout(done, Math.max(0, Date.parse(until) - Date.now() + 100)),
        );
        await holder.query('COMMIT');
        const result = await transition;
        expect(result.status, JSON.stringify(result.body)).toBe(400);
        expect(result.body['code']).toBe('policy_denied');
        expect(
          (
            await stack.ownerQuery('SELECT lifecycle FROM core.actions WHERE action_id=$1', [
              work.action['actionId'],
            ])
          ).rows[0]!['lifecycle'],
        ).toBe('awaiting_approval');
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        await holder.end();
        if (transition) await transition;
        await stack.ownerQuery(
          'UPDATE core.memberships SET valid_until=NULL WHERE tenant_id=$1 AND principal_id=$2',
          [stack.ids['tenantA'], stack.ids['ada']],
        );
        await bind(version, 'organization', { expectedVersion: binding['version'], active: false });
      }
    },
  );

  it('retains unbounded membership coverage when another recorded membership expires', async () => {
    const version = await publish('organization', 'required_capability.v1', {
      capability: 'expiry.probe',
    });
    const binding = await bind(version, 'organization');
    const a = await action('overlapping membership coverage');
    await target(a);
    const inserted = await stack.ownerQuery(
      "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,role_name,valid_from,valid_until) VALUES($1,gen_random_uuid(),$2,'viewer',clock_timestamp()-interval '1 hour',clock_timestamp()-interval '1 second') RETURNING membership_id",
      [stack.ids['tenantA'], stack.ids['ada']],
    );
    try {
      const decision = await evaluate(a);
      expect(decision['outcome']).toBe('allow');
      expect(decision['expiresAt']).toBeNull();
      expect((await approve(a)).status).toBe(200);
    } finally {
      await stack.ownerQuery('DELETE FROM core.memberships WHERE membership_id=$1', [
        inserted.rows[0]!['membership_id'],
      ]);
      await bind(version, 'organization', { expectedVersion: binding['version'], active: false });
    }
  });
});
