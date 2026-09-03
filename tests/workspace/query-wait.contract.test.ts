import { describe, expect, it } from 'vitest';
import {
  parseAcceptQueryRequest,
  parseCreateCaseRequest,
  parseCreateCheckpointRequest,
  parseCreateWaitRequest,
  parseMutateParticipantRequest,
  parseTransitionCaseRequest,
} from '../../packages/contracts/src/index.ts';

describe('query and wait contract schemas', () => {
  it('rejects caller identity on case and wait bodies', () => {
    expect(() => parseCreateCaseRequest({ tenantId: 'x', title: 'Case' })).toThrow(
      /tenant_scope_violation/,
    );
    expect(() => parseCreateCaseRequest({ principalId: 'x', title: 'Case' })).toThrow(
      /tenant_scope_violation/,
    );
    expect(() => parseCreateWaitRequest({ tenantId: 'x', kind: 'human' })).toThrow(
      /tenant_scope_violation/,
    );
    expect(() => parseMutateParticipantRequest({ tenantId: 'x', principalId: 'p' })).toThrow(
      /tenant_scope_violation/,
    );
  });

  it('parses case-aware query, transitions, and checkpoints', () => {
    const query = parseAcceptQueryRequest({
      caseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      taskId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      input: { text: 'resume' },
    });
    expect(query.caseId).toMatch(/^aaaaaaaa/);
    expect(query.taskId).toMatch(/^bbbbbbbb/);
    expect(parseTransitionCaseRequest({ expectedVersion: 2, lifecycle: 'waiting' })).toEqual({
      expectedVersion: 2,
      lifecycle: 'waiting',
    });
    expect(
      parseCreateCheckpointRequest({
        generation: 1,
        payload: { format: 'agentdb.checkpoint.v1', step: 3 },
      }).payload.format,
    ).toBe('agentdb.checkpoint.v1');
  });
});
