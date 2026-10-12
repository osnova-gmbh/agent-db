-- A worker process is pinned to one immutable deployment pool, even when its
-- authenticated principal has active membership in more than one pool.
-- Keep the old routine private so no queue API call can enumerate/fetch all
-- queues for that principal.
REVOKE EXECUTE ON FUNCTION core.worker_queue_names() FROM agentdb_queue_api;

CREATE FUNCTION core.worker_queue_names(p_pool uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('worker');
  IF p_pool IS NULL OR NOT EXISTS (
    SELECT 1
      FROM core.pool_workers w
      JOIN core.deployment_pools p ON p.pool_id = w.pool_id
     WHERE w.pool_id = p_pool
       AND w.principal_id = core.current_principal_id()
       AND w.status = 'active'
       AND p.status = 'active'
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'worker pool');
  END IF;
  RETURN ARRAY[core.queue_name_for_pool(p_pool)];
END;
$$;
ALTER FUNCTION core.worker_queue_names(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_queue_names(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.worker_queue_names(uuid) TO agentdb_queue_api;

-- Keep the schema compatibility surface pinned until API and worker clients
-- with the required poolId claim request are released together.
-- The generated API contract changed for pool-scoped claims. Record its exact
-- digest so the release gate accepts the database and API as one cohort.
UPDATE core.component_versions
  SET version='a060fd719295f1d3cd99e5dcb57244dd0b4ffdb0b2b403374969ef58f1adc201',
      recorded_at=clock_timestamp()
  WHERE component='openapi';
