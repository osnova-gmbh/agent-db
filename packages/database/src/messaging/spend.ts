import { CommandError, queryOne, type SqlClient } from '../sql.js';

/** A refused admission: `budget_exhausted` (429, retryable) or `caller_suspended` (403). */
export class SpendRefusal extends CommandError {
  constructor(
    code: 'budget_exhausted' | 'caller_suspended',
    readonly retryAfterSeconds?: number,
    /** Set when this refusal must record a new suspension after the admission rolled back. */
    readonly suspendBudgetId?: string,
  ) {
    super(
      code,
      code === 'budget_exhausted' ? 'message budget' : 'message caller',
      code === 'budget_exhausted',
    );
  }
}

/** One cost-control event, for log lines and metrics. Never input, results or prompts. */
export interface SpendEvent {
  event: 'reserved' | 'budget_exhausted' | 'caller_suspended' | 'suspension_recorded';
  tenantId: string;
  principalId: string;
  recipientId: string;
  messageId: string;
  contextId?: string;
  runId?: string;
  amount?: string;
  currency?: string | null;
}
export type SpendObserver = (event: SpendEvent) => void;

export function notifySpend(observer: SpendObserver | undefined, event: SpendEvent): void {
  if (!observer) return;
  try {
    observer(event);
  } catch {
    /* Observability never changes admission. */
  }
}

/**
 * Reserve the run's admission cap against every budget of the calling principal, inside
 * the admission transaction. A refusal throws, so the binding and the job roll back.
 */
export async function reserveMessageSpend(
  db: SqlClient,
  runId: string,
): Promise<{ amount: string; currency: string | null }> {
  const row = await queryOne<{ decision: Record<string, unknown> }>(
    db,
    'SELECT core.reserve_message_spend($1::uuid) AS decision',
    [runId],
  );
  const decision = row?.decision ?? {};
  if (decision['outcome'] === 'reserved')
    return {
      amount: typeof decision['reserved'] === 'string' ? decision['reserved'] : '0',
      currency: typeof decision['currency'] === 'string' ? decision['currency'] : null,
    };
  if (decision['outcome'] === 'budget_exhausted') {
    const seconds = Number(decision['retryAfterSeconds']);
    throw new SpendRefusal(
      'budget_exhausted',
      Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 1,
    );
  }
  if (decision['outcome'] === 'caller_suspended')
    throw new SpendRefusal(
      'caller_suspended',
      undefined,
      decision['suspend'] === true && typeof decision['budgetId'] === 'string'
        ? decision['budgetId']
        : undefined,
    );
  throw new CommandError('internal_error', 'message spend decision');
}

/** Records a spike suspension in its own transaction, so it survives the refused admission. */
export async function recordMessageSpendSuspension(db: SqlClient, budgetId: string): Promise<void> {
  await queryOne(db, 'SELECT core.record_message_spend_suspension($1::uuid)', [budgetId]);
}
