import type { CoordinatorCommandPort } from '@agentdb/application';
import type { ActionProviderAdapter, ProviderDispatchRequest } from './provider.js';

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function requestFrom(row: Record<string, unknown>): ProviderDispatchRequest {
  return {
    provider: String(row['provider']),
    operation: String(row['operation']),
    credentialAccount: String(row['credentialAccount']),
    idempotencyKey: String(row['idempotencyKey']),
    inputSha256: String(row['inputSha256'] ?? ''),
  };
}

export async function dispatchPendingActions(
  commands: CoordinatorCommandPort,
  provider?: ActionProviderAdapter,
): Promise<number> {
  const claimed = asRows(
    await commands.execute({
      name: 'coordinator.actions.claim',
      input: { limit: 10 },
      fence: 'dispatch',
    }),
  );
  for (const row of claimed) {
    let lifecycle = 'unknown';
    try {
      const result = provider
        ? await provider.dispatch(requestFrom(row))
        : { status: 'succeeded' as const };
      lifecycle = result.status === 'timeout' ? 'unknown' : result.status;
    } catch {
      lifecycle = 'unknown';
    }
    await commands.execute({
      name: 'coordinator.actions.record',
      input: {
        actionId: row['actionId'],
        attemptId: row['attemptId'],
        generation: row['generation'],
        lifecycle,
      },
      fence: 'dispatch',
    });
  }
  return claimed.length;
}

export async function reconcilePendingActions(
  commands: CoordinatorCommandPort,
  provider?: ActionProviderAdapter,
): Promise<number> {
  const claimed = asRows(
    await commands.execute({
      name: 'coordinator.actions.claim_reconcile',
      input: { limit: 10 },
      fence: 'reconcile',
    }),
  );
  for (const row of claimed) {
    let outcome: 'applied' | 'not_applied' | 'unknown' = 'unknown';
    try {
      outcome = provider ? await provider.lookupStatus(requestFrom(row)) : 'unknown';
    } catch {
      outcome = 'unknown';
    }
    await commands.execute({
      name: 'coordinator.actions.record_reconcile',
      input: {
        actionId: row['actionId'],
        attemptId: row['attemptId'],
        generation: row['generation'],
        outcome,
      },
      fence: 'reconcile',
    });
  }
  return claimed.length;
}
