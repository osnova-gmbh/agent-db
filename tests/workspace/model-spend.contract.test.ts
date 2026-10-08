import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decimalMoneyFromFloat,
  parseAcceptQueryRequest,
  parseMarkModelSpendUncertainRequest,
  parseReconcileModelSpendRequest,
  parseReserveModelSpendRequest,
  parseSettleModelSpendRequest,
} from '../../packages/contracts/src/index.ts';

describe('model spend wire commitments', () => {
  const callId = randomUUID();
  const attemptId = randomUUID();
  const artifactId = randomUUID();
  const digest = 'a'.repeat(64);
  const reserve = {
    generation: 2,
    callId,
    requestId: 'model-request-1',
    requestSha256: digest,
    modelKey: 'model.test',
    priceVersion: 'reviewed-2026-10-08',
    currency: 'USD',
    maxInputTokens: 100,
    maxOutputTokens: 200,
  };

  it('accepts closed decimal query caps and bounded model-call identities', () => {
    expect(
      parseAcceptQueryRequest({
        input: { text: 'test' },
        modelSpend: { currency: 'USD', maxCost: '1.25' },
      }).modelSpend,
    ).toEqual({ currency: 'USD', maxCost: '1.25' });
    expect(parseReserveModelSpendRequest(reserve)).toEqual(reserve);
    for (const maxCost of [1.25, '1e3', '0.1234567890123', '-1']) {
      expect(() =>
        parseAcceptQueryRequest({
          input: { text: 'test' },
          modelSpend: { currency: 'USD', maxCost },
        }),
      ).toThrow(/validation_failed/);
    }
    for (const changed of [
      { currency: 'EUR', extra: 1 },
      { maxOutputTokens: 1_000_000_001 },
      { requestSha256: digest.toUpperCase() },
      { callId: 'not-a-uuid' },
    ]) {
      expect(() => parseReserveModelSpendRequest({ ...reserve, ...changed })).toThrow(
        /validation_failed/,
      );
    }
  });

  it('parses exact settlement, uncertainty, and fenced reconciliation bodies', () => {
    expect(
      parseSettleModelSpendRequest({
        generation: 2,
        actualInputTokens: 10,
        actualOutputTokens: 20,
        evidenceSha256: digest,
      }).actualOutputTokens,
    ).toBe(20);
    expect(
      parseMarkModelSpendUncertainRequest({ generation: 2, reasonSha256: digest }).reasonSha256,
    ).toBe(digest);
    const reconcile = {
      attemptId,
      generation: 2,
      expectedReasonSha256: digest,
      outcome: 'not_charged',
      actualInputTokens: 0,
      actualOutputTokens: 0,
      evidenceArtifactId: artifactId,
      evidenceSha256: digest,
    };
    expect(parseReconcileModelSpendRequest(reconcile)).toEqual(reconcile);
    expect(() => parseReconcileModelSpendRequest({ ...reconcile, actualInputTokens: 1 })).toThrow(
      /validation_failed/,
    );
    expect(() =>
      parseReconcileModelSpendRequest({ ...reconcile, evidenceSha256: digest, extra: true }),
    ).toThrow(/validation_failed/);
  });

  it('converts the exact float value with direction-specific decimal quantization', () => {
    expect(decimalMoneyFromFloat(1.25, 'down')).toBe('1.25');
    expect(decimalMoneyFromFloat(1.25, 'up')).toBe('1.25');
    expect(decimalMoneyFromFloat(0.3, 'down')).toBe('0.299999999999');
    expect(decimalMoneyFromFloat(0.3, 'up')).toBe('0.3');
    expect(decimalMoneyFromFloat(Number.MIN_VALUE, 'down')).toBe('0');
    expect(decimalMoneyFromFloat(Number.MIN_VALUE, 'up')).toBe('0.000000000001');
    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1_000_000_000_000]) {
      expect(() => decimalMoneyFromFloat(invalid, 'down')).toThrow(/validation_failed/);
    }
  });
});
