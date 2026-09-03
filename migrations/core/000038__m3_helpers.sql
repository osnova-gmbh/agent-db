-- Case lock, participation, completion policy v1, and dependency cycle checks.

CREATE FUNCTION core.lock_case(p_case_id uuid)
RETURNS core.cases
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.cases%ROWTYPE;
  v_tenant uuid := core.current_tenant_id();
BEGIN
  SELECT * INTO v_row
    FROM core.cases
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   FOR UPDATE;
  IF v_row.case_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;
  RETURN v_row;
END;
$$;
ALTER FUNCTION core.lock_case(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_case(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lock_case(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_case_participant(p_case_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  IF v_tenant IS NULL OR v_actor IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.case_participants p
     WHERE p.tenant_id = v_tenant AND p.case_id = p_case_id
       AND p.principal_id = v_actor AND p.removed_at IS NULL
  ) THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;
  RETURN v_tenant;
END;
$$;
ALTER FUNCTION core.require_case_participant(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_case_participant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_case_participant(uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_case_complete_authority(p_case_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM core.case_participants p
     WHERE p.tenant_id = v_tenant AND p.case_id = p_case_id
       AND p.principal_id = v_actor AND p.removed_at IS NULL
       AND p.role IN ('owner', 'completer')
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'case-complete authority required');
  END IF;
END;
$$;
ALTER FUNCTION core.require_case_complete_authority(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_case_complete_authority(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_case_complete_authority(uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.completion_unmet(p_case_id uuid)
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
  IF cardinality(v_reasons) = 0 THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('unmet', to_jsonb(v_reasons));
END;
$$;
ALTER FUNCTION core.completion_unmet(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.completion_unmet(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.completion_unmet(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.task_dep_creates_cycle(p_case_id uuid, p_pred uuid, p_succ uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  WITH RECURSIVE walk AS (
    SELECT p_succ AS id
    UNION
    SELECT d.successor_id
      FROM core.task_dependencies d
      JOIN walk w ON d.predecessor_id = w.id
     WHERE d.tenant_id = core.current_tenant_id() AND d.case_id = p_case_id
  )
  SELECT EXISTS (SELECT 1 FROM walk WHERE id = p_pred);
$$;
ALTER FUNCTION core.task_dep_creates_cycle(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.task_dep_creates_cycle(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.task_dep_creates_cycle(uuid, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.case_json(p_row core.cases)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'caseId', p_row.case_id,
    'title', p_row.title,
    'lifecycle', p_row.lifecycle,
    'completionPolicyVersion', p_row.completion_policy_version,
    'outcome', p_row.outcome,
    'priorOutcome', p_row.prior_outcome,
    'version', p_row.version
  );
$$;
ALTER FUNCTION core.case_json(core.cases) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.case_json(core.cases) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.case_json(core.cases) TO agentdb_api, agentdb_coordinator;
