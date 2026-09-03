-- Approve, reject, cancel, request reconciliation, and create compensation.

CREATE FUNCTION core.cmd_transition_action(
  p_action_id uuid,
  p_expected_version bigint,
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
  v_row core.actions%ROWTYPE;
  v_event text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.transition', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_action_access(p_action_id);
  v_row := core.lock_action(p_action_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'action version');
  END IF;
  IF p_lifecycle = 'approved' AND v_row.lifecycle = 'awaiting_approval' THEN
    v_event := 'action.approved';
  ELSIF p_lifecycle = 'rejected' AND v_row.lifecycle = 'awaiting_approval' THEN
    v_event := 'action.rejected';
  ELSIF p_lifecycle = 'cancelled' AND v_row.lifecycle IN (
    'prepared', 'awaiting_approval', 'approved', 'retry_authorized'
  ) THEN
    v_event := 'action.cancelled';
  ELSIF p_lifecycle = 'reconciliation_required' AND v_row.lifecycle = 'unknown' THEN
    v_event := 'action.reconciliation_required';
  ELSE
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.actions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND action_id = p_action_id
   RETURNING * INTO v_row;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), v_event,
    jsonb_build_object('actionId', p_action_id, 'lifecycle', p_lifecycle),
    p_action_id, 'subject', NULL, p_idempotency_key, NULL, NULL
  );
  IF p_lifecycle = 'approved' THEN
    PERFORM core.write_outbox_dest(
      v_tenant, 'action.dispatch',
      jsonb_build_object('kind', 'action.dispatch', 'actionId', p_action_id)
    );
  END IF;
  IF p_lifecycle = 'reconciliation_required' THEN
    PERFORM core.write_outbox_dest(
      v_tenant, 'action.reconcile',
      jsonb_build_object('kind', 'action.reconcile', 'actionId', p_action_id)
    );
  END IF;
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'actions.transition', p_idempotency_key, 200, v_result, 'action', p_action_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_transition_action(uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_action(uuid, bigint, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_action(uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_compensate_action(
  p_action_id uuid,
  p_new_action_id uuid,
  p_expected_version bigint,
  p_input_sha256 text,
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
  v_row core.actions%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.compensate', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_action_access(p_action_id);
  v_row := core.lock_action(p_action_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'action version');
  END IF;
  IF v_row.lifecycle NOT IN ('succeeded', 'failed', 'unknown', 'reconciliation_required') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  v_result := core.cmd_prepare_action(
    p_new_action_id, v_row.provider, v_row.credential_account, 'compensate',
    'compensate:' || p_action_id::text, p_input_sha256, v_row.case_id, NULL, p_action_id,
    NULL, p_idempotency_key || ':prep', p_request_hash
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'action.compensated',
    jsonb_build_object('actionId', p_action_id, 'compensationActionId', p_new_action_id),
    p_action_id, 'subject', NULL, p_idempotency_key, NULL, NULL
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'actions.compensate', p_idempotency_key, 201, v_result, 'action', p_new_action_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
