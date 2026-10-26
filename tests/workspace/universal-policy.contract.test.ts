import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseEvaluateUniversalPolicyRequest,
  parsePublishUniversalPolicyRequest,
  parseBindUniversalPolicyRequest,
  parseUniversalPolicyEvidenceRequest,
  parseUniversalPolicyDelegationRequest,
  parseUniversalPolicyTargetRequest,
} from '../../packages/contracts/src/universal-policy.ts';
import {
  loadModuleBundle,
  manifestDigest,
  parseModuleManifest,
  assertValue,
} from '../../packages/module-kit/src/index.ts';

const contractVersion = 'universal-policy.v1';
const evidence = () => ({
  contractVersion,
  actionId: randomUUID(),
  policyVersionId: randomUUID(),
  criteriaSha256: 'a'.repeat(64),
  modelId: 'test-classifier',
  modelVersion: 'fixture.v1',
  inputSha256: 'b'.repeat(64),
  factsRevision: 'c'.repeat(64),
  labels: ['permitted', 'prohibited', 'uncertain'],
  probabilities: [0.334, 0.334, 0.333],
  confidence: 0.7,
  observedAt: '2026-10-26T12:00:00Z',
  expiresAt: '2026-10-26T12:01:00Z',
});
describe('universal-policy.v1 authority contracts', () => {
  it('ships a new immutable complete-set module without changing older runtime artifacts', async () => {
    const path = resolve('modules/cogit-universal-policy');
    const manifest = parseModuleManifest(
      JSON.parse(await readFile(resolve(path, 'manifest.json'), 'utf8')),
    );
    const bundle = await loadModuleBundle(path, manifestDigest(manifest));
    expect(bundle.manifest.exports[0]).toMatchObject({
      key: 'action.evaluate',
      contractId: 'universal-policy.v1',
      requiredPolicies: [],
    });
    expect(bundle.manifest.policies).toEqual([]);
    expect(bundle.manifest.exports[0]?.inputSchema.properties).not.toHaveProperty('policyRefs');
    await expect(loadModuleBundle(path, '0'.repeat(64))).rejects.toThrow();
  });
  it('accepts only the canonical action reference, never caller identity or verdicts', () => {
    const input = { contractVersion, actionId: randomUUID() };
    expect(parseEvaluateUniversalPolicyRequest(input)).toEqual(input);
    for (const key of [
      'tenantId',
      'principalId',
      'agentId',
      'representedUserPrincipalId',
      'operationKey',
      'outcome',
      'policyRefs',
    ]) {
      expect(() => parseEvaluateUniversalPolicyRequest({ ...input, [key]: 'forged' })).toThrow();
    }
    expect(() =>
      parseEvaluateUniversalPolicyRequest({ ...input, contractVersion: 'v0' }),
    ).toThrow();
    expect(() => parseEvaluateUniversalPolicyRequest({ ...input, actionId: 'not-uuid' })).toThrow();
  });
  it('enforces the module cohort capacity without truncating a complete policy set', async () => {
    const manifest = parseModuleManifest(
      JSON.parse(await readFile(resolve('modules/cogit-universal-policy/manifest.json'), 'utf8')),
    );
    const requirements =
      manifest.exports[0]!.outputSchema.properties!['policySet']!.properties!['requirements']!;
    const item = {
      bindingId: randomUUID(),
      policyId: randomUUID(),
      policyVersionId: randomUUID(),
      scope: 'organization',
      evaluatorKey: 'deny.v1',
      evaluatorVersion: 1,
      criteriaSha256: null,
    };
    expect(requirements.maxItems).toBe(1000);
    expect(() =>
      assertValue(
        requirements,
        Array.from({ length: 1000 }, () => item),
      ),
    ).not.toThrow();
    expect(() =>
      assertValue(
        requirements,
        Array.from({ length: 1001 }, () => item),
      ),
    ).toThrow();
    const oversized = structuredClone(manifest);
    oversized.exports[0]!.outputSchema.properties!['policySet']!.properties![
      'requirements'
    ]!.maxItems = 1024;
    expect(() => parseModuleManifest(oversized)).toThrow();
  });
  it('keeps native rounded probabilities and confidence distinct', () => {
    const input = evidence();
    expect(parseUniversalPolicyEvidenceRequest(input)).toEqual(input);
    expect(() =>
      parseUniversalPolicyEvidenceRequest({ ...input, probabilities: [0.7, 0.7, 0.1] }),
    ).toThrow();
    expect(() =>
      parseUniversalPolicyEvidenceRequest({ ...input, probabilities: [1, 0] }),
    ).toThrow();
    expect(() =>
      parseUniversalPolicyEvidenceRequest({ ...input, probabilities: [NaN, 0, 1] }),
    ).toThrow();
    expect(() =>
      parseUniversalPolicyEvidenceRequest({ ...input, expiresAt: input.observedAt }),
    ).toThrow();
    expect(() =>
      parseUniversalPolicyEvidenceRequest({ ...input, producerPrincipalId: randomUUID() }),
    ).toThrow();
  });
  it('does not admit executable policy content or optional applicability', () => {
    const input = {
      contractVersion,
      scope: 'organization',
      policyKey: 'fixture.rule',
      evaluatorKey: 'deny.v1',
      parameters: {},
    };
    expect(parsePublishUniversalPolicyRequest(input)).toEqual(input);
    expect(() =>
      parsePublishUniversalPolicyRequest({ ...input, evaluatorKey: 'python.eval' }),
    ).toThrow();
    expect(() =>
      parsePublishUniversalPolicyRequest({ ...input, parameters: { expression: 'return True' } }),
    ).toThrow();
    const binding = {
      contractVersion,
      scope: 'organization',
      policyVersionId: randomUUID(),
      agentId: null,
      representedUserPrincipalId: null,
      expectedVersion: 0,
      active: true,
    };
    expect(parseBindUniversalPolicyRequest(binding)).toEqual(binding);
    expect(() => parseBindUniversalPolicyRequest({ ...binding, required: false })).toThrow();
  });
  it('requires explicit versioned delegation and trusted target commitments', () => {
    const input = {
      contractVersion,
      executionId: randomUUID(),
      representedUserPrincipalId: randomUUID(),
      expiresAt: '2026-10-26T13:00:00Z',
      active: true,
      expectedVersion: 0,
    };
    expect(parseUniversalPolicyDelegationRequest(input)).toEqual(input);
    expect(() => parseUniversalPolicyDelegationRequest({ ...input, expiresAt: 'never' })).toThrow();
    const target = {
      contractVersion,
      actionId: randomUUID(),
      businessKey: 'synthetic:invoice:42',
      targetVersion: '1',
      payloadSha256: 'a'.repeat(64),
    };
    expect(parseUniversalPolicyTargetRequest(target)).toEqual(target);
    expect(() =>
      parseUniversalPolicyTargetRequest({ ...target, actorPrincipalId: randomUUID() }),
    ).toThrow();
  });
});
