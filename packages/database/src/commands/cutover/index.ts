import type { Pool } from 'pg';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import { migrateOneAction } from './actions.js';
import { cleanupOne } from './cleanup.js';
import {
  cutoverTransaction,
  requireCutoverOperator,
  requireNoActiveLegacyAttempts,
} from './context.js';
import { migrateOneDispatch } from './dispatch.js';
import { migrateOneTimer } from './timers.js';
import { CommandError, queryOne } from '../../sql.js';
import { hasUnknownQueryOutcome, rollbackForReuse } from '../../connection-recovery.js';

export interface CutoverInventory {
  readonly cutoverEnabled: boolean;
  readonly unboundRunnableDispatches: number;
  readonly unboundRunnableActions: number;
  readonly unboundScheduledTimers: number;
  readonly activeLegacyWorkers: number;
  readonly activeLegacyActions: number;
  readonly pendingLegacyPublications: number;
  readonly liveOldJobs: number;
  readonly publishedWithoutEvidence: number;
  readonly uploadedDiscoveryCheckpoints: number;
  readonly processing: Record<string, number>;
  readonly actions: Record<string, number>;
}

async function inventory(pool: Pool): Promise<CutoverInventory> {
  const client = await pool.connect();
  let discard = false;
  try {
    await requireCutoverOperator(client);
    const readiness = await queryOne<{ value: Record<string, unknown> }>(
      client,
      'SELECT core.queue_cutover_readiness() AS value',
    );
    const extras = await queryOne<{
      liveOldJobs: number;
      publishedWithoutEvidence: number;
      uploadedDiscoveryCheckpoints: number;
    }>(
      client,
      `SELECT
        (SELECT count(*)::integer FROM pgboss.job
          WHERE name='agentdb.work' AND state IN ('created','retry','active')) AS "liveOldJobs",
        (SELECT count(*)::integer FROM core.outbox_messages o
          WHERE lifecycle='published' AND NOT EXISTS(
            SELECT 1 FROM core.outbox_delivery_evidence e
              WHERE e.outbox_id=o.outbox_id)) AS "publishedWithoutEvidence",
        (SELECT count(*)::integer FROM core.discovery_checkpoints
          WHERE state->'source_artifact' IS NOT NULL
            AND state->'source_artifact'<>'null'::jsonb) AS "uploadedDiscoveryCheckpoints"`,
    );
    const processing = await client.query<{ state: string; count: number }>(
      'SELECT state,count(*)::integer AS count FROM core.processing_items GROUP BY state',
    );
    const actions = await client.query<{ lifecycle: string; count: number }>(
      'SELECT lifecycle,count(*)::integer AS count FROM core.actions GROUP BY lifecycle',
    );
    const value = readiness?.value ?? {};
    const number = (name: string) => Number(value[name] ?? 0);
    return {
      cutoverEnabled: value['cutoverEnabled'] === true,
      unboundRunnableDispatches: number('unboundRunnableDispatches'),
      unboundRunnableActions: number('unboundRunnableActions'),
      unboundScheduledTimers: number('unboundScheduledTimers'),
      activeLegacyWorkers: number('unboundActiveAttempts'),
      activeLegacyActions: number('unboundActiveActionAttempts'),
      pendingLegacyPublications: number('pendingLegacyPublications'),
      liveOldJobs: extras?.liveOldJobs ?? 0,
      publishedWithoutEvidence: extras?.publishedWithoutEvidence ?? 0,
      uploadedDiscoveryCheckpoints: extras?.uploadedDiscoveryCheckpoints ?? 0,
      processing: Object.fromEntries(processing.rows.map((row) => [row.state, row.count])),
      actions: Object.fromEntries(actions.rows.map((row) => [row.lifecycle, row.count])),
    };
  } catch (error) {
    discard = hasUnknownQueryOutcome(error);
    throw error;
  } finally {
    client.release(discard);
  }
}

async function step(pool: Pool, queue: ApiTransactionalQueuePort): Promise<string | undefined> {
  return cutoverTransaction(pool, queue, async (ctx) => {
    await requireNoActiveLegacyAttempts(ctx.client);
    return (
      (await migrateOneDispatch(ctx)) ??
      (await migrateOneAction(ctx)) ??
      (await migrateOneTimer(ctx)) ??
      (await cleanupOne(ctx))
    );
  });
}

async function enable(pool: Pool): Promise<CutoverInventory> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await requireCutoverOperator(client);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('agentdb.queue.cutover',0))");
    await client.query(
      `LOCK TABLE core.queue_dispatches,core.work_attempts,core.actions,
         core.action_attempts,core.timers,core.outbox_messages,
         core.discovery_checkpoints IN SHARE ROW EXCLUSIVE MODE`,
    );
    const state = await queryOne<{ enabled: boolean }>(
      client,
      'SELECT enabled FROM core.queue_cutover_state WHERE singleton FOR UPDATE',
    );
    if (state?.enabled) throw new CommandError('invalid_transition', 'cutover already enabled');
    const readiness = await queryOne<{ value: Record<string, unknown> }>(
      client,
      'SELECT core.queue_cutover_readiness() AS value',
    );
    const counts = readiness?.value ?? {};
    for (const key of [
      'unboundRunnableDispatches',
      'unboundActiveAttempts',
      'unboundActiveActionAttempts',
      'unboundRunnableActions',
      'pendingLegacyPublications',
      'unboundScheduledTimers',
    ]) {
      if (Number(counts[key] ?? -1) !== 0) {
        throw new CommandError('invalid_transition', `cutover blocked by ${key}`);
      }
    }
    const residual = await queryOne<{ jobs: number; evidence: number; checkpoints: number }>(
      client,
      `SELECT
        (SELECT count(*)::integer FROM pgboss.job
          WHERE name='agentdb.work' AND state IN ('created','retry','active')) AS jobs,
        (SELECT count(*)::integer FROM core.outbox_messages o
          WHERE o.lifecycle='published' AND NOT EXISTS(
            SELECT 1 FROM core.outbox_delivery_evidence e
              WHERE e.outbox_id=o.outbox_id)) AS evidence,
        (SELECT count(*)::integer FROM core.discovery_checkpoints
          WHERE state->'source_artifact' IS NOT NULL
            AND state->'source_artifact'<>'null'::jsonb) AS checkpoints`,
    );
    if (!residual || residual.jobs || residual.evidence || residual.checkpoints) {
      throw new CommandError('invalid_transition', 'cutover residual work');
    }
    await client.query('UPDATE core.queue_cutover_state SET enabled=true WHERE singleton');
    const after = await queryOne<{ value: { ready: boolean } }>(
      client,
      'SELECT core.queue_cutover_readiness() AS value',
    );
    if (after?.value.ready !== true) {
      throw new CommandError('invalid_transition', 'cutover readiness changed');
    }
    await client.query('COMMIT');
  } catch (error) {
    discard = !(await rollbackForReuse(client, error));
    throw error;
  } finally {
    client.release(discard);
  }
  return inventory(pool);
}

/** Operator-only: run after old producers and claimers have stopped. */
export function createQueueCutover(pool: Pool, queue: ApiTransactionalQueuePort) {
  return {
    inventory: () => inventory(pool),
    step: () => step(pool, queue),
    enable: () => enable(pool),
  };
}
