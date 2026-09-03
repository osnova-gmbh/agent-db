-- Case transition, complete, cancel, reopen, and participant mutations.

CREATE FUNCTION core.cmd_transition_case(
  p_case_id uuid,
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
  v_row core.cases%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.transition', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF p_lifecycle NOT IN ('open', 'waiting') OR v_row.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.cases
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'case.transitioned',
    jsonb_build_object('lifecycle', p_lifecycle),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'cases.transition', p_idempotency_key, 200, v_result, 'case', p_case_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_transition_case(uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_case(uuid, bigint, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_case(uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_complete_case(
  p_case_id uuid,
  p_expected_version bigint,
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
  v_row core.cases%ROWTYPE;
  v_unmet jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_row.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  PERFORM core.require_case_complete_authority(p_case_id);
  v_unmet := core.completion_unmet(p_case_id);
  IF v_unmet IS NOT NULL THEN
    PERFORM core.fail_closed('completion_requirements_unmet', v_unmet::text);
  END IF;
  UPDATE core.cases
     SET lifecycle = 'completed',
         outcome = jsonb_build_object('status', 'completed', 'at', core.now()),
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'case.completed',
    jsonb_build_object('caseId', p_case_id),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'cases.complete', p_idempotency_key, 200, v_result, 'case', p_case_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_complete_case(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_case(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_case(uuid, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_cancel_case(
  p_case_id uuid,
  p_expected_version bigint,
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
  v_row core.cases%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.cancel', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_row.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.cases
     SET lifecycle = 'cancelled',
         outcome = jsonb_build_object('status', 'cancelled', 'at', core.now()),
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'case.cancelled',
    jsonb_build_object('caseId', p_case_id),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'cases.cancel', p_idempotency_key, 200, v_result, 'case', p_case_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_cancel_case(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_cancel_case(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_case(uuid, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_reopen_case(
  p_case_id uuid,
  p_expected_version bigint,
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
  v_row core.cases%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.reopen', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_row.lifecycle NOT IN ('completed', 'cancelled') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.cases
     SET lifecycle = 'open',
         prior_outcome = outcome,
         outcome = NULL,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'case.reopened',
    jsonb_build_object('priorOutcome', v_row.prior_outcome),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'cases.reopen', p_idempotency_key, 200, v_result, 'case', p_case_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_reopen_case(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_reopen_case(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_reopen_case(uuid, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;
