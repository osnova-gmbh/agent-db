-- Coordinator-only fenced dispatch, result recording, reconciliation, and callbacks.

CREATE FUNCTION core.cmd_claim_action_dispatch(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_action core.actions%ROWTYPE;
  v_attempt uuid;
  v_generation integer;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_action IN
    SELECT a.*
      FROM core.actions a
     WHERE a.lifecycle IN ('prepared', 'approved', 'retry_authorized')
     ORDER BY a.created_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    SELECT COALESCE(MAX(generation), 0) + 1 INTO v_generation
      FROM core.action_attempts
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id AND kind = 'dispatch';
    v_attempt := gen_random_uuid();
    INSERT INTO core.action_attempts (
      tenant_id, attempt_id, action_id, kind, generation, lifecycle
    ) VALUES (
      v_action.tenant_id, v_attempt, v_action.action_id, 'dispatch', v_generation, 'active'
    );
    UPDATE core.actions
       SET lifecycle = 'dispatching', current_attempt_id = v_attempt,
           version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id;
    PERFORM core.append_event(
      v_action.tenant_id, gen_random_uuid(), 'action.dispatching',
      jsonb_build_object(
        'actionId', v_action.action_id, 'attemptId', v_attempt, 'generation', v_generation
      ),
      v_action.action_id, 'subject', NULL, NULL, NULL, NULL
    );
    UPDATE core.outbox_messages
       SET lifecycle = 'published', updated_at = core.now()
     WHERE destination = 'action.dispatch'
       AND lifecycle IN ('pending', 'publishing')
       AND payload ->> 'actionId' = v_action.action_id::text;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'actionId', v_action.action_id,
      'tenantId', v_action.tenant_id,
      'attemptId', v_attempt,
      'generation', v_generation,
      'provider', v_action.provider,
      'operation', v_action.operation,
      'credentialAccount', v_action.credential_account,
      'idempotencyKey', v_action.idempotency_key,
      'inputSha256', encode(v_action.input_sha256, 'hex')
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_action_dispatch(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_dispatch(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_dispatch(integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_record_action_result(
  p_action_id uuid,
  p_attempt_id uuid,
  p_generation integer,
  p_lifecycle text,
  p_outcome text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE;
  v_event text;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id = p_action_id FOR UPDATE;
  IF v_action.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  SELECT * INTO v_attempt
    FROM core.action_attempts
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id
   FOR UPDATE;
  IF v_attempt.attempt_id IS NULL
     OR v_attempt.generation IS DISTINCT FROM p_generation
     OR v_action.current_attempt_id IS DISTINCT FROM p_attempt_id
     OR v_attempt.lifecycle <> 'active' THEN
    PERFORM core.fail_closed('stale_attempt', 'action attempt');
  END IF;
  IF p_lifecycle NOT IN ('succeeded', 'failed', 'unknown') THEN
    PERFORM core.fail_closed('validation_failed', 'result');
  END IF;
  IF v_action.lifecycle <> 'dispatching' AND v_action.lifecycle <> 'reconciliation_required' THEN
    PERFORM core.fail_closed('invalid_transition', v_action.lifecycle);
  END IF;
  UPDATE core.action_attempts
     SET lifecycle = CASE WHEN p_lifecycle = 'unknown' THEN 'failed' ELSE 'succeeded' END,
         outcome = COALESCE(p_outcome, CASE
           WHEN p_lifecycle = 'succeeded' THEN 'applied'
           WHEN p_lifecycle = 'failed' THEN 'not_applied'
           ELSE 'unknown'
         END),
         completed_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.actions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND action_id = p_action_id
   RETURNING * INTO v_action;
  v_event := CASE p_lifecycle
    WHEN 'succeeded' THEN 'action.succeeded'
    WHEN 'failed' THEN 'action.failed'
    ELSE 'action.unknown'
  END;
  PERFORM core.append_event(
    v_action.tenant_id, gen_random_uuid(), v_event,
    jsonb_build_object('actionId', p_action_id, 'attemptId', p_attempt_id, 'generation', p_generation),
    p_action_id, 'subject', NULL, NULL, NULL, NULL
  );
  RETURN core.action_json(v_action);
END;
$$;
ALTER FUNCTION core.cmd_record_action_result(uuid, uuid, integer, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_result(uuid, uuid, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_result(uuid, uuid, integer, text, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_claim_action_reconcile(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_action core.actions%ROWTYPE;
  v_attempt uuid;
  v_generation integer;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_action IN
    SELECT a.* FROM core.actions a
     WHERE a.lifecycle = 'reconciliation_required'
     ORDER BY a.updated_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    SELECT COALESCE(MAX(generation), 0) + 1 INTO v_generation
      FROM core.action_attempts
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
       AND kind = 'reconciliation';
    v_attempt := gen_random_uuid();
    INSERT INTO core.action_attempts (
      tenant_id, attempt_id, action_id, kind, generation, lifecycle
    ) VALUES (
      v_action.tenant_id, v_attempt, v_action.action_id, 'reconciliation', v_generation, 'active'
    );
    UPDATE core.actions
       SET current_attempt_id = v_attempt, version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'actionId', v_action.action_id,
      'tenantId', v_action.tenant_id,
      'attemptId', v_attempt,
      'generation', v_generation,
      'provider', v_action.provider,
      'operation', v_action.operation,
      'credentialAccount', v_action.credential_account,
      'idempotencyKey', v_action.idempotency_key
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_action_reconcile(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_reconcile(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_reconcile(integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_record_action_reconciliation(
  p_action_id uuid,
  p_attempt_id uuid,
  p_generation integer,
  p_outcome text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE;
  v_lifecycle text;
  v_event text;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id = p_action_id FOR UPDATE;
  IF v_action.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  SELECT * INTO v_attempt
    FROM core.action_attempts
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id
   FOR UPDATE;
  IF v_attempt.attempt_id IS NULL
     OR v_attempt.kind <> 'reconciliation'
     OR v_attempt.generation IS DISTINCT FROM p_generation
     OR v_action.current_attempt_id IS DISTINCT FROM p_attempt_id
     OR v_attempt.lifecycle <> 'active' THEN
    PERFORM core.fail_closed('stale_attempt', 'action attempt');
  END IF;
  IF p_outcome = 'not_applied' THEN
    v_lifecycle := 'retry_authorized';
    v_event := 'action.retry_authorized';
  ELSIF p_outcome = 'applied' THEN
    v_lifecycle := 'succeeded';
    v_event := 'action.succeeded';
  ELSE
    v_lifecycle := 'unknown';
    v_event := 'action.unknown';
  END IF;
  UPDATE core.action_attempts
     SET lifecycle = 'succeeded', outcome = p_outcome, completed_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.actions
     SET lifecycle = v_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND action_id = p_action_id
   RETURNING * INTO v_action;
  PERFORM core.append_event(
    v_action.tenant_id, gen_random_uuid(), v_event,
    jsonb_build_object('actionId', p_action_id, 'outcome', p_outcome, 'generation', p_generation),
    p_action_id, 'subject', NULL, NULL, NULL, NULL
  );
  IF v_lifecycle = 'retry_authorized' THEN
    PERFORM core.write_outbox_dest(
      v_action.tenant_id, 'action.dispatch',
      jsonb_build_object('kind', 'action.dispatch', 'actionId', p_action_id)
    );
  END IF;
  RETURN core.action_json(v_action);
END;
$$;
ALTER FUNCTION core.cmd_record_action_reconciliation(uuid, uuid, integer, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_reconciliation(uuid, uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_reconciliation(uuid, uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;
