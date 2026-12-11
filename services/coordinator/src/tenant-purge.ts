import type {
  CoordinatorArtifactRetentionPort,
  CoordinatorCommandPort,
  TelemetryPort,
} from '@agentdb/application';

/**
 * Tenant purge runner. A purge requested through `POST /v1/admin/tenants/{id}/purge`
 * leaves the tenant in lifecycle `deleting`; this runner drives it forward through the
 * phases `queue → rows → objects → finishing → done`. Every SQL call is one coordinator
 * command on the pool (its own committed transaction), and every phase is idempotent,
 * so a crash at any point resumes from the recorded phase on the next run.
 */
export type TenantPurgePhase = 'queue' | 'rows' | 'objects' | 'finishing' | 'done';

export interface TenantPurgeStep {
  readonly tenantId: string;
  /** Phase the tenant was in when the committed step ran. */
  readonly phase: TenantPurgePhase;
  readonly step: 'jobs' | 'rows' | 'objects' | 'advance' | 'finish';
}

export interface TenantPurgeRunOptions {
  /** Tenants to take per run (1-100, default 10). */
  readonly limit?: number;
  /** Test hook called after each committed step; a throw simulates a crash. */
  readonly onStep?: (step: TenantPurgeStep) => void | Promise<void>;
}

/** Structural ML-DSA-65 receipt signer (createReceiptSigner from @agentdb/database). */
export interface TenantPurgeReceiptSigner {
  readonly kid: string;
  sign(fields: Record<string, unknown>): Record<string, unknown>;
  signAsync?(fields: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface TenantPurgeJobDeleter {
  deleteJobs(queue: string, jobIds: readonly string[]): Promise<number>;
}

export interface TenantPurgeDependencies {
  readonly commands: CoordinatorCommandPort;
  readonly artifacts: Pick<CoordinatorArtifactRetentionPort, 'deleteTenantPrefix'>;
  readonly telemetry: TelemetryPort;
  readonly jobs?: TenantPurgeJobDeleter | undefined;
  readonly signer?: TenantPurgeReceiptSigner | undefined;
  readonly instanceId: string;
  /** Wall-clock budget per run; stays under the claim lease (default 10 minutes). */
  readonly maxRunMs?: number;
}

export const TENANT_PURGE_TELEMETRY = {
  phaseCompleted: 'tenant_purge.phase_completed',
  receiptSignerMissing: 'tenant_purge.receipt_signer_missing',
  failed: 'tenant_purge.failed',
} as const;

const FENCE = 'tenant-purge';
const JOB_BATCH = 100;
const ROW_BATCH = 500;
const LEASE_SECONDS = 900;
const DEFAULT_MAX_RUN_MS = 600_000;
const PHASES: readonly TenantPurgePhase[] = ['queue', 'rows', 'objects', 'finishing', 'done'];

interface Claim {
  readonly claimId: string;
  readonly generation: number;
  readonly token: unknown;
}

function asPhase(value: unknown): TenantPurgePhase {
  if (typeof value === 'string' && (PHASES as readonly string[]).includes(value))
    return value as TenantPurgePhase;
  throw new Error('tenant_purge_phase_invalid');
}

function readPhase(status: unknown): TenantPurgePhase {
  const record = (status ?? {}) as Record<string, unknown>;
  const purge = record['purge'];
  if (purge !== null && typeof purge === 'object' && 'phase' in purge)
    return asPhase((purge as Record<string, unknown>)['phase']);
  return asPhase(record['phase']);
}

function isConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  const code =
    error !== null && typeof error === 'object' && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  return message.includes('conflict') || code.includes('conflict');
}

function sumCounts(deleted: unknown): number {
  if (deleted === null || typeof deleted !== 'object') return 0;
  let total = 0;
  for (const value of Object.values(deleted as Record<string, unknown>)) {
    const count = Number(value);
    if (Number.isSafeInteger(count) && count > 0) total += count;
  }
  return total;
}

class RunBudgetExhausted extends Error {}

/**
 * Purge up to `limit` tenants in lifecycle `deleting`. Returns how many reached `done`.
 * Respects recovery freeze. Two coordinators never run one tenant at once: each tenant
 * is held by a core maintenance claim. A tenant that fails is released and retried on a
 * later run; the first failure is rethrown after the other tenants had their turn.
 */
export async function purgeDeletingTenants(
  deps: TenantPurgeDependencies,
  options: TenantPurgeRunOptions = {},
): Promise<number> {
  const limit = options.limit ?? 10;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new Error('tenant purge limit must be 1-100');
  const { commands } = deps;
  const run = (name: string, input: Record<string, unknown>) =>
    commands.execute({ name, input, fence: FENCE });
  if ((await run('coordinator.recovery.mode', {})) === 'freeze') return 0;
  const deadline = Date.now() + (deps.maxRunMs ?? DEFAULT_MAX_RUN_MS);
  const tenants = (await run('coordinator.tenants.purge_pending', { limit })) as string[];
  let finished = 0;
  let firstError: unknown;
  for (const tenantId of tenants) {
    if (Date.now() >= deadline) break;
    let claim: Claim;
    try {
      claim = (await run('coordinator.maintenance.claim', {
        jobKind: 'tenant.purge',
        resourceType: 'tenant',
        resourceId: tenantId,
        claimedBy: deps.instanceId,
        leaseSeconds: LEASE_SECONDS,
      })) as Claim;
    } catch (error) {
      if (isConflict(error)) continue; // another coordinator holds this tenant
      firstError ??= error;
      continue;
    }
    let phase: TenantPurgePhase = 'queue';
    try {
      phase = readPhase(await run('coordinator.tenants.purge_status', { tenantId }));
      phase = await purgeTenant(deps, tenantId, phase, deadline, options.onStep, (next) => {
        phase = next;
      });
      if (phase === 'done') finished += 1;
      await run('coordinator.maintenance.finish', { ...claim }).catch(() => undefined);
    } catch (error) {
      if (error instanceof RunBudgetExhausted) {
        // Out of time for this run, not a failure: release and resume next tick.
        await run('coordinator.maintenance.finish', { ...claim }).catch(() => undefined);
        break;
      }
      await run('coordinator.maintenance.fail', {
        ...claim,
        error: { code: 'tenant_purge_failed' },
      }).catch(() => undefined);
      deps.telemetry.record(TENANT_PURGE_TELEMETRY.failed, { phase });
      firstError ??= error;
    }
  }
  if (firstError !== undefined) throw firstError;
  return finished;
}

async function purgeTenant(
  deps: TenantPurgeDependencies,
  tenantId: string,
  start: TenantPurgePhase,
  deadline: number,
  onStep: TenantPurgeRunOptions['onStep'],
  track: (phase: TenantPurgePhase) => void,
): Promise<TenantPurgePhase> {
  const run = (name: string, input: Record<string, unknown>) =>
    deps.commands.execute({ name, input, fence: FENCE });
  const committed = async (phase: TenantPurgePhase, step: TenantPurgeStep['step']) => {
    await onStep?.({ tenantId, phase, step });
  };
  const advance = async (from: TenantPurgePhase, to: TenantPurgePhase, count: number) => {
    await run('coordinator.tenants.purge_advance', { tenantId, phase: to });
    deps.telemetry.record(TENANT_PURGE_TELEMETRY.phaseCompleted, { phase: from, count });
    track(to);
    await committed(from, 'advance');
    return to;
  };
  const budget = () => {
    if (Date.now() >= deadline) throw new RunBudgetExhausted('tenant_purge_budget');
  };
  let phase = start;
  let counted = 0;
  let stalled = 0;
  while (phase !== 'done') {
    budget();
    switch (phase) {
      case 'queue': {
        const batch = (await run('coordinator.tenants.purge_job_batch', {
          tenantId,
          limit: JOB_BATCH,
        })) as Array<{ queueName: string; jobId: string }>;
        if (batch.length === 0) {
          phase = await advance('queue', 'rows', counted);
          counted = 0;
          break;
        }
        if (!deps.jobs) throw new Error('tenant_purge_queue_port_missing');
        const byQueue = new Map<string, string[]>();
        for (const job of batch) {
          const ids = byQueue.get(job.queueName) ?? [];
          ids.push(job.jobId);
          byQueue.set(job.queueName, ids);
        }
        let deleted = 0;
        for (const [queue, ids] of byQueue) deleted += await deps.jobs.deleteJobs(queue, ids);
        await run('coordinator.tenants.purge_record_jobs', { tenantId, deleted });
        counted += deleted;
        // Jobs the queue cannot remove would be offered forever; stop instead of spinning.
        stalled = deleted === 0 ? stalled + 1 : 0;
        if (stalled >= 2) throw new Error('tenant_purge_queue_stalled');
        await committed('queue', 'jobs');
        break;
      }
      case 'rows': {
        const result = (await run('coordinator.tenants.purge_rows', {
          tenantId,
          limit: ROW_BATCH,
        })) as { deleted?: unknown; remaining?: unknown };
        counted += sumCounts(result.deleted);
        await committed('rows', 'rows');
        if (result.remaining !== true) {
          phase = await advance('rows', 'objects', counted);
          counted = 0;
        }
        break;
      }
      case 'objects': {
        const { deleted } = await deps.artifacts.deleteTenantPrefix(tenantId);
        await run('coordinator.tenants.purge_record_objects', { tenantId, deleted });
        await committed('objects', 'objects');
        phase = await advance('objects', 'finishing', deleted);
        break;
      }
      case 'finishing': {
        if (!deps.signer) {
          // Fail closed: no unsigned deletion receipt. The tenant waits in `finishing`.
          deps.telemetry.record(TENANT_PURGE_TELEMETRY.receiptSignerMissing, {
            phase: 'finishing',
          });
          return phase;
        }
        const fields = (await run('coordinator.tenants.purge_receipt_fields', {
          tenantId,
        })) as Record<string, unknown>;
        const receipt = deps.signer.signAsync
          ? await deps.signer.signAsync(fields)
          : deps.signer.sign(fields);
        await run('coordinator.tenants.purge_finish', { tenantId, receipt });
        deps.telemetry.record(TENANT_PURGE_TELEMETRY.phaseCompleted, {
          phase: 'finishing',
          count: 1,
        });
        track('done');
        await committed('finishing', 'finish');
        phase = 'done';
        break;
      }
    }
  }
  return phase;
}
