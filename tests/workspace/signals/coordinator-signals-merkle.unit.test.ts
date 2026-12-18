import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  createAsyncMerkleSealer,
  createSignalContinuationController,
  DEFAULT_MERKLE_SEAL_INTERVAL_MS,
  mapRecoverability,
  RECOVERABILITY_CONTROLLER_VERSION,
  resolveRecoverabilityDisposition,
  type SignalNotificationEvent,
  type SignalNotificationSubscriber,
} from '../../../services/coordinator/src/main.ts';
import {
  computeEventLeafHash,
  computeMerkleRoot,
  matchesSignalPredicate,
  type SignalRecordRow,
} from '../../../packages/database/src/signals.ts';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const SIGNAL_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_1 = '33333333-3333-4333-8333-333333333333';
const EVENT_2 = '44444444-4444-4444-8444-444444444444';
const EVENT_3 = '55555555-5555-4555-8555-555555555555';

function sha(text: string): Buffer {
  return createHash('sha256').update(text, 'utf8').digest();
}

describe('WS4-T03 recoverability disposition policy', () => {
  it('resolves all five recoverability classes deterministically at policy v1', () => {
    expect(RECOVERABILITY_CONTROLLER_VERSION).toBe(1);
    expect(resolveRecoverabilityDisposition('automatic_retry')).toMatchObject({
      controllerVersion: 1,
      action: 'retry',
      shouldMaterializeSuccessor: true,
      replanRequired: false,
      terminalFailure: false,
    });
    expect(resolveRecoverabilityDisposition('agent_replan')).toMatchObject({
      controllerVersion: 1,
      action: 'replan',
      shouldMaterializeSuccessor: true,
      replanRequired: true,
      terminalFailure: false,
    });
    expect(resolveRecoverabilityDisposition('requires_user_input')).toMatchObject({
      action: 'wait_for_input',
      shouldParkForInput: true,
      shouldMaterializeSuccessor: false,
    });
    expect(resolveRecoverabilityDisposition('requires_operator')).toMatchObject({
      action: 'request_attention',
      shouldRequestAttention: true,
      shouldMaterializeSuccessor: false,
    });
    expect(resolveRecoverabilityDisposition('nonrecoverable')).toMatchObject({
      action: 'fail',
      terminalFailure: true,
      shouldMaterializeSuccessor: false,
    });
    expect(mapRecoverability('agent_replan')).toBe('replan');
    expect(() => resolveRecoverabilityDisposition('automatic_retry', 99)).toThrow(
      'unsupported_recoverability_controller_version',
    );
  });
});

describe('Merkle batch root and 100 ms async sealer', () => {
  it('computes deterministic domain-separated Merkle roots for even and odd batch sizes', () => {
    const l1 = { seq: '1', eventId: EVENT_1, payloadSha256: sha('e1') };
    const l2 = { seq: '2', eventId: EVENT_2, payloadSha256: sha('e2') };
    const l3 = { seq: '3', eventId: EVENT_3, payloadSha256: sha('e3') };

    const singleRoot = computeMerkleRoot([l1]);
    expect(singleRoot.equals(computeEventLeafHash(l1))).toBe(true);

    const oddRoot = computeMerkleRoot([l1, l2, l3]);
    expect(oddRoot.length).toBe(32);
    expect(oddRoot.equals(computeMerkleRoot([l1, l2, l3]))).toBe(true);

    const mutated = computeMerkleRoot([
      l1,
      l2,
      { seq: '3', eventId: EVENT_3, payloadSha256: sha('e3-tampered') },
    ]);
    expect(oddRoot.equals(mutated)).toBe(false);
  });

  it('seals unsealed batches periodically at 100 ms default and respects recovery freeze', async () => {
    expect(DEFAULT_MERKLE_SEAL_INTERVAL_MS).toBe(100);
    let frozen = true;
    const metrics: Array<{ name: string; attrs: Record<string, unknown> }> = [];
    const sealPendingBatches = vi.fn(async () => [
      {
        batchId: '1',
        tenantId: TENANT_ID,
        firstSeq: '1',
        lastSeq: '3',
        eventCount: 3,
        merkleRootHex: 'ab'.repeat(32),
        previousBatchRootHex: null,
        sealedAt: '2026-12-18T03:00:00.000Z',
      },
    ]);

    const sealer = createAsyncMerkleSealer({
      backend: { sealPendingBatches },
      intervalMs: 25,
      isFrozen: async () => frozen,
      telemetry: {
        capability: 'redacted-telemetry',
        record: (name, attrs) => metrics.push({ name, attrs: { ...attrs } }),
      },
    });

    expect(await sealer.sealOnce()).toEqual([]);
    expect(sealPendingBatches).not.toHaveBeenCalled();

    frozen = false;
    await sealer.start();
    await new Promise((resolve) => setTimeout(resolve, 90));
    await sealer.stop();

    expect(sealPendingBatches).toHaveBeenCalled();
    expect(sealer.stats().batchesSealed).toBeGreaterThanOrEqual(1);
    expect(sealer.stats().eventsSealed).toBeGreaterThanOrEqual(3);
    expect(metrics.some((m) => m.name === 'events.merkle_batch_sealed')).toBe(true);
  });
});

