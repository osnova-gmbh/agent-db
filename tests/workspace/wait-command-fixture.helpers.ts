import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { ApiTransactionalQueuePort } from '../../packages/application/src/index.ts';
import { bindNewQueueDispatches } from '../../packages/database/src/queue-delivery/bind-new.ts';
import type { QueryWaitStack } from './query-wait-stack.helpers.ts';

/** Fixture-only trusted commands exercise the real API/queue transaction. */
export async function waitFixtureCommands(
  stack: QueryWaitStack,
  api: pg.Pool,
  queue: ApiTransactionalQueuePort,
) {
  await stack.ownerQuery(`CREATE FUNCTION core.fixture_policy_review(p_execution uuid,p_operation text,
      p_payload bytea,p_decider uuid,p_expires timestamptz) RETURNS uuid
    LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
      SELECT core.ensure_universal_policy_review(jsonb_populate_record(NULL::core.actions,
        jsonb_build_object('tenant_id',core.current_tenant_id(),'execution_id',p_execution)),
        p_operation,p_payload,p_decider,p_expires) $$;
    REVOKE ALL ON FUNCTION core.fixture_policy_review(uuid,text,bytea,uuid,timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION core.fixture_policy_review(uuid,text,bytea,uuid,timestamptz) TO agentdb_api;
    CREATE FUNCTION core.fixture_resolve_action(p_action uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
      UPDATE core.actions SET lifecycle='succeeded' WHERE tenant_id=core.current_tenant_id() AND action_id=p_action $$;
    REVOKE ALL ON FUNCTION core.fixture_resolve_action(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION core.fixture_resolve_action(uuid) TO agentdb_api`);
  return async function execute<T extends pg.QueryResultRow>(
    sql: string,
    values: unknown[],
  ): Promise<pg.QueryResult<T>> {
    const client = await api.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
        'tenant',
        stack.ids.tenantA,
        stack.ids.ada,
        randomUUID(),
        randomUUID(),
      ]);
      await client.query("SELECT set_config('agentdb.queue_transaction_nonce',$1,true)", [
        randomUUID(),
      ]);
      const result = await client.query<T>(sql, values);
      await bindNewQueueDispatches(client, queue, 'agentdb_queue_api');
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
}
