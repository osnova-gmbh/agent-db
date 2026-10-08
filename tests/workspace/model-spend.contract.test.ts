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
import { dispatchModelSpendCommand } from '../../packages/database/src/commands/model-spend.ts';
import type { SqlClient } from '../../packages/database/src/sql.ts';
import { dispatchModelSpendHttp } from '../../services/api/src/routes-model-spend.ts';
import { resolveHttpAuthClass } from '../../services/api/src/auth-catalog.ts';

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

  it('routes bounded worker and tenant reconciliation bodies to fixed SQL commands', async () => {
    const executionId = randomUUID();
    const runId = randomUUID();
    const identity = {
      scope: 'worker' as const,
      principalId: randomUUID(),
      requestId: randomUUID(),
      correlationId: randomUUID(),
      attemptId,
      attemptToken: 'private-attempt-token',
    };
    const calls: Array<{ name: string; input: Record<string, unknown>; status: number }> = [];
    const command = async (name: string, input: object, status: number) => {
      calls.push({ name, input: input as Record<string, unknown>, status });
      return { status, body: { ok: true } };
    };
    expect(
      resolveHttpAuthClass(
        'POST',
        `/v1/worker/executions/${executionId}/model-spend/reservations/${callId}/settle`,
      ),
    ).toBe('attempt');
    expect(
      resolveHttpAuthClass(
        'POST',
        `/v1/runs/${runId}/model-spend/reservations/${callId}/reconcile`,
      ),
    ).toBe('client');
    await dispatchModelSpendHttp(
      'POST',
      `/v1/worker/executions/${executionId}/model-spend/reservations`,
      reserve,
      identity,
      command,
    );
    await dispatchModelSpendHttp(
      'POST',
      `/v1/worker/executions/${executionId}/model-spend/reservations/${callId}/settle`,
      { generation: 2, actualInputTokens: 1, actualOutputTokens: 2, evidenceSha256: digest },
      identity,
      command,
    );
    await dispatchModelSpendHttp(
      'POST',
      `/v1/worker/executions/${executionId}/model-spend/reservations/${callId}/uncertain`,
      { generation: 2, reasonSha256: digest },
      identity,
      command,
    );
    await dispatchModelSpendHttp(
      'POST',
      `/v1/runs/${runId}/model-spend/reservations/${callId}/reconcile`,
      {
        attemptId,
        generation: 2,
        expectedReasonSha256: digest,
        outcome: 'not_charged',
        actualInputTokens: 0,
        actualOutputTokens: 0,
        evidenceArtifactId: artifactId,
        evidenceSha256: digest,
      },
      { ...identity, scope: 'tenant' },
      command,
    );
    expect(calls.map(({ name, status }) => [name, status])).toEqual([
      ['model-spend.reserve', 201],
      ['model-spend.settle', 200],
      ['model-spend.uncertain', 200],
      ['model-spend.reconcile', 200],
    ]);
    expect(calls[0]?.input).toMatchObject({
      executionId,
      callId,
      attemptToken: 'private-attempt-token',
    });
    expect(calls[3]?.input).toMatchObject({ runId, callId, attemptId });
    expect(calls[3]?.input).not.toHaveProperty('attemptToken');
    expect(() =>
      dispatchModelSpendHttp(
        'POST',
        `/v1/worker/executions/${executionId}/model-spend/reservations`,
        { ...reserve, surprise: true },
        identity,
        command,
      ),
    ).toThrow(/validation_failed/);

    const sqlCalls: Array<{ sql: string; values: unknown[] | undefined }> = [];
    const sql: SqlClient = {
      async query(query, values) {
        sqlCalls.push({ sql: query, values });
        return { rows: [{ result: { ok: true } }] };
      },
    };
    await dispatchModelSpendCommand(sql, 'model-spend.reserve', {
      ...calls[0]?.input,
      idempotencyKey: 'stable-key',
    });
    await dispatchModelSpendCommand(sql, 'model-spend.reconcile', {
      ...calls[3]?.input,
      idempotencyKey: 'other-key',
    });
    expect(sqlCalls[0]?.sql).toBe('SELECT core.cmd_reserve_model_spend($1::jsonb,$2) AS result');
    expect(sqlCalls[0]?.values?.[1]).toBe('private-attempt-token');
    expect(JSON.parse(String(sqlCalls[0]?.values?.[0]))).not.toHaveProperty('attemptToken');
    expect(sqlCalls[1]?.sql).toBe('SELECT core.cmd_reconcile_model_spend($1::jsonb) AS result');
    expect(JSON.parse(String(sqlCalls[1]?.values?.[0]))).not.toHaveProperty('idempotencyKey');
    expect(() =>
      dispatchModelSpendCommand(sql, 'model-spend.reserve', {
        ...calls[0]?.input,
        attemptToken: undefined,
      }),
    ).toThrow(/validation_failed/);
  });
});
