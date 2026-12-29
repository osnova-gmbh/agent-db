import { CommandError, queryOne, type SqlClient } from '../sql.js';
import {
  attemptContext,
  attemptCredential,
  type GovernanceAttemptContext,
} from './governance-hooks.js';
import {
  ingestSignal,
  type IngestSignalCommandInput,
  type IngestSignalCommandResult,
  type SignalScopeRefs,
} from './signals.js';

/** Scope references a worker may name; any other key is refused. */
const ATTEMPT_SCOPE_KEYS = new Set(['runId', 'caseId', 'taskId', 'executionId']);

/** An execution exists in the current tenant and belongs to this run and attempt. */
const EXECUTION_OF_ATTEMPT_SQL = `SELECT EXISTS (
    SELECT 1 FROM core.executions e
     WHERE e.tenant_id = core.current_tenant_id()
       AND e.execution_id = $1::uuid
       AND e.run_id = $2::uuid
       AND e.attempt_id = $3::uuid) AS "owned"`;

/** The source identity namespace of a run: an attempt can only write and supersede its own. */
export function attemptSignalSourcePrefix(runId: string): string {
  return `run:${runId.toLowerCase()}:`;
}

function sameId(left: string | null | undefined, right: string | null | undefined): boolean {
  return (left ?? '').toLowerCase() === (right ?? '').toLowerCase();
}

async function executionOfAttempt(
  client: SqlClient,
  context: GovernanceAttemptContext,
  executionId: string,
): Promise<boolean> {
  const row = await queryOne<{ owned: boolean }>(client, EXECUTION_OF_ATTEMPT_SQL, [
    executionId,
    context.runId,
    context.attemptId,
  ]);
  return row?.owned === true;
}

/**
 * `POST /v1/signals` called by a worker inside a claimed attempt (auth class `clientOrAttempt`).
 * The attempt is verified again in this transaction (token digest, worker principal, live lease,
 * claimed at its generation, tenant of the transaction). The signal then belongs to the attempt's
 * run only:
 * - `sourceIdentity` must start with `run:<runId>:`, so dedup and same-source supersession stay
 *   inside the run and never touch another run's signals;
 * - `scopeRefs` may name the run, its case and task, and the attempt's own execution; the run,
 *   case and task are stamped from the attempt, other keys are refused;
 * - an explicit `supersededSignalId` and `relatedObjects` are refused.
 * The stamped scope is the same for every attempt of the run, so a replayed step that sends the
 * same body is deduplicated on `(tenant, sourceIdentity, outputHash)`.
 */
export async function ingestAttemptSignal(
  client: SqlClient,
  input: Record<string, unknown>,
): Promise<IngestSignalCommandResult> {
  const { attempt, ...rest } = input as unknown as IngestSignalCommandInput & {
    attempt?: unknown;
  };
  const context = await attemptContext(client, attemptCredential(attempt));
  if (!rest.sourceIdentity.startsWith(attemptSignalSourcePrefix(context.runId))) {
    throw new CommandError('permission_denied', 'sourceIdentity is not of the attempt run');
  }
  if (rest.supersededSignalId) {
    throw new CommandError('permission_denied', 'supersededSignalId through attempt auth');
  }
  if ((rest.relatedObjects ?? []).length > 0) {
    throw new CommandError('permission_denied', 'relatedObjects through attempt auth');
  }
  const named: SignalScopeRefs = rest.scopeRefs ?? {};
  for (const key of Object.keys(named)) {
    if (!ATTEMPT_SCOPE_KEYS.has(key)) {
      throw new CommandError('permission_denied', `scopeRefs.${key} through attempt auth`);
    }
  }
  if (named.runId && !sameId(named.runId, context.runId)) {
    throw new CommandError('permission_denied', 'scopeRefs.runId is not the attempt run');
  }
  if (named.caseId && !sameId(named.caseId, context.caseId)) {
    throw new CommandError('permission_denied', 'scopeRefs.caseId is not of the attempt run');
  }
  if (named.taskId && !sameId(named.taskId, context.taskId)) {
    throw new CommandError('permission_denied', 'scopeRefs.taskId is not of the attempt run');
  }
  if (named.executionId && !(await executionOfAttempt(client, context, named.executionId))) {
    throw new CommandError(
      'permission_denied',
      'scopeRefs.executionId is not the attempt execution',
    );
  }
  const scopeRefs: SignalScopeRefs = {
    runId: context.runId,
    ...(context.caseId ? { caseId: context.caseId } : {}),
    ...(context.taskId ? { taskId: context.taskId } : {}),
    ...(named.executionId ? { executionId: named.executionId } : {}),
  };
  return ingestSignal(client, { ...rest, scopeRefs, relatedObjects: [] });
}