describe('WS4-T04..T05 signal predicate matching and continuation controller', () => {
  const sampleSignal: Pick<
    SignalRecordRow,
    | 'signalTypeKey'
    | 'normalizedCode'
    | 'severity'
    | 'recoverability'
    | 'consumerPlanes'
    | 'sourceIdentity'
    | 'requestId'
    | 'ruleId'
    | 'scopeRefs'
    | 'details'
    | 'status'
  > = {
    signalTypeKey: 'coding.hook_feedback',
    normalizedCode: 'GATE_PASSED',
    severity: 'low',
    recoverability: 'automatic_retry',
    consumerPlanes: ['coding_agent', 'controller'],
    sourceIdentity: 'hook:1',
    requestId: 'req-9',
    ruleId: 'rule-7',
    scopeRefs: { caseId: EVENT_1, runId: EVENT_2 },
    details: { gate: 'typecheck', nested: { ok: true } },
    status: 'active',
  };

  it('matches flat and composite signal predicates and fails closed on empty predicates', () => {
    expect(matchesSignalPredicate({}, sampleSignal)).toBe(false);
    expect(matchesSignalPredicate({ matchAny: true }, sampleSignal)).toBe(true);
    expect(
      matchesSignalPredicate(
        {
          signalTypeKey: 'coding.hook_feedback',
          normalizedCode: 'gate_passed',
          detailsMatch: { gate: 'typecheck', nested: { ok: true } },
        },
        sampleSignal,
      ),
    ).toBe(true);
    expect(
      matchesSignalPredicate(
        {
          mode: 'timer_or_signal',
          signal: {
            signalTypeKey: 'coding.hook_feedback',
            consumerPlanes: ['controller'],
            runId: EVENT_2,
          },
        },
        sampleSignal,
      ),
    ).toBe(true);
    expect(
      matchesSignalPredicate(
        { signalTypeKey: 'coding.hook_feedback', detailsMatch: { gate: 'lint' } },
        sampleSignal,
      ),
    ).toBe(false);
    expect(
      matchesSignalPredicate(
        { signalTypeKey: 'coding.hook_feedback' },
        { ...sampleSignal, status: 'superseded' },
      ),
    ).toBe(false);
  });

  it('reacts to NOTIFY events, resolves WS4-T03 disposition, and runs sweep fallback', async () => {
    let listener: ((payload: SignalNotificationEvent) => void | Promise<void>) | undefined;
    const subscriber: SignalNotificationSubscriber = {
      start: async (onSignal) => {
        listener = onSignal;
      },
      stop: async () => {
        listener = undefined;
      },
    };

    const evaluateSignal = vi.fn(async () => [
      {
        continued: true,
        reason: 'continued',
        tenantId: TENANT_ID,
        waitId: EVENT_1,
        triggerKind: 'signal' as const,
        signalId: SIGNAL_ID,
        predecessorWorkItemId: EVENT_2,
        successorWorkItemId: EVENT_3,
        successorGeneration: 2,
        continuationKey: 'wait.continuation' as const,
        eventId: EVENT_1,
      },
    ]);
    const sweepSignalWaits = vi.fn(async () => []);
    const sweepDueTimers = vi.fn(async () => []);
    const dispositions: string[] = [];

    const controller = createSignalContinuationController({
      backend: { evaluateSignal, sweepSignalWaits, sweepDueTimers },
      subscriber,
      sweepIntervalMs: 40,
      onDisposition: (_sig, disp) => {
        dispositions.push(disp.action);
      },
    });

    await controller.start();
    await listener?.({
      event: 'inserted',
      tenantId: TENANT_ID,
      signalId: SIGNAL_ID,
      signalTypeKey: 'coding.hook_feedback',
      severity: 'medium',
      recoverability: 'agent_replan',
      status: 'active',
      visibilityTier: 'worker',
      consumerPlanes: ['coding_agent'],
      requestId: 'req-1',
      ruleId: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    await controller.stop();

    expect(dispositions).toEqual(['replan']);
    expect(evaluateSignal).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      signalId: SIGNAL_ID,
      limit: 50,
    });
    expect(sweepSignalWaits).toHaveBeenCalled();
    expect(sweepDueTimers).toHaveBeenCalled();
    expect(controller.stats().waitsContinuedBySignal).toBe(1);
    expect(controller.stats().sweepPasses).toBeGreaterThanOrEqual(1);
  });
});
