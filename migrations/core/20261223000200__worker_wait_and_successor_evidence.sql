-- Follow-up 9: a worker opens its own wait, a continuation reads its run's referenced evidence,
-- and a claim carries the agent's core grants. Released files stay unchanged (append-only).
-- 1. createWait with attempt auth: the tenant is the attempt's, the live attempt must hold its
--    queue item at the current generation, the case and task are that item's, only human and
--    time waits, and the row carries run, work item and attempt for the park and the release.
-- 2. A continuation reads a finalized artifact of its run, written by any item or execution,
--    that its current resume checkpoint's runtime state references (the failed-predecessor
--    rule), whether that checkpoint is its parent's or, after its own crash, its own.
-- 3. A claim adds the installation principal's live grants of scope {} (sorted, distinct, at most
--    128 entries and 32,768 bytes, else it fails); a replay fails when they changed, as for modules.
-- 4. A decision recorded without a hook receipt takes the obligations of the active, unexpired
--    require_review or require_decision rule its ruleId names (the tenant's, else the system's);
--    with no such rule it fails closed, so the resolver checks of that rule always apply.
SET LOCAL check_function_bodies = off;
CREATE FUNCTION core.cmd_create_attempt_wait(p_attempt uuid, p_id uuid, p_case uuid, p_task uuid,
  p_kind text, p_due timestamptz, p_mandatory boolean, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  a core.work_attempts; q core.queue; w core.waits; result jsonb;
  kind text := CASE p_kind WHEN 'time' THEN 'timer' WHEN 'human' THEN 'human_decision' END;
BEGIN
  SELECT * INTO a FROM core.work_attempts WHERE tenant_id = t AND attempt_id = p_attempt;
  a := core.live_worker_attempt(p_attempt, a.generation);
  PERFORM core.lock_request_key(t, actor, 'waits.create', k);
  result := core.claim_idempotency(t, actor, 'waits.create', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO q FROM core.queue WHERE tenant_id = t AND item_id = a.work_item_id
    AND run_id = a.run_id AND state = 'claimed' AND generation = a.generation;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'queue item'); END IF;
  IF p_case IS DISTINCT FROM q.case_id OR coalesce(p_task, q.task_id) IS DISTINCT FROM q.task_id THEN
    PERFORM core.fail_closed('permission_denied', 'case or task of the claimed item'); END IF;
  IF kind IS NULL THEN PERFORM core.fail_closed('permission_denied', 'wait kind'); END IF;
  IF kind = 'timer' AND p_due IS NULL THEN PERFORM core.fail_closed('validation_failed', 'dueAt required'); END IF;
  INSERT INTO core.waits (tenant_id, wait_id, case_id, task_id, run_id, work_item_id, attempt_id,
      wait_kind, wake_at, mandatory) VALUES (t, p_id, p_case, p_task, a.run_id, a.work_item_id,
      p_attempt, kind, p_due, coalesce(p_mandatory, true)) RETURNING * INTO w;
  UPDATE core.cases SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND case_id = p_case AND lifecycle IN ('open', 'in_progress');
  UPDATE core.tasks SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
    WHERE tenant_id = t AND task_id = p_task AND lifecycle = 'running';
  PERFORM core.record_work_event(t, 'wait.created', jsonb_build_object('waitId', p_id, 'kind', p_kind),
    p_case, p_task, a.run_id, a.work_item_id);
  result := core.wait_json(w);
  PERFORM core.finish_idempotency(t, actor, 'waits.create', k, 201, result, 'wait', p_id);
  RETURN result;
END $$;
CREATE FUNCTION core.claim_state_refs(s jsonb, ar core.artifacts, ref jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT s#>'{runtime,index}' @> ref OR (s#>>'{runtime,format}' = 'cogit.runtime.continuation.v2'
    AND ar.media_type = 'application/json' AND s#>'{runtime,artifacts}' @> jsonb_build_array(
      jsonb_build_array(ar.artifact_id, encode(ar.content_sha256, 'hex'), ar.byte_size)))
    OR (NOT (s->'runtime' ? 'index') AND EXISTS (SELECT FROM unnest(ARRAY['model_slots.*.response',
      'pipelines.*.steps.*.result', 'loops.*.initial', 'loops.*.snapshot', 'loop_tools.*.request',
      'loop_tools.*.result']) path, LATERAL jsonb_path_query(s, ('strict $.runtime.' || path)::jsonpath,
      '{}', true) obj WHERE obj @> ref)) $$;
