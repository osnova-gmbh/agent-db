import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { platformHeaders, tenantHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * The Runtime's approval read over HTTP on PostgreSQL 17 (20261222220000): the requesting
 * generation opens a mandatory human wait on its case (POST /v1/cases/{caseId}/waits), records
 * the decision against it (POST /v1/governance/decisions {requestId, ruleId, waitId}) and parks.
 * A separate reviewer resolves it. A later generation then reads the decision exactly as the
 * Runtime's DecisionTransport.refresh does, POST /v1/governance/decisions {decisionId} with the
 * fixed key cogit:decision-read:<decisionId>, and sees humanResolution.answer. Every principal
 * comes from the admin routes; nothing is granted around them.
 */
it('reads an approve or reject resolution back as a later generation and refuses other tenants', async () => {
  const stack = await startQueryWaitStack({
    project: 'governance-decision-read-' + randomUUID().slice(0, 8),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
    queueBacked: false,
  });
  try {
    const { tenantA } = stack.ids;
    const member = async (subject: string): Promise<(key: string) => Record<string, string>> => {
      const resolved = await stack.post(
        '/v1/admin/principals/resolve',
        { issuer: 'https://idp.example', subject, kind: 'user', displayName: subject },
        platformHeaders(`decision-read-${subject}-${randomUUID()}`),
      );
      expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
      const membership = await stack.post(
        '/v1/admin/memberships',
        { tenantId: tenantA, principalId: resolved.body['principalId'], role: 'member' },
        platformHeaders(`decision-read-${subject}-member-${randomUUID()}`),
      );
      expect(membership.status, JSON.stringify(membership.body)).toBe(201);
      return (key) => tenantHeaders('https://idp.example', subject, tenantA!, key);
    };
    const reviewer = await member('decision-reviewer');

    // The requesting generation: one case, one mandatory human wait, one pending decision.
    const park = async (label: string) => {
      const opened = await stack.post('/v1/cases', { title: label }, stack.ada(`${label}-case`));
      expect(opened.status, JSON.stringify(opened.body)).toBe(201);
      const wait = await stack.post(
        `/v1/cases/${String(opened.body['caseId'])}/waits`,
        { kind: 'human', mandatory: true },
        stack.ada(`${label}-wait`),
      );
      expect(wait.status, JSON.stringify(wait.body)).toBe(201);
      const waitId = String(wait.body['waitId']);
      const requestId = `runtime:${label}-${randomUUID()}`;
      const recorded = await stack.post(
        '/v1/governance/decisions',
        { requestId, ruleId: 'runtime.approval', waitId },
        stack.ada(`${label}-record`),
      );
      expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
      expect(recorded.body).toMatchObject({
        requestId,
        ruleId: 'runtime.approval',
        status: 'pending',
        humanResolution: null,
      });
      return { waitId, requestId, decisionId: String(recorded.body['decisionId']) };
    };
    // DecisionTransport.refresh: body {decisionId}, key cogit:decision-read:<decisionId>.
    const runtimeRead = (
      decisionId: string,
      headers = stack.ada(`cogit:decision-read:${decisionId}`),
    ) => stack.post('/v1/governance/decisions', { decisionId }, headers);
    const resolve = (decisionId: string, answer: string, key: string) =>
      stack.post(
        '/v1/governance/decisions',
        { decisionId, humanResolution: { answer } },
        reviewer(key),
      );
    const waitStatus = async (waitId: string) =>
      String(
        (await stack.ownerQuery('SELECT status FROM core.waits WHERE wait_id = $1', [waitId]))
          .rows[0]?.['status'],
      );

    // Approve. While parked the read stays pending; the actor cannot resolve its own decision.
    const approved = await park('approve');
    const parked = await runtimeRead(approved.decisionId);
    expect(parked.status, JSON.stringify(parked.body)).toBe(200);
    expect(parked.body).toMatchObject({ status: 'pending', humanResolution: null });
    expect(await waitStatus(approved.waitId)).toBe('waiting');
    const self = await stack.post(
      '/v1/governance/decisions',
      { decisionId: approved.decisionId, humanResolution: { answer: 'approve' } },
      stack.ada('approve-self'),
    );
    expect(self.status, JSON.stringify(self.body)).toBe(403);
    const resolved = await resolve(approved.decisionId, 'approve', 'approve-resolve');
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body).toMatchObject({ status: 'resolved', waitSatisfied: true });
    expect(await waitStatus(approved.waitId)).toBe('satisfied');
    // The later generation reuses the same read key: no stale pending replay.
    const later = await runtimeRead(approved.decisionId);
    expect(later.status, JSON.stringify(later.body)).toBe(200);
    expect(later.body).toMatchObject({
      decisionId: approved.decisionId,
      requestId: approved.requestId,
      ruleId: 'runtime.approval',
      status: 'resolved',
      humanResolution: { answer: 'approve' },
    });
    expect(Number.isNaN(Date.parse(String(later.body['resolvedAt'])))).toBe(false);
    // A read changes nothing: the wait stays satisfied and no new signal is emitted.
    expect(later.body).toMatchObject({ waitSatisfied: false, signals: [] });

    // Reject. The later generation sees answer reject, and the resolution is final.
    const rejected = await park('reject');
    expect((await resolve(rejected.decisionId, 'reject', 'reject-resolve')).status).toBe(200);
    const read = await runtimeRead(rejected.decisionId);
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(read.body).toMatchObject({ status: 'resolved', humanResolution: { answer: 'reject' } });
    const flip = await resolve(rejected.decisionId, 'approve', 'reject-flip');
    expect(flip.status, JSON.stringify(flip.body)).toBe(409);
    expect((await runtimeRead(rejected.decisionId)).body).toMatchObject({
      humanResolution: { answer: 'reject' },
    });

    // Another tenant cannot read, resolve or even detect the decision.
    const foreign = await runtimeRead(
      approved.decisionId,
      stack.bev(`cogit:decision-read:${approved.decisionId}`),
    );
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(404);
    expect(JSON.stringify(foreign.body)).not.toContain('approve');
    const foreignResolve = await stack.post(
      '/v1/governance/decisions',
      { decisionId: rejected.decisionId, humanResolution: { answer: 'approve' } },
      stack.bev('foreign-resolve'),
    );
    expect(foreignResolve.status, JSON.stringify(foreignResolve.body)).toBe(404);
    // Platform scope is no tenant caller.
    const platform = await stack.post(
      '/v1/governance/decisions',
      { decisionId: approved.decisionId },
      platformHeaders('platform-read'),
    );
    expect(platform.status, JSON.stringify(platform.body)).toBe(403);
  } finally {
    await stack.stop();
  }
}, 240_000);
