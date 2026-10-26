import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { createUniversalPolicyFixture, type Json } from './universal-policy-postgres.helpers.ts';

import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';

const contractVersion = 'universal-policy.v1';
let stack: GovernanceStack;
const { publish, bind, action, target, evaluate, approve } = createUniversalPolicyFixture(
  () => stack,
);
describe('universal policy catalogue and actual action gate', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('universal_policy', 18884);
    const bundlePath = resolve('modules/cogit-universal-policy');
    const manifest = parseModuleManifest(
      JSON.parse(await readFile(resolve(bundlePath, 'manifest.json'), 'utf8')),
    );
    const digest = manifestDigest(manifest);
    const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
    await initializeApplication(config, {
      applicationKey: 'universal.policy.fixture',
      mode: 'attach',
      tenantId: stack.ids['tenantA'],
      operatorPrincipalId: stack.ids['ada'],
    });
    await applyModule(
      config,
      { tenantId: stack.ids['tenantA']!, bundlePath, approvedArtifactSha256: digest },
      [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
    );
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
      VALUES($1,gen_random_uuid(),$2,'universal.policy.target','{}'),($1,gen_random_uuid(),$2,'universal.policy.evidence','{}')`,
      [stack.ids['tenantA'], stack.ids['approver']],
    );
  }, 300000);
  afterAll(async () => {
    const hold = process.env['AGENTDB_UNIVERSAL_POLICY_HOLD_DIRECTORY'];
    if (hold && stack) {
      await mkdir(hold, { recursive: true });
      const a = await action('SDK contract transport sample');
      await target(a);
      const sample = await evaluate(a);
      await writeFile(resolve(hold, 'sample-decision.json'), JSON.stringify(sample, null, 2));
      await writeFile(
        resolve(hold, 'ready.json'),
        JSON.stringify({ url: stack.apiBaseUrl(), actionId: a['actionId'] }),
      );
      const deadline = Date.now() + 180000;
      while (Date.now() < deadline) {
        try {
          await access(resolve(hold, 'release'));
          break;
        } catch {
          await new Promise((done) => setTimeout(done, 500));
        }
      }
    }
    await stack?.stop();
  }, 240000);
  it('distinguishes an authoritative empty set and rejects tenant/identity forgery', async () => {
    const a = await action();
    expect(await evaluate(a)).toMatchObject({
      outcome: 'allow',
      applicability: 'no_applicable_policy',
      policySet: { requirements: [] },
      evaluations: [],
    });
    const other = await stack.post(
      '/v1/universal-policy/evaluations',
      { contractVersion, actionId: a['actionId'] },
      stack.bev(randomUUID()),
    );
    expect(other.status).toBe(404);
    const forged = await stack.post(
      '/v1/universal-policy/versions',
      {
        contractVersion,
        scope: 'platform',
        policyKey: 'forged.rule',
        evaluatorKey: 'deny.v1',
        parameters: {},
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(forged.status).toBe(403);
  });
  it('applies platform rules automatically and a local inactive rule cannot erase one', async () => {
    const version = await publish('platform', 'deny.v1');
    const binding = await bind(version, 'platform');
    const local = await publish('organization', 'required_capability.v1', {
      capability: 'action.execute',
    });
    await bind(local, 'organization', { active: false });
    const a = await action();
    await target(a);
    const decision = await evaluate(a);
    expect(decision['outcome']).toBe('deny');
    expect((decision['policySet'] as Json)['requirements']).toHaveLength(1);
    const denied = await approve(a);
    expect(denied.status, JSON.stringify(denied.body)).toBe(400);
    expect(denied.body['code']).toBe('policy_denied');
    expect(stack.provider.calls).toHaveLength(0);
    await bind(version, 'platform', { expectedVersion: binding['version'], active: false });
    expect((await evaluate(a))['applicability']).toBe('no_applicable_policy');
  });
  it('requires authoritative business identity then reserves one operation across action IDs', async () => {
    const version = await publish('organization', 'required_capability.v1', {
      capability: 'action.execute',
    });
    await bind(version, 'organization');
    const a = await action();
    const b = await action();
    expect((await evaluate(a))['outcome']).toBe('unavailable');
    const key = `synthetic-business-invoice:${randomUUID()}`;
    await target(a, key);
    await target(b, key);
    const results = await Promise.all([approve(a), approve(b)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(results.find((r) => r.status === 400)?.body['code']).toBe('policy_denied');
    const rows = await stack.ownerQuery(
      'SELECT count(*)::int AS count FROM core.universal_policy_operations WHERE tenant_id=$1',
      [stack.ids['tenantA']],
    );
    expect(rows.rows[0]['count']).toBe(1);
    expect(stack.provider.calls).toHaveLength(0);
  });
  it('rechecks current policy before approval and dispatch; cached allow cannot survive a denial', async () => {
    const a = await action('late policy synthetic invoice');
    await target(a);
    expect((await evaluate(a))['outcome']).toBe('allow');
    const deny = await publish('platform', 'deny.v1');
    const binding = await bind(deny, 'platform');
    expect((await approve(a)).body['code']).toBe('policy_denied');
    expect((await evaluate(a))['outcome']).toBe('deny');
    await bind(deny, 'platform', { expectedVersion: binding['version'], active: false });
    expect((await approve(a)).status).toBe(200);
    const renewed = await bind(deny, 'platform', { expectedVersion: 2, active: true });
    await expect(
      stack.ownerQuery(
        "UPDATE core.actions SET lifecycle='dispatching',version=version+1 WHERE tenant_id=$1 AND action_id=$2",
        [stack.ids['tenantA'], a['actionId']],
      ),
    ).rejects.toThrow();
    expect(stack.provider.calls).toHaveLength(0);
    await bind(deny, 'platform', { expectedVersion: renewed['version'], active: false });
  });
});
