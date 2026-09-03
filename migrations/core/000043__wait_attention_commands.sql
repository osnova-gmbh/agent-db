-- Create, satisfy, expire, and cancel waits; request and resolve attention.

CREATE FUNCTION core.cmd_create_wait(
  p_wait_id uuid,
  p_case_id uuid,
  p_task_id uuid,
  p_kind text,
  p_due_at timestamptz,
  p_mandatory boolean,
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
  v_tenant uuid := core.current_tenant_id();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'waits.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  IF p_kind = 'time' AND p_due_at IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'dueAt required');
  END IF;
  INSERT INTO core.waits (
    tenant_id, wait_id, case_id, task_id, kind, due_at, mandatory, lifecycle
  ) VALUES (
    v_tenant, p_wait_id, p_case_id, p_task_id, p_kind, p_due_at, COALESCE(p_mandatory, true), 'pending'
  );
  IF p_kind = 'time' THEN
    INSERT INTO core.timers (tenant_id, timer_id, wait_id, due_at, lifecycle)
    VALUES (v_tenant, gen_random_uuid(), p_wait_id, p_due_at, 'scheduled');
  END IF;
  UPDATE core.cases
     SET lifecycle = 'waiting', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'open';
  IF p_task_id IS NOT NULL THEN
    UPDATE core.tasks
       SET lifecycle = 'waiting', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND task_id = p_task_id AND lifecycle = 'in_progress';
  END IF;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'wait.created',
    jsonb_build_object('waitId', p_wait_id, 'kind', p_kind),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'waitId', p_wait_id, 'caseId', p_case_id, 'kind', p_kind,
    'dueAt', p_due_at, 'mandatory', COALESCE(p_mandatory, true), 'lifecycle', 'pending'
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'waits.create', p_idempotency_key, 201, v_result, 'wait', p_wait_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_wait(uuid, uuid, uuid, text, timestamptz, boolean, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_wait(uuid, uuid, uuid, text, timestamptz, boolean, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_wait(uuid, uuid, uuid, text, timestamptz, boolean, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finish_wait(
  p_wait_id uuid,
  p_lifecycle text,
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
  v_tenant uuid := core.current_tenant_id();
  v_wait core.waits%ROWTYPE;
  v_event text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'waits.finish', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_wait FROM core.waits WHERE tenant_id = v_tenant AND wait_id = p_wait_id FOR UPDATE;
  IF v_wait.wait_id IS NULL THEN PERFORM core.fail_closed('not_found', 'wait'); END IF;
  PERFORM core.require_case_participant(v_wait.case_id);
  PERFORM core.lock_case(v_wait.case_id);
  IF v_wait.lifecycle <> 'pending' THEN
    PERFORM core.fail_closed('invalid_transition', v_wait.lifecycle);
  END IF;
  IF p_lifecycle NOT IN ('satisfied', 'expired', 'cancelled') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.waits
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND wait_id = p_wait_id
   RETURNING * INTO v_wait;
  IF p_lifecycle = 'cancelled' THEN
    UPDATE core.timers SET lifecycle = 'cancelled'
     WHERE tenant_id = v_tenant AND wait_id = p_wait_id AND lifecycle = 'scheduled';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.waits
     WHERE tenant_id = v_tenant AND case_id = v_wait.case_id AND lifecycle = 'pending'
  ) THEN
    UPDATE core.cases
       SET lifecycle = 'open', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = v_wait.case_id AND lifecycle = 'waiting';
  END IF;
  v_event := CASE p_lifecycle
    WHEN 'satisfied' THEN 'wait.satisfied'
    WHEN 'expired' THEN 'wait.expired'
    ELSE 'wait.cancelled'
  END;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), v_event,
    jsonb_build_object('waitId', p_wait_id),
    v_wait.case_id, 'subject', v_wait.case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('waitId', p_wait_id, 'lifecycle', p_lifecycle, 'caseId', v_wait.case_id);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'waits.finish', p_idempotency_key, 200, v_result, 'wait', p_wait_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_finish_wait(uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_wait(uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_wait(uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_request_attention(
  p_attention_id uuid,
  p_case_id uuid,
  p_reason text,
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
  v_tenant uuid := core.current_tenant_id();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'attention.request', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  INSERT INTO core.attention_items (tenant_id, attention_id, case_id, reason, lifecycle)
  VALUES (v_tenant, p_attention_id, p_case_id, btrim(p_reason), 'open');
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'attention.requested',
    jsonb_build_object('attentionId', p_attention_id),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'attentionId', p_attention_id, 'caseId', p_case_id, 'reason', btrim(p_reason), 'lifecycle', 'open'
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'attention.request', p_idempotency_key, 201, v_result, 'attention', p_attention_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_request_attention(uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_request_attention(uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_request_attention(uuid, uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_resolve_attention(
  p_attention_id uuid,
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
  v_tenant uuid := core.current_tenant_id();
  v_row core.attention_items%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'attention.resolve', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_row FROM core.attention_items
   WHERE tenant_id = v_tenant AND attention_id = p_attention_id FOR UPDATE;
  IF v_row.attention_id IS NULL THEN PERFORM core.fail_closed('not_found', 'attention'); END IF;
  PERFORM core.require_case_participant(v_row.case_id);
  PERFORM core.lock_case(v_row.case_id);
  IF v_row.lifecycle <> 'open' THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.attention_items
     SET lifecycle = 'resolved', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND attention_id = p_attention_id
   RETURNING * INTO v_row;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'attention.resolved',
    jsonb_build_object('attentionId', p_attention_id),
    v_row.case_id, 'subject', v_row.case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('attentionId', p_attention_id, 'lifecycle', 'resolved', 'caseId', v_row.case_id);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'attention.resolve', p_idempotency_key, 200, v_result, 'attention', p_attention_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_resolve_attention(uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resolve_attention(uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resolve_attention(uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
