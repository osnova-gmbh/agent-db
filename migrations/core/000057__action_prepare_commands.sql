-- Persist immutable action intent and stable provider-operation identity.

CREATE FUNCTION core.cmd_prepare_action(
  p_action_id uuid,
  p_provider text,
  p_credential_account text,
  p_operation text,
  p_action_key text,
  p_input_sha256 text,
  p_case_id uuid,
  p_execution_id uuid,
  p_compensates_action_id uuid,
  p_generation integer,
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
  v_op core.provider_operations%ROWTYPE;
  v_digest bytea;
  v_existing core.actions%ROWTYPE;
  v_row core.actions%ROWTYPE;
  v_lifecycle text;
  v_workspace uuid;
  v_result jsonb;
BEGIN
  IF core.current_scope() NOT IN ('tenant', 'worker') THEN
    PERFORM core.fail_closed('permission_denied', 'scope');
  END IF;
  IF core.current_scope() = 'worker' THEN
    IF p_execution_id IS NULL THEN
      PERFORM core.fail_closed('validation_failed', 'execution required');
    END IF;
    SELECT e.tenant_id, w.case_id INTO v_tenant, p_case_id
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
     WHERE e.execution_id = p_execution_id AND e.lifecycle = 'running';
    IF v_tenant IS NULL THEN
      PERFORM core.fail_closed('stale_attempt', 'execution');
    END IF;
    PERFORM core.require_current_attempt(
      (SELECT attempt_id FROM core.executions WHERE execution_id = p_execution_id),
      COALESCE(p_generation, 0)
    );
  ELSE
    PERFORM core.require_active_tenant(v_tenant);
  END IF;
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.prepare', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_op := core.require_action_capability(p_provider, p_operation);
  v_digest := core.require_sha256(p_input_sha256);
  IF p_case_id IS NOT NULL AND core.current_scope() = 'tenant' THEN
    PERFORM core.require_case_participant(p_case_id);
  END IF;
  IF p_compensates_action_id IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM core.actions
     WHERE tenant_id = v_tenant AND action_id = p_compensates_action_id;
    IF v_existing.action_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'action');
    END IF;
  END IF;
  SELECT * INTO v_existing
    FROM core.actions
   WHERE tenant_id = v_tenant
     AND provider = p_provider
     AND credential_account = p_credential_account
     AND operation = p_operation
     AND idempotency_key = p_action_key
   FOR UPDATE;
  IF v_existing.action_id IS NOT NULL THEN
    IF v_existing.input_sha256 IS DISTINCT FROM v_digest THEN
      PERFORM core.fail_closed('idempotency_conflict', 'provider operation reused');
    END IF;
    v_result := core.action_json(v_existing);
    PERFORM core.finish_idempotency(
      v_tenant, v_actor, 'actions.prepare', p_idempotency_key, 201, v_result, 'action', v_existing.action_id
    );
    RETURN v_result;
  END IF;
  v_lifecycle := CASE WHEN v_op.requires_approval THEN 'awaiting_approval' ELSE 'prepared' END;
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = v_tenant AND is_default AND lifecycle = 'active';
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES (v_tenant, p_action_id, 'action', 1, v_workspace);
  INSERT INTO core.actions (
    tenant_id, action_id, lifecycle, case_id, execution_id, provider, credential_account,
    operation, idempotency_key, principal_id, compensates_action_id, risk_class,
    requires_approval, input_sha256
  ) VALUES (
    v_tenant, p_action_id, v_lifecycle, p_case_id, p_execution_id, p_provider, p_credential_account,
    p_operation, p_action_key, v_actor, p_compensates_action_id, v_op.risk_class,
    v_op.requires_approval, v_digest
  );
  INSERT INTO core.action_intents (
    tenant_id, intent_id, action_id, input_sha256, adapter_id
  ) VALUES (
    v_tenant, gen_random_uuid(), p_action_id, v_digest, p_provider || ':' || p_operation
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'action.prepared',
    jsonb_build_object(
      'actionId', p_action_id, 'provider', p_provider, 'operation', p_operation,
      'lifecycle', v_lifecycle, 'inputSha256', p_input_sha256
    ),
    p_action_id, 'subject', NULL, p_idempotency_key, NULL, NULL
  );
  IF v_lifecycle = 'prepared' THEN
    PERFORM core.write_outbox_dest(
      v_tenant, 'action.dispatch',
      jsonb_build_object('kind', 'action.dispatch', 'actionId', p_action_id)
    );
  END IF;
  SELECT * INTO v_row FROM core.actions WHERE tenant_id = v_tenant AND action_id = p_action_id;
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'actions.prepare', p_idempotency_key, 201, v_result, 'action', p_action_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_action(p_action_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.actions%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_action_access(p_action_id);
  SELECT * INTO v_row
    FROM core.actions
   WHERE tenant_id = core.current_tenant_id() AND action_id = p_action_id;
  IF v_row.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  RETURN core.action_json(v_row);
END;
$$;
ALTER FUNCTION core.cmd_get_action(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_action(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_action(uuid) TO agentdb_api, agentdb_coordinator;