CREATE FUNCTION core.claim_capabilities(t uuid, p uuid, m jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE STRICT SET search_path = pg_catalog AS $$
DECLARE r jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(c ORDER BY c->>'name', c#>>'{scope,moduleKey}' NULLS FIRST), '[]') INTO r
    FROM (SELECT c FROM jsonb_array_elements(m) c UNION SELECT jsonb_build_object('name', g.capability,
      'scope', '{}'::jsonb) FROM core.capability_grants g WHERE g.tenant_id = t AND g.principal_id = p
      AND g.revoked_at IS NULL AND g.scope = '{}' AND g.capability ~ '^[a-z][a-z0-9._-]{1,127}$') s;
  IF jsonb_array_length(r) > 128 OR octet_length(translate(r::text, ' ', '')) > 32768 THEN
    PERFORM core.fail_closed('permission_denied', 'effective capabilities over the claim limit'); END IF;
  RETURN r;
END $$;
CREATE FUNCTION core.governance_gating_obligations(t uuid, p_rule text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE r jsonb;
BEGIN
  SELECT g.obligations INTO r FROM core.governance_rules g WHERE g.rule_id = p_rule
    AND (g.tenant_id = t OR g.tenant_id IS NULL) AND g.status = 'active'
    AND g.effect IN ('require_review', 'require_decision')
    AND (g.expires_at IS NULL OR g.expires_at > clock_timestamp())
    ORDER BY g.tenant_id NULLS LAST LIMIT 1;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'active gating rule'); END IF;
  RETURN r;
END $$;
ALTER FUNCTION core.cmd_create_attempt_wait(uuid, uuid, uuid, uuid, text, timestamptz, boolean, text, bytea)
  OWNER TO agentdb_owner;
ALTER FUNCTION core.claim_state_refs(jsonb, core.artifacts, jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.claim_capabilities(uuid, uuid, jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.governance_gating_obligations(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_attempt_wait(uuid, uuid, uuid, uuid, text, timestamptz, boolean,
  text, bytea), core.claim_state_refs(jsonb, core.artifacts, jsonb), core.claim_capabilities(uuid, uuid, jsonb),
  core.governance_gating_obligations(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_attempt_wait(uuid, uuid, uuid, uuid, text, timestamptz, boolean,
  text, bytea) TO agentdb_api;
-- Each anchor must occur exactly once in the released function.
DO $$ DECLARE p text[]; d text; BEGIN
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['core.cmd_get_claim_artifact(uuid,uuid,text)', 'WHERE obj @> evidence.ref)))));',
     $b$WHERE obj @> evidence.ref))))
        OR (i.parent_item_id IS NOT NULL AND EXISTS (SELECT FROM core.checkpoints rc
          WHERE rc.tenant_id = i.tenant_id AND rc.run_id = i.run_id
            AND rc.work_item_id IN (i.item_id, i.parent_item_id)
            AND rc.checkpoint_id::text = i.payload#>>'{resume,checkpointId}'
            AND rc.execution_id::text = i.payload#>>'{resume,priorExecutionId}'
            AND core.claim_state_refs(rc.state, ar, evidence.ref))));$b$],
    ['core.cmd_claim_work(uuid,uuid,text,bytea)', 'HAVING bool_and(allowed) IS NOT FALSE;',
     'HAVING bool_and(allowed) IS NOT FALSE; grants := core.claim_capabilities(t, inst.principal_id, grants);'],
    ['core.queue_replay_claim(text,bytea)', $a$'effectiveCapabilities' IS DISTINCT FROM ($a$,
     $b$'effectiveCapabilities' IS DISTINCT FROM core.claim_capabilities(replay.tenant_id,
      (replay.response->>'principalId')::uuid, ($b$],
    ['core.queue_replay_claim(text,bytea)', 'WHERE allowed) THEN', 'WHERE allowed)) THEN'],
    ['core.record_governance_decision_body(jsonb)', 'subject_id, actor_id) VALUES (',
     'subject_id, actor_id, obligations) VALUES ('],
    ['core.record_governance_decision_body(jsonb)', 'v_subject, v_principal',
     'v_subject, v_principal, core.governance_gating_obligations(v_tenant, v_rule)']] LOOP
    d := pg_get_functiondef(p[1]::regprocedure);
    IF array_length(string_to_array(d, p[2]), 1) <> 2 THEN RAISE EXCEPTION 'anchor % in %', p[2], p[1]; END IF;
    EXECUTE replace(d, p[2], p[3]);
  END LOOP;
END $$;
