-- Production may retire SQL claim/repair loops only after the populated-state
-- cutover has fenced every runnable legacy dispatch and active lease.
CREATE FUNCTION core.queue_cutover_readiness() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_enabled boolean; v_dispatches integer; v_attempts integer;
  v_actions integer; v_action_attempts integer; v_publications integer;
  v_timers integer;
BEGIN
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  SELECT count(*) INTO v_dispatches FROM core.queue_dispatches d
    WHERE d.lifecycle IN ('pending','published') AND d.pgboss_job_id IS NULL;
  SELECT count(*) INTO v_attempts FROM core.work_attempts a
    WHERE a.lifecycle='active' AND a.pgboss_job_id IS NULL;
  SELECT count(*) INTO v_action_attempts FROM core.action_attempts a
    WHERE a.lifecycle='active' AND a.pgboss_job_id IS NULL;
  -- Start at actions, not intents: historical runnable actions predate the
  -- prospective intent trigger and otherwise disappear from this count.
  SELECT count(*) INTO v_actions FROM core.actions a
    WHERE a.lifecycle IN ('prepared','approved','retry_authorized',
      'reconciliation_required','awaiting_approval','unknown')
      AND NOT EXISTS(SELECT 1 FROM core.action_queue_jobs q
        WHERE q.tenant_id=a.tenant_id AND q.action_id=a.action_id
          AND q.transition_version=a.version AND q.pgboss_job_id IS NOT NULL
          AND q.kind=CASE
            WHEN a.lifecycle IN ('reconciliation_required','unknown') THEN 'reconcile'
            WHEN a.lifecycle='awaiting_approval' THEN 'review'
            ELSE 'dispatch' END);
  SELECT count(*) INTO v_publications FROM core.outbox_messages o
    WHERE o.destination='queue.publication' AND o.lifecycle IN ('pending','publishing');
  -- The legacy timer poller is retired at cutover. A scheduled time wait has
  -- no queue owner yet, even when its due time is still in the future.
  SELECT count(*) INTO v_timers FROM core.timers t JOIN core.waits w
    ON w.tenant_id=t.tenant_id AND w.wait_id=t.wait_id
    WHERE t.lifecycle='scheduled' AND w.lifecycle='pending' AND w.kind='time';
  RETURN jsonb_build_object('ready',COALESCE(v_enabled,false)
    AND v_dispatches=0 AND v_attempts=0 AND v_action_attempts=0
    AND v_actions=0 AND v_publications=0 AND v_timers=0,
    'cutoverEnabled',COALESCE(v_enabled,false),
    'unboundRunnableDispatches',v_dispatches,
    'unboundActiveAttempts',v_attempts,
    'unboundActiveActionAttempts',v_action_attempts,
    'unboundRunnableActions',v_actions,
    'pendingLegacyPublications',v_publications,
    'unboundScheduledTimers',v_timers);
END; $$;
ALTER FUNCTION core.queue_cutover_readiness() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_cutover_readiness() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_cutover_readiness() TO agentdb_coordinator;
