-- A redrive cannot continue work that a human decision stopped.
--
-- core.wake_human_decision (20261223000500) marks the parked work item 'dead' when the
-- decision is rejected, expires or is cancelled, and keeps its resume checkpoint in the
-- payload. core.cmd_redrive_dead_work (20261223000300) copies that payload into a queued
-- successor and needs only run.cancel, which the run admitter holds. The requester could
-- therefore resume past a decision that the designated decider refused. The other generic
-- continuation paths (finish_wait, resolve_attention, resume_task, finalize_run_cancel) are
-- already wrapped in 20261223000500; redrive is wrapped the same way here.

ALTER FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea)
  RENAME TO cmd_redrive_dead_work_before_human_decision;
REVOKE ALL ON FUNCTION core.cmd_redrive_dead_work_before_human_decision(uuid, text, bytea)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

CREATE FUNCTION core.cmd_redrive_dead_work(p_work uuid, k text, h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
      AND work_item_id = p_work AND state <> 'continued') THEN
    PERFORM core.fail_closed('permission_denied', 'decision-bound redrive');
  END IF;
  RETURN core.cmd_redrive_dead_work_before_human_decision(p_work, k, h);
END $$;
ALTER FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea) TO agentdb_api;
