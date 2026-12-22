-- Follow-up 5: a governance decision read returns its resolution.
-- core.record_governance_decision answers a read by decisionId, but its result omitted the
-- stored human resolution: a caller saw status 'resolved' and never the answer, so a
-- generation-fenced continuation failed closed on every approval. The 020000 body is kept
-- unchanged under a private name; the public entry point returns its result plus the stored
-- humanResolution and resolvedAt. Owner, definer rights and grants match 020000. Released
-- files stay unchanged (append-only).
SET LOCAL check_function_bodies = off;
ALTER FUNCTION core.record_governance_decision(jsonb) RENAME TO record_governance_decision_body;
REVOKE ALL ON FUNCTION core.record_governance_decision_body(jsonb)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE FUNCTION core.record_governance_decision(p_input jsonb) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_result jsonb := core.record_governance_decision_body(p_input);
BEGIN
  RETURN v_result || COALESCE((
    SELECT jsonb_build_object('humanResolution', d.human_resolution, 'resolvedAt', d.resolved_at)
      FROM core.governance_decisions d
     WHERE d.tenant_id = core.current_tenant_id()
       AND d.decision_id = (v_result ->> 'decisionId')::uuid), '{}'::jsonb);
END; $$;
ALTER FUNCTION core.record_governance_decision(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_governance_decision(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_governance_decision(jsonb) TO agentdb_api, agentdb_coordinator;
