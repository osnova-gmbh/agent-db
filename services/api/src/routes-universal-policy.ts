import {
  parseEvaluateUniversalPolicyRequest,
  parsePublishUniversalPolicyRequest,
  parseBindUniversalPolicyRequest,
  parseUniversalPolicyEvidenceRequest,
  parseUniversalPolicyDelegationRequest,
  parseUniversalPolicyTargetRequest,
  parseUniversalPolicyReviewRequest,
} from '@agentdb/contracts';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
export function dispatchUniversalPolicyHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
): Result | undefined {
  if (method !== 'POST') return undefined;
  if (path === '/v1/universal-policy/evaluations')
    return command('universal.policy.evaluate', parseEvaluateUniversalPolicyRequest(body), 200);
  if (path === '/v1/universal-policy/versions' || path === '/v1/admin/universal-policy/versions')
    return command('universal.policy.publish', parsePublishUniversalPolicyRequest(body), 201);
  if (path === '/v1/universal-policy/bindings' || path === '/v1/admin/universal-policy/bindings')
    return command('universal.policy.bind', parseBindUniversalPolicyRequest(body), 200);
  if (path === '/v1/universal-policy/evidence')
    return command('universal.policy.evidence', parseUniversalPolicyEvidenceRequest(body), 201);
  if (path === '/v1/universal-policy/delegations')
    return command('universal.policy.delegate', parseUniversalPolicyDelegationRequest(body), 200);
  if (path === '/v1/universal-policy/targets')
    return command('universal.policy.target', parseUniversalPolicyTargetRequest(body), 201);
  if (path === '/v1/universal-policy/reviews')
    return command('universal.policy.review', parseUniversalPolicyReviewRequest(body), 200);
  return undefined;
}
