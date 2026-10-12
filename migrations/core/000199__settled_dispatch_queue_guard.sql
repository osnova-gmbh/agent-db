-- A duplicate receipt may refer to an imported terminal processing item whose
-- dispatch has no queue job. Guard the direct queue role as well as the API
-- admission path so that this dispatch cannot be published again.
CREATE OR REPLACE FUNCTION core.queue_admission_target(p_dispatch uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_lifecycle text;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  SELECT d.lifecycle INTO v_lifecycle FROM core.queue_dispatches d
    WHERE d.tenant_id=core.current_tenant_id() AND d.dispatch_id=p_dispatch FOR UPDATE;
  IF v_lifecycle='settled' THEN
    PERFORM core.fail_closed('invalid_transition','settled dispatch');
  END IF;
  RETURN core.queue_admission_target_before_freeze_guard(p_dispatch);
END; $$;
ALTER FUNCTION core.queue_admission_target(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_admission_target(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_admission_target(uuid) TO agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.queue_bind_job(p_dispatch uuid,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_lifecycle text;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  SELECT d.lifecycle INTO v_lifecycle FROM core.queue_dispatches d
    WHERE d.tenant_id=core.current_tenant_id() AND d.dispatch_id=p_dispatch FOR UPDATE;
  IF v_lifecycle='settled' THEN
    PERFORM core.fail_closed('invalid_transition','settled dispatch');
  END IF;
  PERFORM core.queue_bind_job_before_freeze_guard(p_dispatch,p_job);
END; $$;
ALTER FUNCTION core.queue_bind_job(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_job(uuid,uuid) TO agentdb_queue_api;
