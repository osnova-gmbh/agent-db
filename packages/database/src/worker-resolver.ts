import type { Pool } from 'pg';

interface Worker {
  workerPrincipalId: string;
  tenantId: string;
  workerId: string;
  poolId: string;
}

/** One lookup per request so a committed successor immediately invalidates its predecessor. */
export function createWorkerResolver(pool: Pool) {
  return async (digest: string) => {
    const result = await pool.query<{ worker: Worker | null }>(
      'SELECT core.resolve_worker_credential($1::bytea) AS worker',
      [Buffer.from(digest, 'hex')],
    );
    return result.rows[0]?.worker ?? null;
  };
}
