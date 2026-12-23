-- Follow-up 8: medium findings of the security reviews of #545, #547 and #549.
-- #547 C-1/C-2: processing admission binds its source artifact to the new work item in the
-- admission transaction: finalized, same sha256, unbound, created by the admitter or admitted by
-- a tenant administrator, else not_found. The claim that creates the run binds the run (trigger).
-- #549 2: a post-llm settle that moves budget names its reservation (reservationRequestId): a
-- stored, allowed pre-llm outcome of the same point, subject and actor with the same budget
-- subjects (agent, groups, currency, attempt), settled once; it releases at most what it reserved.
-- #545 M3-2: tenant deletion counts every core table with tenant_id and principal_id as a link.
ALTER TABLE core.governance_outcomes ADD COLUMN budget_subject jsonb, ADD COLUMN settled_by_request_id text;
CREATE FUNCTION core.bind_intake_source_run() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE core.artifacts SET run_id = NEW.run_id WHERE tenant_id = NEW.tenant_id AND work_item_id = NEW.item_id
     AND artifact_id = (NEW.payload->>'sourceArtifactId')::uuid AND run_id IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER queue_intake_source_run AFTER UPDATE ON core.queue FOR EACH ROW
  WHEN (NEW.kind = 'intake' AND OLD.run_id IS NULL AND NEW.run_id IS NOT NULL)
  EXECUTE FUNCTION core.bind_intake_source_run();
CREATE FUNCTION core.governance_budget_subject(p jsonb, p_agent uuid, p_groups uuid[], p_currency text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('agentId', p_agent, 'currency', p_currency, 'attemptId', p->>'attemptId',
    'groupIds', (SELECT coalesce(jsonb_agg(DISTINCT g ORDER BY g), '[]') FROM unnest(p_groups) g)) $$;
CREATE FUNCTION core.governance_bind_settle(p jsonb, p_tenant uuid, p_point text, p_subject uuid,
  p_actor uuid, p_budget jsonb, p_tokens bigint, p_cost bigint, OUT tokens bigint, OUT cost bigint)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE o core.governance_outcomes;
BEGIN
  IF p_point IS NULL OR coalesce(char_length(p->>'reservationRequestId'), 0) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'a settle names enforcementPoint and reservationRequestId'); END IF;
  SELECT * INTO o FROM core.governance_outcomes WHERE tenant_id = p_tenant AND hook = 'pre-llm'
     AND request_id = p->>'reservationRequestId' AND enforcement_point = p_point
     AND subject_id IS NOT DISTINCT FROM p_subject FOR UPDATE;
  IF o.budget_subject IS NULL OR o.actor_id IS DISTINCT FROM p_actor THEN
    PERFORM core.fail_closed('not_found', 'reservation'); END IF;
  IF o.settled_by_request_id IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'reservation already settled'); END IF;
  IF o.budget_subject - 'tokens' - 'costMicros' IS DISTINCT FROM p_budget THEN
    PERFORM core.fail_closed('permission_denied', 'settle budget subjects differ from the reservation'); END IF;
  UPDATE core.governance_outcomes SET settled_by_request_id = p->>'requestId'
   WHERE tenant_id = p_tenant AND outcome_id = o.outcome_id;
  tokens := LEAST(p_tokens, (o.budget_subject->>'tokens')::bigint);
  cost := LEAST(p_cost, (o.budget_subject->>'costMicros')::bigint);
END $$;
CREATE FUNCTION core.tenant_principal_links() RETURNS TABLE (principal_id uuid, tenant_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN QUERY EXECUTE (SELECT string_agg(format('SELECT principal_id, tenant_id FROM %s', c.oid::regclass),
      ' UNION ALL ') FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'core' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     AND (SELECT count(*) FROM pg_catalog.pg_attribute a WHERE a.attrelid = c.oid AND NOT a.attisdropped
          AND a.attname IN ('principal_id', 'tenant_id') AND a.atttypid = 'uuid'::regtype) = 2);
END $$;
REVOKE ALL ON FUNCTION core.bind_intake_source_run(), core.tenant_principal_links(),
  core.governance_budget_subject(jsonb, uuid, uuid[], text),
  core.governance_bind_settle(jsonb, uuid, text, uuid, uuid, jsonb, bigint, bigint) FROM PUBLIC;
-- Each anchor must occur exactly once in the released function. The member CTE keeps its other
-- three tables, which the link set already contains.
DO $$ DECLARE p text[]; d text; BEGIN
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['core.cmd_admit_processing_intake(jsonb,text,bytea)',
     $a$PERFORM core.record_tenant_event(t, 'processing.admitted'$a$,
     $b$UPDATE core.artifacts SET work_item_id = q.item_id WHERE tenant_id = t AND artifact_id = a.artifact_id
       AND run_id IS NULL AND work_item_id IS NULL AND status = 'finalized' AND content_sha256 = v_digest
       AND (created_by_principal_id = actor OR core.processing_tenant_admin(t, actor));
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'unbound source artifact'); END IF;
    PERFORM core.record_tenant_event(t, 'processing.admitted'$b$],
    ['core.evaluate_governance_hook(text,jsonb)',
     'actor_id, policy_set_digest, result) VALUES (',
     'actor_id, policy_set_digest, result, budget_subject) VALUES ('],
    ['core.evaluate_governance_hook(text,jsonb)', 'v_gate_rule, v_actor, v_policy_digest, v_result',
     $b$v_gate_rule, v_actor, v_policy_digest, v_result, CASE WHEN p_hook = 'pre-llm' AND v_gate <> 'deny'
      THEN core.governance_budget_subject(p_input, v_agent, v_groups, v_currency)
        || jsonb_build_object('tokens', v_tokens, 'costMicros', v_cost) END$b$],
    ['core.evaluate_governance_hook(text,jsonb)', 'v_budget := core.governance_hook_budget(',
     $b$IF p_hook = 'post-llm' AND (GREATEST(v_tokens, v_cost, v_actual_tokens, v_actual_cost) > 0
        OR p_input ? 'reservationRequestId') THEN
      SELECT b.tokens, b.cost INTO v_tokens, v_cost FROM core.governance_bind_settle(p_input, v_tenant,
        v_point, v_subject, v_actor, core.governance_budget_subject(p_input, v_agent, v_groups, v_currency),
        v_tokens, v_cost) b; END IF;
    v_budget := core.governance_hook_budget($b$],
    ['core.cmd_delete_tenant(uuid,integer)', 'SELECT principal_id, tenant_id FROM core.memberships',
     'SELECT principal_id, tenant_id FROM core.tenant_principal_links()']] LOOP
    d := pg_get_functiondef(p[1]::regprocedure);
    IF array_length(string_to_array(d, p[2]), 1) <> 2 THEN RAISE EXCEPTION 'anchor % in %', p[2], p[1]; END IF;
    EXECUTE replace(d, p[2], p[3]);
  END LOOP;
  -- Rows admitted before this file: bind their unbound sources under the same rule.
  PERFORM set_config('agentdb.scope', 'platform', true);
  UPDATE core.artifacts a SET work_item_id = q.item_id, run_id = q.run_id FROM core.queue q
   WHERE q.kind = 'intake' AND a.tenant_id = q.tenant_id AND a.artifact_id = (q.payload->>'sourceArtifactId')::uuid
     AND a.run_id IS NULL AND a.work_item_id IS NULL AND a.status = 'finalized'
     AND (a.created_by_principal_id::text = q.payload->>'admittedBy'
          OR core.processing_tenant_admin(q.tenant_id, (q.payload->>'admittedBy')::uuid));
  PERFORM set_config('agentdb.scope', '', true);
END $$;
