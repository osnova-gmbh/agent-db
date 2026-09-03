-- Classification ranks, action locks, redacted event payloads, and M4 completion.

CREATE FUNCTION core.classification_rank(p_level text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE p_level
    WHEN 'public' THEN 1
    WHEN 'internal' THEN 2
    WHEN 'confidential' THEN 3
    WHEN 'restricted' THEN 4
    ELSE 0
  END;
$$;
ALTER FUNCTION core.classification_rank(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.classification_rank(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.classification_rank(text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.authority_rank(p_class text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE p_class
    WHEN 'typed_state' THEN 1
    WHEN 'command_guards' THEN 2
    WHEN 'user_request' THEN 3
    WHEN 'evidence' THEN 4
    WHEN 'preferences' THEN 5
    WHEN 'summaries' THEN 6
    ELSE 99
  END;
$$;
ALTER FUNCTION core.authority_rank(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.authority_rank(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.authority_rank(text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_inline_utf8(p_content text)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_content IS NOT NULL AND octet_length(convert_to(p_content, 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'inline content exceeds 64KiB');
  END IF;
END;
$$;
ALTER FUNCTION core.require_inline_utf8(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_inline_utf8(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_inline_utf8(text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.claim_inbox(p_tenant_id uuid, p_source text, p_key text)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO core.inbox_messages (tenant_id, inbox_id, source, message_key)
  VALUES (p_tenant_id, gen_random_uuid(), p_source, p_key);
  RETURN true;
EXCEPTION
  WHEN unique_violation THEN
    RETURN false;
END;
$$;
ALTER FUNCTION core.claim_inbox(uuid, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_inbox(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.claim_inbox(uuid, text, text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.lock_action(p_action_id uuid)
RETURNS core.actions
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.actions%ROWTYPE;
  v_tenant uuid := core.current_tenant_id();
BEGIN
  SELECT * INTO v_row
    FROM core.actions
   WHERE (v_tenant IS NULL OR tenant_id = v_tenant) AND action_id = p_action_id
   FOR UPDATE;
  IF v_row.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  RETURN v_row;
END;
$$;
ALTER FUNCTION core.lock_action(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_action(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lock_action(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_action_access(p_action_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
  v_case uuid;
BEGIN
  IF v_tenant IS NULL OR v_actor IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  SELECT case_id INTO v_case
    FROM core.actions
   WHERE tenant_id = v_tenant AND action_id = p_action_id;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  IF v_case IS NOT NULL THEN
    PERFORM core.require_case_participant(v_case);
  ELSIF NOT EXISTS (
    SELECT 1 FROM core.memberships m
     WHERE m.tenant_id = v_tenant AND m.principal_id = v_actor AND m.revoked_at IS NULL
  ) THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  RETURN v_tenant;
END;
$$;
ALTER FUNCTION core.require_action_access(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_action_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_action_access(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.action_json(p_row core.actions)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'actionId', p_row.action_id,
    'lifecycle', p_row.lifecycle,
    'version', p_row.version,
    'caseId', p_row.case_id,
    'provider', p_row.provider,
    'credentialAccount', p_row.credential_account,
    'operation', p_row.operation,
    'idempotencyKey', p_row.idempotency_key,
    'requiresApproval', p_row.requires_approval,
    'riskClass', p_row.risk_class,
    'inputSha256', encode(p_row.input_sha256, 'hex'),
    'compensatesActionId', p_row.compensates_action_id
  );
$$;
ALTER FUNCTION core.action_json(core.actions) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.action_json(core.actions) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.action_json(core.actions) TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.completion_unmet(p_case_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_reasons text[] := ARRAY[]::text[];
BEGIN
  IF EXISTS (
    SELECT 1 FROM core.tasks t
     WHERE t.tenant_id = v_tenant AND t.case_id = p_case_id AND t.required
       AND t.lifecycle NOT IN ('completed', 'cancelled')
  ) THEN
    v_reasons := array_append(v_reasons, 'required_task');
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.waits w
     WHERE w.tenant_id = v_tenant AND w.case_id = p_case_id
       AND w.mandatory AND w.lifecycle = 'pending'
  ) THEN
    v_reasons := array_append(v_reasons, 'mandatory_wait');
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.attention_items a
     WHERE a.tenant_id = v_tenant AND a.case_id = p_case_id AND a.lifecycle = 'open'
  ) THEN
    v_reasons := array_append(v_reasons, 'open_attention');
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.actions x
     WHERE x.tenant_id = v_tenant AND x.case_id = p_case_id
       AND x.lifecycle IN ('dispatching', 'unknown', 'reconciliation_required')
  ) THEN
    v_reasons := array_append(v_reasons, 'uncertain_action');
  END IF;
  IF cardinality(v_reasons) = 0 THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('unmet', to_jsonb(v_reasons));
END;
$$;

CREATE FUNCTION core.require_action_capability(p_provider text, p_operation text)
RETURNS core.provider_operations
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_op core.provider_operations%ROWTYPE;
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  SELECT * INTO v_op
    FROM core.provider_operations
   WHERE provider = p_provider AND operation = p_operation;
  IF v_op.provider IS NULL THEN
    PERFORM core.fail_closed('capability_not_installed', p_operation);
  END IF;
  IF NOT v_op.idempotent AND NOT v_op.has_status_lookup THEN
    PERFORM core.fail_closed('capability_not_installed', 'status lookup required');
  END IF;
  IF core.current_scope() = 'tenant' AND NOT EXISTS (
    SELECT 1 FROM core.capability_grants g
     WHERE g.tenant_id = v_tenant AND g.principal_id = v_actor
       AND g.revoked_at IS NULL AND g.capability = 'action.execute'
  ) THEN
    PERFORM core.fail_closed('capability_not_installed', 'action.execute');
  END IF;
  RETURN v_op;
END;
$$;
ALTER FUNCTION core.require_action_capability(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_action_capability(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_action_capability(text, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_recovery_active()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_mode text;
BEGIN
  SELECT mode INTO v_mode FROM core.recovery_state WHERE state_key = 'singleton';
  IF v_mode = 'freeze' THEN
    PERFORM core.fail_closed('permission_denied', 'recovery freeze');
  END IF;
END;
$$;
ALTER FUNCTION core.require_recovery_active() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_recovery_active() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_recovery_active() TO agentdb_api, agentdb_coordinator;
