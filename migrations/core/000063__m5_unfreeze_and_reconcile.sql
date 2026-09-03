-- Unfreeze predicates, outbox delivery evidence, and immutable replacement dispatch.

CREATE OR REPLACE FUNCTION core.cmd_finish_queue_outbox(p_outbox_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_job text;
BEGIN
  UPDATE core.outbox_messages
     SET lifecycle = 'published',
         updated_at = clock_timestamp()
   WHERE outbox_id = p_outbox_id
     AND destination = 'queue.publication';
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'outbox');
  END IF;
  SELECT payload ->> 'jobId' INTO v_job
    FROM core.outbox_messages WHERE outbox_id = p_outbox_id;
  INSERT INTO core.outbox_delivery_evidence (outbox_id, job_id)
  VALUES (p_outbox_id, COALESCE(v_job, p_outbox_id::text))
  ON CONFLICT (outbox_id) DO NOTHING;
  UPDATE core.queue_dispatches d
     SET lifecycle = 'published'
    FROM core.outbox_messages o
   WHERE o.outbox_id = p_outbox_id
     AND d.dispatch_id = (o.payload ->> 'dispatchId')::uuid
     AND d.lifecycle = 'pending';
  RETURN jsonb_build_object('outboxId', p_outbox_id, 'lifecycle', 'published');
END;
$$;

CREATE FUNCTION core.cmd_observe_dispatch_jobs(p_dispatch_id uuid, p_live_jobs integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO core.dispatch_job_observations (dispatch_id, live_job_count)
  VALUES (p_dispatch_id, GREATEST(p_live_jobs, 0))
  ON CONFLICT (dispatch_id) DO UPDATE
    SET live_job_count = EXCLUDED.live_job_count,
        observed_at = clock_timestamp();
  RETURN jsonb_build_object('dispatchId', p_dispatch_id, 'liveJobCount', p_live_jobs);
END;
$$;
ALTER FUNCTION core.cmd_observe_dispatch_jobs(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_observe_dispatch_jobs(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_observe_dispatch_jobs(uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_record_action_disposition(
  p_action_id uuid,
  p_disposition text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
BEGIN
  SELECT tenant_id INTO v_tenant FROM core.actions WHERE action_id = p_action_id;
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  INSERT INTO core.action_reconciliation_dispositions (tenant_id, action_id, disposition)
  VALUES (v_tenant, p_action_id, p_disposition)
  ON CONFLICT (tenant_id, action_id) DO UPDATE
    SET disposition = EXCLUDED.disposition,
        recorded_at = clock_timestamp();
  RETURN jsonb_build_object('actionId', p_action_id, 'disposition', p_disposition);
END;
$$;
ALTER FUNCTION core.cmd_record_action_disposition(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_disposition(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_disposition(uuid, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_replace_dispatch(p_old uuid, p_new uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_old core.queue_dispatches%ROWTYPE;
  v_job text;
BEGIN
  SELECT * INTO v_old FROM core.queue_dispatches WHERE dispatch_id = p_old FOR UPDATE;
  IF v_old.dispatch_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  UPDATE core.queue_dispatches
     SET lifecycle = 'obsolete'
   WHERE tenant_id = v_old.tenant_id AND dispatch_id = p_old;
  v_job := core.queue_job_id(p_new);
  INSERT INTO core.queue_dispatches (
    tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle,
    supersedes_dispatch_id
  ) VALUES (
    v_old.tenant_id, p_new, v_old.work_item_id, v_old.queue_name, v_job, v_old.generation + 1,
    'pending', p_old
  );
  PERFORM core.write_outbox_dest(
    v_old.tenant_id, 'queue.publication',
    jsonb_build_object(
      'kind', 'queue.publication', 'dispatchId', p_new, 'jobId', v_job,
      'queueName', v_old.queue_name, 'workItemId', v_old.work_item_id
    )
  );
  RETURN jsonb_build_object(
    'dispatchId', p_new, 'supersedesDispatchId', p_old, 'jobId', v_job
  );
END;
$$;
ALTER FUNCTION core.cmd_replace_dispatch(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_replace_dispatch(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_replace_dispatch(uuid, uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_recovery_unfreeze(
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.recovery.unfreeze', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT core.recovery_predicates_ok() THEN
    PERFORM core.fail_closed('permission_denied', 'recovery predicates unmet');
  END IF;
  UPDATE core.recovery_state
     SET mode = 'active', updated_at = core.now()
   WHERE state_key = 'singleton';
  PERFORM core.append_event(
    NULL, gen_random_uuid(), 'recovery.unfrozen',
    jsonb_build_object('mode', 'active'),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('mode', 'active');
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.recovery.unfreeze', p_idempotency_key, 200, v_result, 'recovery', NULL
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.expire_due_waits(p_case_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_count integer := 0;
  v_wait core.waits%ROWTYPE;
BEGIN
  PERFORM core.require_recovery_active();
  FOR v_wait IN
    SELECT w.* FROM core.waits w
     WHERE w.tenant_id = v_tenant AND w.case_id = p_case_id
       AND w.lifecycle = 'pending' AND w.kind = 'time'
       AND w.due_at IS NOT NULL AND w.due_at <= core.now()
     FOR UPDATE
  LOOP
    UPDATE core.waits
       SET lifecycle = 'expired', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND wait_id = v_wait.wait_id;
    UPDATE core.timers
       SET lifecycle = 'fired', fired_at = core.now()
     WHERE tenant_id = v_tenant AND wait_id = v_wait.wait_id AND lifecycle = 'scheduled';
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'timer.fired',
      jsonb_build_object('waitId', v_wait.wait_id),
      p_case_id, 'subject', p_case_id, NULL, NULL, NULL
    );
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'wait.expired',
      jsonb_build_object('waitId', v_wait.wait_id),
      p_case_id, 'subject', p_case_id, NULL, NULL, NULL
    );
    v_count := v_count + 1;
  END LOOP;
  IF v_count > 0 AND NOT EXISTS (
    SELECT 1 FROM core.waits
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'pending'
  ) THEN
    UPDATE core.cases
       SET lifecycle = 'open', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'waiting';
  END IF;
  RETURN v_count;
END;
$$;
