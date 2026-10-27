import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import {
  createUniversalPolicyFixture,
  waitForPolicyLock,
} from './universal-policy-postgres.helpers.ts';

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
});
