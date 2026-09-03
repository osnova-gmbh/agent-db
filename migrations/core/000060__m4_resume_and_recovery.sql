-- Provider callbacks, resume context snapshots, and recovery unfreeze.

CREATE FUNCTION core.cmd_provider_callback(
  p_provider text,
  p_credential_account text,
  p_operation text,
  p_action_key text,
  p_delivery_id text,
  p_result text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_fresh boolean;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action
    FROM core.actions
   WHERE provider = p_provider
     AND credential_account = p_credential_account
     AND operation = p_operation
     AND idempotency_key = p_action_key
   FOR UPDATE;
  IF v_action.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  v_fresh := core.claim_inbox(
    v_action.tenant_id,
    'provider:' || p_provider,
    COALESCE(p_delivery_id, p_provider || ':' || p_action_key || ':' || p_result)
  );
  IF NOT v_fresh THEN
    RETURN core.action_json(v_action);
  END IF;
  IF v_action.lifecycle IN ('succeeded', 'failed') THEN
    RETURN core.action_json(v_action);
  END IF;
  IF p_result = 'succeeded' THEN
    UPDATE core.actions
       SET lifecycle = 'succeeded', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
     RETURNING * INTO v_action;
    PERFORM core.append_event(
      v_action.tenant_id, gen_random_uuid(), 'action.succeeded',
      jsonb_build_object('actionId', v_action.action_id, 'source', 'callback'),
      v_action.action_id, 'subject', NULL, NULL, NULL, NULL
    );
  ELSIF p_result = 'failed' THEN
    UPDATE core.actions
       SET lifecycle = 'failed', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
     RETURNING * INTO v_action;
    PERFORM core.append_event(
      v_action.tenant_id, gen_random_uuid(), 'action.failed',
      jsonb_build_object('actionId', v_action.action_id, 'source', 'callback'),
      v_action.action_id, 'subject', NULL, NULL, NULL, NULL
    );
  END IF;
  RETURN core.action_json(v_action);
END;
$$;
ALTER FUNCTION core.cmd_provider_callback(text, text, text, text, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.build_resume_context(p_case_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_item uuid := gen_random_uuid();
  v_manifest uuid := gen_random_uuid();
  v_snapshot jsonb;
  v_title text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM core.actions a
     WHERE a.tenant_id = v_tenant AND a.case_id = p_case_id
       AND a.lifecycle IN ('dispatching', 'unknown', 'reconciliation_required')
  ) THEN
    PERFORM core.fail_closed('action_reconciliation_required', 'uncertain action');
  END IF;
  SELECT title INTO v_title FROM core.cases WHERE tenant_id = v_tenant AND case_id = p_case_id;
  PERFORM core.cmd_create_context_item(
    v_item, 'typed_state', 'case.current', 'internal', 'resume', 'case.title',
    COALESCE(v_title, ''), NULL, 'resume-item-' || p_case_id::text, sha256(convert_to(p_case_id::text, 'UTF8'))
  );
  PERFORM core.cmd_create_context_manifest(
    v_manifest, p_case_id, 'internal', 'resume', 65536, 32, 8192, ARRAY[v_item],
    'resume-manifest-' || p_case_id::text, sha256(convert_to(p_case_id::text, 'UTF8'))
  );
  v_snapshot := core.cmd_compile_context_manifest(
    v_manifest, gen_random_uuid(),
    'resume-compile-' || p_case_id::text, sha256(convert_to(p_case_id::text, 'UTF8'))
  );
  RETURN v_snapshot;
END;
$$;
ALTER FUNCTION core.build_resume_context(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.build_resume_context(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.build_resume_context(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_recovery_unfreeze(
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
ALTER FUNCTION core.cmd_recovery_unfreeze(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_recovery_unfreeze(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_recovery_unfreeze(text, bytea)
  TO agentdb_api, agentdb_coordinator;
