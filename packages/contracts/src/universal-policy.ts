import { asRecord } from './parse.js';
import { validateGovernanceValue } from './governance.js';
import {
  universalPolicyEvaluationRequestSchema,
  universalPolicyPublishRequestSchema,
  universalPolicyBindRequestSchema,
  universalPolicyEvidenceRequestSchema,
  universalPolicyDelegationRequestSchema,
  universalPolicyTargetRequestSchema,
  universalPolicyReviewRequestSchema,
} from './schema/universal-policy-schemas.js';
import type { JsonSchema } from './schema/types.js';

export const UNIVERSAL_POLICY_CONTRACT = 'universal-policy.v1';
export type UniversalPolicyOutcome = 'allow' | 'deny' | 'review' | 'unavailable';
export type UniversalPolicyEvaluationRequest = {
  contractVersion: 'universal-policy.v1';
  actionId: string;
};

function parse(value: unknown, schema: JsonSchema): Record<string, unknown> {
  const input = asRecord(value);
  if (Buffer.byteLength(JSON.stringify(input), 'utf8') > 16384)
    throw new Error('validation_failed');
  validateGovernanceValue(input, schema);
  for (const key of [
    'actionId',
    'executionId',
    'policyVersionId',
    'agentId',
    'representedUserPrincipalId',
  ]) {
    const id = input[key];
    if (
      id !== undefined &&
      id !== null &&
      (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
    )
      throw new Error('validation_failed');
  }
  return input;
}
export function parseEvaluateUniversalPolicyRequest(
  value: unknown,
): UniversalPolicyEvaluationRequest {
  return parse(value, universalPolicyEvaluationRequestSchema) as UniversalPolicyEvaluationRequest;
}
export function parsePublishUniversalPolicyRequest(value: unknown): Record<string, unknown> {
  return parse(value, universalPolicyPublishRequestSchema);
}
export function parseBindUniversalPolicyRequest(value: unknown): Record<string, unknown> {
  return parse(value, universalPolicyBindRequestSchema);
}
export function parseUniversalPolicyDelegationRequest(value: unknown): Record<string, unknown> {
  const input = parse(value, universalPolicyDelegationRequestSchema);
  if (!Number.isFinite(Date.parse(String(input['expiresAt']))))
    throw new Error('validation_failed');
  return input;
}
export function parseUniversalPolicyTargetRequest(value: unknown): Record<string, unknown> {
  return parse(value, universalPolicyTargetRequestSchema);
}
export function parseUniversalPolicyReviewRequest(value: unknown): Record<string, unknown> {
  return parse(value, universalPolicyReviewRequestSchema);
}
export function parseUniversalPolicyEvidenceRequest(value: unknown): Record<string, unknown> {
  const input = parse(value, universalPolicyEvidenceRequestSchema);
  const observed = Date.parse(String(input['observedAt']));
  const expires = Date.parse(String(input['expiresAt']));
  const labels = input['labels'] as string[];
  const probabilities = input['probabilities'] as number[];
  if (
    !Number.isFinite(observed) ||
    !Number.isFinite(expires) ||
    expires <= observed ||
    labels.length !== probabilities.length
  )
    throw new Error('validation_failed');
  if (Math.abs(probabilities.reduce((sum, p) => sum + p, 0) - 1) > labels.length * 0.001)
    throw new Error('validation_failed');
  return input;
}
