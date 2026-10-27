import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type pg from 'pg';
import { platformHeaders } from './publication-stack.helpers.ts';
import { sha256Hex } from './action-artifact-stack.helpers.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
export type Json = Record<string, unknown>;
const contractVersion = 'universal-policy.v1';
export async function waitForPolicyLock(client: pg.Client): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const result = await client.query(
      'SELECT EXISTS(SELECT 1 FROM pg_locks lock JOIN pg_stat_activity activity USING(pid) WHERE activity.datname=current_database() AND lock.pid<>pg_backend_pid() AND NOT lock.granted) AS blocked',
    );
    if (result.rows[0]!['blocked'] === true) return;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error('Protected transition did not reach the held policy lock');
}
export function createUniversalPolicyFixture(getStack: () => GovernanceStack) {
  async function publish(
    scope: string,
    evaluatorKey: string,
    parameters: Json = {},
  ): Promise<Json> {
    const response = await getStack().post(
      `/v1/${scope === 'platform' ? 'admin/' : ''}universal-policy/versions`,
      {
        contractVersion,
        scope,
        policyKey: `fixture.${randomUUID()}`,
        evaluatorKey,
        parameters,
      },
      scope === 'platform' ? platformHeaders(randomUUID()) : getStack().mailboxAdmin(randomUUID()),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body;
  }
  async function bind(version: Json, scope: string, extra: Json = {}): Promise<Json> {
    const response = await getStack().post(
      `/v1/${scope === 'platform' ? 'admin/' : ''}universal-policy/bindings`,
      {
        contractVersion,
        scope,
        policyVersionId: version['policyVersionId'],
        agentId: null,
        representedUserPrincipalId: null,
        expectedVersion: 0,
        active: true,
        ...extra,
      },
      scope === 'platform' ? platformHeaders(randomUUID()) : getStack().mailboxAdmin(randomUUID()),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body;
  }
  async function action(payload = 'same synthetic invoice'): Promise<Json> {
    const response = await getStack().post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'universal-fixture',
        operation: 'approve_me',
        idempotencyKey: randomUUID(),
        inputSha256: sha256Hex(payload),
      },
      getStack().ada(randomUUID()),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body;
  }
  async function target(a: Json, businessKey = randomUUID()): Promise<Json> {
    const response = await getStack().post(
      '/v1/universal-policy/targets',
      {
        contractVersion,
        actionId: a['actionId'],
        businessKey,
        targetVersion: 'fixture.v1',
        payloadSha256: a['inputSha256'],
      },
      getStack().approver(randomUUID()),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body;
  }
  async function evaluate(a: Json): Promise<Json> {
    const response = await getStack().post(
      '/v1/universal-policy/evaluations',
      { contractVersion, actionId: a['actionId'] },
      getStack().ada(randomUUID()),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body;
  }
  async function approve(a: Json) {
    return getStack().post(
      `/v1/actions/${String(a['actionId'])}/approve`,
      { expectedVersion: a['version'] },
      getStack().approver(randomUUID()),
    );
  }

  return { publish, bind, action, target, evaluate, approve };
}
