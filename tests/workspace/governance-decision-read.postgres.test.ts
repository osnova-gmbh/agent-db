import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { platformHeaders, tenantHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * GET /v1/governance/decisions/{decisionId} (20261222220000) on PostgreSQL 17: a caller opens a
 * human wait on its case, records the decision against it and parks; an eligible reviewer
 * resolves it; a later request by the caller reads the decision back with its human resolution.
 * Every principal comes from the admin routes, and nothing is granted around them.
 */
it('reads an approved or rejected decision back and refuses other callers and tenants', async () => {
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
    const outsider = await member('decision-outsider');

    // The requesting generation: one case, one mandatory human wait, one pending decision.
    const park = async (label: string) => {
      const opened = await stack.post('/v1/cases', { title: label }, stack.ada(`${label}-case`));
      expect(opened.status, JSON.stringify(opened.body)).toBe(201);
      const caseId = String(opened.body['caseId']);
      const wait = await stack.post(
        `/v1/cases/${caseId}/waits`,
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
      });
      return { caseId, waitId, requestId, decisionId: String(recorded.body['decisionId']) };
    };
    const path = (decisionId: string) => `/v1/governance/decisions/${decisionId}`;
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
    const updatedAt = async (decisionId: string) =>
      (
        await stack.ownerQuery(
          'SELECT updated_at::text AS at FROM core.governance_decisions WHERE decision_id = $1',
          [decisionId],
        )
      ).rows[0]?.['at'];

    // Approve: pending until resolved, then the later generation sees answer approve.
    const approved = await park('approve');
    const pending = await stack.get(path(approved.decisionId), stack.ada('approve-pending-read'));
    expect(pending.status, JSON.stringify(pending.body)).toBe(200);
    expect(pending.body).toMatchObject({
      decisionId: approved.decisionId,
      requestId: approved.requestId,
      ruleId: 'runtime.approval',
      waitId: approved.waitId,
      status: 'pending',
      humanResolution: null,
      resolvedAt: null,
    });
    // The actor may not resolve its own decision.
    const self = await stack.post(
      '/v1/governance/decisions',
      { decisionId: approved.decisionId, humanResolution: { answer: 'approve' } },
      stack.ada('approve-self'),
    );
    expect(self.status).toBe(403);
    const resolved = await resolve(approved.decisionId, 'approve', 'approve-resolve');
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body).toMatchObject({ status: 'resolved', waitSatisfied: true });
    expect(await waitStatus(approved.waitId)).toBe('satisfied');
    const before = await updatedAt(approved.decisionId);
    const later = await stack.get(path(approved.decisionId), stack.ada(`later-${randomUUID()}`));
    expect(later.status, JSON.stringify(later.body)).toBe(200);
    expect(later.body).toMatchObject({
      decisionId: approved.decisionId,
      requestId: approved.requestId,
      ruleId: 'runtime.approval',
      waitId: approved.waitId,
      status: 'resolved',
      humanResolution: { answer: 'approve' },
    });
    expect(typeof later.body['resolvedAt']).toBe('string');
    // The read writes nothing.
    expect(await updatedAt(approved.decisionId)).toBe(before);
    // The resolver may read it back too.
    const byReviewer = await stack.get(
      path(approved.decisionId),
      reviewer('approve-reviewer-read'),
    );
    expect(byReviewer.status).toBe(200);

    // Reject: the later generation sees answer reject, and the resolution is final.
    const rejected = await park('reject');
    expect((await resolve(rejected.decisionId, 'reject', 'reject-resolve')).status).toBe(200);
    const read = await stack.get(path(rejected.decisionId), stack.ada('reject-read'));
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(read.body).toMatchObject({ status: 'resolved', humanResolution: { answer: 'reject' } });
    expect(read.body['humanResolution']).not.toMatchObject({ answer: 'approve' });
    const flip = await resolve(rejected.decisionId, 'approve', 'reject-flip');
    expect(flip.status).toBe(409);
    expect(
      (await stack.get(path(rejected.decisionId), stack.ada('reject-reread'))).body,
    ).toMatchObject({ humanResolution: { answer: 'reject' } });

    // Another tenant, a tenant member outside the decision and an unknown id all get not_found.
    for (const [label, headers, id] of [
      ['wrong tenant', stack.bev('wrong-tenant-read'), approved.decisionId],
      ['outsider', outsider('outsider-read'), approved.decisionId],
      ['unknown', stack.ada('unknown-read'), randomUUID()],
    ] as const) {
      const refused = await stack.get(path(id), headers);
      expect(refused.status, `${label}: ${JSON.stringify(refused.body)}`).toBe(404);
      expect(JSON.stringify(refused.body)).not.toContain('approve');
    }
    // Platform scope is not a tenant caller.
    const platform = await stack.get(path(approved.decisionId), platformHeaders('platform-read'));
    expect(platform.status).toBe(403);
    // A malformed id never reaches SQL.
    const malformed = await stack.get(
      '/v1/governance/decisions/00000000-0000-0000-0000-00000000000g',
      stack.ada('malformed-read'),
    );
    expect([400, 404]).toContain(malformed.status);
  } finally {
    await stack.stop();
  }
}, 240_000);
