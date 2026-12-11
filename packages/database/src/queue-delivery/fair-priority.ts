import { CommandError, type SqlClient } from '../sql.js';

/** The SQL functions of migration 000321 that choose a job's pg-boss priority. */
export type FairPriorityFunction =
  | 'core.queue_transaction_fair_priority($1::uuid)'
  | 'core.queue_admission_fair_priority($1::uuid)'
  | 'core.queue_action_fair_priority($1::uuid,$2::uuid,$3,$4::bigint)';

/** Lowest priority AgentDB assigns: the tenant counts stop at this many unsettled jobs. */
export const FAIR_PRIORITY_FLOOR = -10000;

/**
 * Tenant-fair start order on a shared pg-boss queue. pg-boss starts ready jobs by priority
 * (higher first), then oldest first. A tenant's job gets priority -c, where c counts the
 * tenant's other unsettled jobs on the same queue, so each tenant's k-th job waits behind
 * at most k+1 jobs of every other tenant instead of behind their whole backlog.
 */
export async function fairQueuePriority(
  client: SqlClient,
  fn: FairPriorityFunction,
  values: unknown[],
): Promise<number> {
  // An API of this release can meet a schema from before migration 321, whose migrations
  // have not run yet: jobs then keep pg-boss's default order, which is priority 0.
  await client.query('SAVEPOINT fair_priority');
  let row: { priority: unknown } | undefined;
  try {
    row = (await client.query<{ priority: unknown }>(`SELECT ${fn} AS priority`, values)).rows[0];
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT fair_priority');
    if (undefinedFunction(error)) return 0;
    throw error;
  } finally {
    await client.query('RELEASE SAVEPOINT fair_priority').catch(() => undefined);
  }
  const priority = row?.priority;
  if (
    typeof priority !== 'number' ||
    !Number.isSafeInteger(priority) ||
    priority > 0 ||
    priority < FAIR_PRIORITY_FLOOR
  ) {
    throw new CommandError('validation_failed', 'queue priority');
  }
  return priority;
}

const UNDEFINED_FUNCTION = '42883';

function undefinedFunction(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    ((error as { code?: unknown }).code === UNDEFINED_FUNCTION ||
      (error as { cause?: { code?: unknown } }).cause?.code === UNDEFINED_FUNCTION)
  );
}
