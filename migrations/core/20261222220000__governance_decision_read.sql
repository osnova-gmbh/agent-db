-- Follow-up 5: one governance decision can be read back with its human resolution.
-- POST /v1/governance/decisions answers with status only, so a continuation that must
-- run its effect only on an approval had no way to see the answer. get_governance_decision
-- is a read-only definer query for GET /v1/governance/decisions/{decisionId}: tenant
-- scope, the pinned tenant only, and only for the principal that recorded the decision,
-- the principal that resolved it or the owner of the case its wait belongs to. Any other
-- caller, another tenant or an unknown id gets the same not_found. It writes nothing,
-- locks nothing and emits no signal, like the other governance reads.
-- Released files stay unchanged (append-only).
CREATE FUNCTION core.get_governance_decision(p_decision uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := core.current_tenant_id(); v_principal uuid := core.current_principal_id();
  d core.governance_decisions%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  IF t IS NULL OR v_principal IS NULL OR p_decision IS NULL THEN
    PERFORM core.fail_closed('not_found', 'governance decision'); END IF;
  SELECT * INTO d FROM core.governance_decisions g WHERE g.tenant_id = t AND g.decision_id = p_decision;
  IF NOT FOUND OR NOT (v_principal = d.actor_id OR v_principal = d.resolved_by OR EXISTS (
      SELECT FROM core.waits w JOIN core.cases c ON c.tenant_id = w.tenant_id AND c.case_id = w.case_id
       WHERE w.tenant_id = t AND w.wait_id = d.wait_id AND c.owner_principal_id = v_principal)) THEN
    PERFORM core.fail_closed('not_found', 'governance decision'); END IF;
  RETURN jsonb_build_object(
    'decisionId', d.decision_id, 'requestId', d.request_id, 'ruleId', d.rule_id,
    'enforcementPoint', d.enforcement_point, 'subjectId', d.subject_id, 'waitId', d.wait_id,
    'status', d.status, 'humanResolution', d.human_resolution, 'resolvedAt', d.resolved_at,
    'auditSampled', d.audit_sampled, 'auditMiss', d.audit_miss,
    'evidenceArtifactIds', to_jsonb(d.evidence_artifact_ids), 'policySetDigest', d.policy_set_digest);
END $$;
ALTER FUNCTION core.get_governance_decision(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_governance_decision(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_governance_decision(uuid) TO agentdb_api;
