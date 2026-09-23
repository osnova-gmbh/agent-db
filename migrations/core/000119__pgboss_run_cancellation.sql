-- A tenant run cancellation and queue cancellation share one connection.
CREATE FUNCTION core.queue_run_cancel_jobs(p_run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_dispatch core.queue_dispatches%ROWTYPE;
  v_job record; v_jobs jsonb:='[]'::jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant:=core.require_run_permission(p_run,'run.cancel');
  FOR v_dispatch IN SELECT d.* FROM core.queue_dispatches d
    JOIN core.work_items w ON w.tenant_id=d.tenant_id AND w.work_item_id=d.work_item_id
    WHERE d.tenant_id=v_tenant AND w.run_id=p_run AND d.pgboss_job_id IS NOT NULL
      AND d.lifecycle IN ('pending','published') FOR UPDATE OF d
  LOOP
    SELECT * INTO v_job FROM pgboss.job WHERE name=v_dispatch.queue_name
      AND id=v_dispatch.pgboss_job_id FOR UPDATE;
    IF v_job.id IS NULL OR v_job.state NOT IN ('created','active','retry') THEN
      PERFORM core.fail_closed('invalid_transition','queue cancellation target'); END IF;
    v_jobs:=v_jobs || jsonb_build_array(jsonb_build_object(
      'queueName',v_dispatch.queue_name,'jobId',v_dispatch.pgboss_job_id));
  END LOOP;
  RETURN v_jobs;
END; $$;
ALTER FUNCTION core.queue_run_cancel_jobs(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_run_cancel_jobs(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_run_cancel_jobs(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_finalize_run_cancel(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_dispatch core.queue_dispatches%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant:=core.require_run_permission(p_run,'run.cancel');
  FOR v_dispatch IN SELECT d.* FROM core.queue_dispatches d
    JOIN core.work_items w ON w.tenant_id=d.tenant_id AND w.work_item_id=d.work_item_id
    WHERE d.tenant_id=v_tenant AND w.run_id=p_run AND d.pgboss_job_id IS NOT NULL
      AND d.lifecycle IN ('pending','published') FOR UPDATE OF d
  LOOP
    IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE name=v_dispatch.queue_name
      AND id=v_dispatch.pgboss_job_id AND state='cancelled') THEN
      PERFORM core.fail_closed('stale_attempt','queue not cancelled'); END IF;
    UPDATE core.work_attempts SET lifecycle='superseded',version=version+1,updated_at=core.now()
      WHERE tenant_id=v_tenant AND dispatch_id=v_dispatch.dispatch_id AND lifecycle='active';
    UPDATE core.executions e SET lifecycle='interrupted',version=e.version+1,updated_at=core.now()
      FROM core.work_attempts a WHERE a.tenant_id=v_tenant AND a.dispatch_id=v_dispatch.dispatch_id
        AND e.tenant_id=a.tenant_id AND e.attempt_id=a.attempt_id AND e.lifecycle='running';
    UPDATE core.work_items SET lifecycle='settled',settlement_kind='cancelled',
      current_attempt_id=NULL,version=version+1,updated_at=core.now()
      WHERE tenant_id=v_tenant AND work_item_id=v_dispatch.work_item_id
        AND lifecycle IN ('queued','claimed','parked');
    UPDATE core.queue_dispatches SET lifecycle='settled'
      WHERE tenant_id=v_tenant AND dispatch_id=v_dispatch.dispatch_id;
  END LOOP;
END; $$;
ALTER FUNCTION core.queue_finalize_run_cancel(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finalize_run_cancel(uuid) TO agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) TO agentdb_queue_api;
