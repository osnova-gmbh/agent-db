import type { Pool } from 'pg';

interface QueueCutoverReadiness {
  ready?: boolean;
  cutoverEnabled?: boolean;
  unboundRunnableDispatches?: number;
  unboundActiveAttempts?: number;
  unboundRunnableActions?: number;
  pendingLegacyPublications?: number;
}

/** Production never starts the pg-boss-only coordinator over legacy runnable work. */
export async function requireQueueCutoverReadiness(
  pool: Pick<Pool, 'query'>,
  mode: 'production' | 'test',
): Promise<void> {
  if (mode === 'test') return;
  const result = await pool.query<{ readiness: QueueCutoverReadiness }>(
    'SELECT core.queue_cutover_readiness() AS readiness',
  );
  const readiness = result.rows[0]?.readiness;
  if (readiness?.ready !== true || readiness.cutoverEnabled !== true) {
    throw new Error('pg-boss coordinator cutover is not ready');
  }
}
