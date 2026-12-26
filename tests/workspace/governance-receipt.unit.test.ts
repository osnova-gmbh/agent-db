import { expect, it } from 'vitest';
import { parseGovernanceDecisionRequest } from '../../packages/contracts/src/governance-hooks.ts';

it('includes the hook receipt prefix in the 128-character ruleId limit', () => {
  for (const prefix of ['', 'rule_set:']) {
    const ruleId = prefix + 'a'.repeat(128 - prefix.length);
    expect(parseGovernanceDecisionRequest({ requestId: 'decision', ruleId }).ruleId).toBe(ruleId);
    expect(() =>
      parseGovernanceDecisionRequest({ requestId: 'decision', ruleId: ruleId + 'a' }),
    ).toThrow('validation_failed');
  }
});
