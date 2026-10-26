import { AGENTDB_ID, NON_EMPTY_STRING } from './primitives.js';
import { strictRequest, responseObject } from './types.js';
const VERSION = { type: 'string', enum: ['universal-policy.v1'] };
export const universalPolicyReviewRequestSchema = strictRequest(
  {
    contractVersion: VERSION,
    actionId: AGENTDB_ID,
    requirementKey: { type: 'string', pattern: '^up[.][0-9a-f]{64}$', maxLength: 67 },
    decision: { type: 'string', enum: ['approve', 'reject'] },
  },
  ['contractVersion', 'actionId', 'requirementKey', 'decision'],
);
export const universalPolicyReviewResourceSchema = responseObject(
  {
    contractVersion: VERSION,
    actionId: AGENTDB_ID,
    requirementKey: NON_EMPTY_STRING(128),
    decision: { type: 'string', enum: ['approve', 'reject'] },
    decidedAt: { type: 'string', format: 'date-time' },
  },
  ['contractVersion', 'actionId', 'requirementKey', 'decision', 'decidedAt'],
);
