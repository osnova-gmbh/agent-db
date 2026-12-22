-- Follow-up 6: a governance decision read discloses its resolution only to its parties.
-- Follow-up 5 returned the stored humanResolution (answer and note) and resolvedAt to any
-- tenant-scope caller that named the decisionId or its requestId/ruleId, not only to the
-- principal that recorded the decision or the one that resolved it. Any other caller now gets
-- null for both, as for a pending decision. A waitId may link a decision only once, by the
-- principal that recorded it; a replay with the same wait stays idempotent, so another
-- principal cannot move a decision onto a wait of its own. The private body, owner, definer
-- rights and grants stay as in follow-up 5. Released files stay unchanged (append-only).
CREATE OR REPLACE FUNCTION core.record_governance_decision(p_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_principal uuid := core.current_principal_id();
  v_wait uuid := NULLIF(p_input ->> 'waitId', '')::uuid;
  v_decision uuid := NULLIF(p_input ->> 'decisionId', '')::uuid;
  v_result jsonb;
  d core.governance_decisions%ROWTYPE;
BEGIN
  IF v_tenant IS NOT NULL AND v_wait IS NOT NULL THEN
    SELECT * INTO d FROM core.governance_decisions g WHERE g.tenant_id = v_tenant AND (
      g.decision_id = v_decision OR (v_decision IS NULL AND g.request_id = p_input ->> 'requestId'
        AND g.rule_id = p_input ->> 'ruleId'
        AND g.enforcement_point IS NOT DISTINCT FROM NULLIF(p_input ->> 'enforcementPoint', '')
        AND g.subject_id IS NOT DISTINCT FROM NULLIF(p_input ->> 'subjectId', '')::uuid)) FOR UPDATE;
    IF FOUND AND d.wait_id IS DISTINCT FROM v_wait
       AND (d.wait_id IS NOT NULL OR v_principal IS NULL OR d.actor_id IS DISTINCT FROM v_principal) THEN
      PERFORM core.fail_closed('invalid_transition', 'decision is linked to another wait'); END IF;
  END IF;
  v_result := core.record_governance_decision_body(p_input);
  SELECT * INTO d FROM core.governance_decisions g
   WHERE g.tenant_id = v_tenant AND g.decision_id = (v_result ->> 'decisionId')::uuid;
  IF FOUND AND v_principal IS NOT NULL
     AND (v_principal = d.actor_id OR v_principal = d.resolved_by) THEN
    RETURN v_result || jsonb_build_object('humanResolution', d.human_resolution, 'resolvedAt', d.resolved_at);
  END IF;
  RETURN v_result || jsonb_build_object('humanResolution', NULL, 'resolvedAt', NULL);
END; $$;
ALTER FUNCTION core.record_governance_decision(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_governance_decision(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_governance_decision(jsonb) TO agentdb_api, agentdb_coordinator;
