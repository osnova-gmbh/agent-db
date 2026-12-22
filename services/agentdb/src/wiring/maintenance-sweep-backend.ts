import type { Pool } from 'pg';
import type { MaintenanceSweepBackend, MaintenanceSweepStep } from '@agentdb/coordinator';
import { MAINTENANCE_SWEEP_STEPS } from '@agentdb/coordinator';

const STEPS: ReadonlySet<string> = new Set(MAINTENANCE_SWEEP_STEPS);

/**
 * PostgreSQL backend of the coordinator's maintenance sweep: each step is one
 * platform-scoped transaction calling `core.<step>(batch_size) RETURNS integer`.
 */
export function createPgMaintenanceSweepBackend(
  pool: Pick<Pool, 'connect'>,
): MaintenanceSweepBackend {
  return {
    async runStep(step: MaintenanceSweepStep, batchSize: number) {
      // The function name is interpolated, so it must be one of the fixed steps.
      if (!STEPS.has(step)) throw new Error(`unknown maintenance sweep step ${String(step)}`);
      const client = await pool.connect();
      let discard = false;
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('agentdb.scope', 'platform', true), set_config('agentdb.tenant_id', '', true)",
        );
        const result = await client.query<{ handled: number | string | null }>(
          `SELECT core.${step}($1::integer) AS handled`,
          [batchSize],
        );
        await client.query('COMMIT');
        return Number(result.rows[0]?.handled ?? 0);
      } catch (error) {
        discard = await client.query('ROLLBACK').then(
          () => false,
          () => true,
        );
        throw error;
      } finally {
        client.release(discard);
      }
    },
  };
}
