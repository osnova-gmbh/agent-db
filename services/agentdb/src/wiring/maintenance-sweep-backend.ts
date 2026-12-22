import type { Pool } from 'pg';
import type { MaintenanceSweepBackend, MaintenanceSweepStep } from '@agentdb/coordinator';

/** One fixed statement per step: no SQL text is built from input. */
const STEP_SQL: Readonly<Record<MaintenanceSweepStep, string>> = {
  // S4's merged forms: timers and leases return a jsonb array of what they handled;
  // queue retention takes (window, limit) and keeps its default 7-day window.
  sweep_due_timer_waits:
    'SELECT jsonb_array_length(core.sweep_due_timer_waits($1::integer)) AS handled',
  sweep_expired_leases:
    'SELECT jsonb_array_length(core.sweep_expired_leases($1::integer)) AS handled',
  sweep_queue_retention: 'SELECT core.sweep_queue_retention(p_limit => $1::integer) AS handled',
  // S8's merged form returns TABLE(archived, deleted): both count as rows handled.
  sweep_outbox_retention:
    'SELECT (r.archived + r.deleted) AS handled FROM core.sweep_outbox_retention($1::integer) AS r',
};

/**
 * PostgreSQL backend of the coordinator's maintenance sweep: each step is one
 * platform-scoped transaction calling `core.<step>(batch_size) RETURNS integer`.
 */
export function createPgMaintenanceSweepBackend(
  pool: Pick<Pool, 'connect'>,
): MaintenanceSweepBackend {
  return {
    async runStep(step: MaintenanceSweepStep, batchSize: number) {
      const sql = Object.hasOwn(STEP_SQL, step) ? STEP_SQL[step] : undefined;
      if (!sql) throw new Error(`unknown maintenance sweep step ${String(step)}`);
      const client = await pool.connect();
      let discard = false;
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('agentdb.scope', 'platform', true), set_config('agentdb.tenant_id', '', true)",
        );
        const result = await client.query<{ handled: number | string | null }>(sql, [batchSize]);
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
