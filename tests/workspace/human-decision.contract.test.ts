import { describe, expect, it } from 'vitest';
import {
  parseDecideHumanRequest,
  parseRequestHumanDecisionRequest,
} from '../../packages/contracts/src/index.ts';

const decider = '11111111-1111-4111-8111-111111111111';
const request = {
  generation: 1,
  operationId: 'invoice.approve',
  payloadSha256: 'a'.repeat(64),
  authorizedDeciderId: decider,
  expiresAt: '2027-01-01T00:00:00.000Z',
};
const decision = {
  decision: 'approve',
  operationId: request.operationId,
  payloadSha256: request.payloadSha256,
  agentVersionId: decider,
  packagePinsSha256: 'b'.repeat(64),
};

describe('human decision wire boundary', () => {
  it('accepts complete request and decision identities', () => {
    expect(parseRequestHumanDecisionRequest(request)).toEqual(request);
    expect(parseDecideHumanRequest(decision)).toEqual(decision);
  });

  it('rejects caller identity, malformed hashes, and unrecognized decision fields', () => {
    expect(() => parseRequestHumanDecisionRequest({ ...request, tenantId: decider })).toThrow();
    expect(() =>
      parseRequestHumanDecisionRequest({ ...request, payloadSha256: 'short' }),
    ).toThrow();
    expect(() => parseRequestHumanDecisionRequest({ ...request, generation: 0 })).toThrow();
    expect(() => parseRequestHumanDecisionRequest({ ...request, expiresAt: '2027' })).toThrow();
    expect(() => parseDecideHumanRequest({ ...decision, decision: 'replay' })).toThrow();
    expect(() => parseDecideHumanRequest({ ...decision, packagePinsSha256: 'short' })).toThrow();
    expect(() => parseDecideHumanRequest({ ...decision, workerId: decider })).toThrow();
  });
});
