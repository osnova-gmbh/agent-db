-- Historical generic work carries its consumed attempts into the new delivery.
-- Processing already has an effective attempts counter, including policy refunds.
ALTER TABLE core.queue_dispatches
  ADD COLUMN cutover_attempts_consumed integer,
  ADD COLUMN cutover_max_attempts integer,
  ADD CONSTRAINT queue_dispatch_cutover_budget_check CHECK (
    (cutover_attempts_consumed IS NULL AND cutover_max_attempts IS NULL)
    OR (cutover_attempts_consumed >= 0 AND cutover_max_attempts BETWEEN 1 AND 100
        AND cutover_attempts_consumed < cutover_max_attempts)
  );

ALTER FUNCTION core.queue_transaction_targets() RENAME TO queue_transaction_targets_base;
REVOKE ALL ON FUNCTION core.queue_transaction_targets_base()
  FROM agentdb_queue_api,agentdb_queue_coordinator;

CREATE FUNCTION core.queue_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_targets jsonb; v_target jsonb; v_dispatch core.queue_dispatches%ROWTYPE;
  v_result jsonb:='[]'::jsonb;
BEGIN
  v_targets:=core.queue_transaction_targets_base();
  FOR v_target IN SELECT value FROM jsonb_array_elements(v_targets) LOOP
    SELECT * INTO v_dispatch FROM core.queue_dispatches
      WHERE dispatch_id=(v_target->>'dispatchId')::uuid FOR UPDATE;
    IF v_dispatch.cutover_attempts_consumed IS NOT NULL THEN
      IF v_dispatch.cutover_max_attempts IS NULL
        OR v_dispatch.cutover_attempts_consumed>=v_dispatch.cutover_max_attempts THEN
        PERFORM core.fail_closed('invalid_transition','cutover attempt budget');
      END IF;
      UPDATE core.queue_dispatches
        SET pgboss_attempt_base=v_dispatch.cutover_attempts_consumed
        WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=v_dispatch.dispatch_id;
      v_target:=jsonb_set(v_target,'{retryLimit}',
        to_jsonb(v_dispatch.cutover_max_attempts-v_dispatch.cutover_attempts_consumed-1));
    END IF;
    v_result:=v_result||jsonb_build_array(v_target);
  END LOOP;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_transaction_targets()
  TO agentdb_queue_api,agentdb_queue_coordinator;

-- Startup must also reject historical action publications and dispatching
-- effects whose old provider attempt ended without a queue-owned read-back.
CREATE OR REPLACE FUNCTION core.queue_cutover_readiness() RETURNS jsonb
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
  SELECT count(*) INTO v_actions FROM core.actions a
    WHERE a.lifecycle IN ('prepared','approved','retry_authorized',
      'reconciliation_required','awaiting_approval','unknown','dispatching')
      AND NOT EXISTS(SELECT 1 FROM core.action_queue_jobs q
        WHERE q.tenant_id=a.tenant_id AND q.action_id=a.action_id
          AND q.transition_version=a.version AND q.pgboss_job_id IS NOT NULL
          AND q.kind=CASE
            WHEN a.lifecycle IN ('reconciliation_required','unknown','dispatching')
              THEN 'reconcile'
            WHEN a.lifecycle='awaiting_approval' THEN 'review'
            ELSE 'dispatch' END);
  SELECT count(*) INTO v_publications FROM core.outbox_messages o
    WHERE o.destination IN ('queue.publication','action.dispatch',
      'action.reconcile','action.review') AND o.lifecycle IN ('pending','publishing');
  SELECT count(*) INTO v_timers FROM core.timers t JOIN core.waits w
    ON w.tenant_id=t.tenant_id AND w.wait_id=t.wait_id
    WHERE t.lifecycle='scheduled' AND w.lifecycle='pending' AND w.kind='time'
      AND t.pgboss_job_id IS NULL;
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

UPDATE core.component_versions
  SET version='000140__cutover_attempt_budget',recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='d7a351c76e87e9bd39a8393dbd59f0246529ec8a0c98e5585e43b69f39508247',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
