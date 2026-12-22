import { describe, expect, it } from 'vitest';
import { HTTP_OPERATIONS, QUEUE_CLEANUP_HTTP_OPERATIONS } from '@agentdb/contracts';
import {
  ACTIVE_HTTP_OPERATIONS,
  isRemovedV1Operation,
  resolveHttpAuthClass,
} from '../../services/api/src/auth-catalog.js';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ITEM = '33333333-3333-4333-8333-333333333333';

describe('v2 edge catalog', () => {
  it('drops every removed v1 route family from the edge', () => {
    const removed = [
      ['POST', '/v1/universal-policy/evaluations'],
      ['POST', '/v1/admin/universal-policy/versions'],
      ['POST', '/v1/agent-settings'],
      ['POST', '/v1/agent-specializations/lookup'],
      ['POST', '/v1/governance/snapshots'],
      ['POST', '/v1/policy-versions'],
      ['POST', '/v1/policy-bindings'],
      ['GET', `/v1/worker/attempts/${ITEM}/governance-snapshot`],
      ['POST', `/v1/worker/executions/${ITEM}/governance/evaluations`],
      ['POST', `/v1/worker/executions/${ITEM}/governance/coverage`],
      ['POST', '/v1/modules/cogit.invoice/settings'],
      ['POST', `/v1/worker/attempts/${ITEM}/human-decisions`],
      ['POST', `/v1/human-decisions/${ITEM}/decide`],
      ['POST', '/v1/discovery-checkpoints'],
      ['POST', `/v1/case-intakes/${ITEM}/triage`],
      ['POST', `/v1/case-intakes/${ITEM}/resolution-candidates`],
      ['POST', `/v1/case-intakes/${ITEM}/resolve`],
      ['POST', `/v1/mailbox-sources/${ITEM}/scan-claims`],
      ['POST', '/v1/action-reviews/claims'],
      ['POST', '/v1/admin/recovery/unfreeze'],
      ['POST', `/v1/admin/tenants/${TENANT}/purge`],
      ['GET', `/v1/admin/tenants/${TENANT}/purge`],
      ['POST', `/v1/runs/${ITEM}/grants`],
      ['POST', `/v1/cases/${ITEM}/participants`],
      ['POST', '/v1/case-start-templates'],
      ['GET', '/v1/queue/items'],
      ['GET', '/v1/queue/dead-letter'],
      ['POST', '/v1/context-items'],
      ['GET', `/v1/provider-dispatches/${ITEM}`],
      ['POST', `/v1/worker/executions/${ITEM}/model-spend/reservations`],
      ['POST', `/v1/admin/installations/${ITEM}/retain`],
      ['POST', `/v1/admin/installations/${ITEM}/retire`],
    ] as const;
    for (const [method, path] of removed) {
      expect(resolveHttpAuthClass(method, path), `${method} ${path}`).toBeUndefined();
    }
  });

  it('keeps the kept v1 names and adds the v2 cleanup and coverage routes', () => {
    expect(resolveHttpAuthClass('POST', '/v1/processing-items/admit')).toBeDefined();
    expect(resolveHttpAuthClass('POST', '/v1/worker/claims')).toBeDefined();
    expect(resolveHttpAuthClass('POST', '/v1/governance/decisions')).toBeDefined();
    expect(
      resolveHttpAuthClass('GET', '/v1/governance/decisions/11111111-1111-4111-8111-111111111111'),
    ).toBe('client');
    expect(resolveHttpAuthClass('POST', '/v1/governance/hooks/pre-tool')).toBeDefined();
    expect(resolveHttpAuthClass('GET', '/v1/governance/coverage')).toBe('client');
    expect(resolveHttpAuthClass('GET', '/v1/queue/dead')).toBe('client');
    expect(resolveHttpAuthClass('GET', '/v1/queue/stats')).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/queue/dead/${ITEM}/redrive`)).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/queue/dead/${ITEM}/discard`)).toBe('client');
    expect(resolveHttpAuthClass('GET', '/v1/outbox/dead')).toBe('client');
    expect(resolveHttpAuthClass('POST', `/v1/outbox/dead/${ITEM}/redrive`)).toBe('client');
    expect(resolveHttpAuthClass('POST', '/v1/queue/dead/not-a-uuid/redrive')).toBeUndefined();
  });

  it('lists each active operation once and none that is removed', () => {
    const keys = ACTIVE_HTTP_OPERATIONS.map((op) => `${op.method} ${op.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(ACTIVE_HTTP_OPERATIONS.some(isRemovedV1Operation)).toBe(false);
    for (const added of QUEUE_CLEANUP_HTTP_OPERATIONS) {
      expect(isRemovedV1Operation(added)).toBe(false);
      expect(keys).toContain(`${added.method} ${added.path}`);
    }
    // The regenerated catalog itself lists no removed operation.
    expect(HTTP_OPERATIONS.some(isRemovedV1Operation)).toBe(false);
  });
});
