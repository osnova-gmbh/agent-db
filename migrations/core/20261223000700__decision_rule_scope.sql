-- Only the insert path calls this helper. Existing receipts retain their own obligations.
CREATE FUNCTION core.governance_gating_obligations(t uuid, p_rule text, p_point text, p_scope jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE r jsonb;
BEGIN
  -- Business hooks only run at a named point. Reserve those prefixed identities for
  -- receipts, including when a client knows another run's request and subject.
  IF p_point IS NOT NULL AND starts_with(p_rule, 'rule_set:') THEN
    PERFORM core.fail_closed('not_found', 'governance receipt');
  END IF;

  SELECT g.obligations INTO r FROM core.governance_rules g WHERE g.rule_id = p_rule
    AND (g.tenant_id = t OR g.tenant_id IS NULL) AND g.status = 'active'
    AND g.effect IN ('require_review', 'require_decision')
    AND (g.expires_at IS NULL OR g.expires_at > clock_timestamp())
    ORDER BY g.tenant_id NULLS LAST LIMIT 1;
  IF FOUND THEN RETURN r; END IF;

  -- Use the hook binding lattice without claiming a user identity. Ask for all points
  -- so unscoped versions remain eligible, then filter before ranking versions.
  WITH applicable AS (
    SELECT DISTINCT ON (s.set_id) s.tenant_id, v.obligations
      FROM core.governance_active_set(t, NULL, (p_scope ->> 'agent')::uuid, NULL,
        ARRAY(SELECT jsonb_array_elements_text(p_scope -> 'groups')::uuid)) a
      JOIN core.business_rule_versions v ON v.version_id = a.version_id
      JOIN core.business_rule_sets s ON s.set_id = v.set_id
     WHERE a.plane = 'rule'
       AND a.item_key = CASE WHEN starts_with(p_rule, 'rule_set:') THEN substr(p_rule, 10) ELSE p_rule END
       AND (s.tenant_id = t OR s.tenant_id IS NULL)
       AND (v.enforcement_point IS NULL OR v.enforcement_point = p_point)
       AND v.effect IN ('require_review', 'require_decision')
     ORDER BY s.set_id, v.version DESC
  )
  SELECT obligations INTO r FROM applicable
   ORDER BY (tenant_id IS NULL AND obligations <> '{}'::jsonb) DESC, tenant_id NULLS LAST LIMIT 1;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'active gating rule'); END IF;
  RETURN r;
END $$;
ALTER FUNCTION core.governance_gating_obligations(uuid, text, text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_gating_obligations(uuid, text, text, jsonb) FROM PUBLIC;

-- Replace only the free-standing insert's lookup, preserving receipt reads and resolution.
DO $$
DECLARE
  d text := pg_get_functiondef('core.record_governance_decision_body(jsonb)'::regprocedure);
  anchor text := 'core.governance_gating_obligations(v_tenant, v_rule)';
BEGIN
  IF array_length(string_to_array(d, anchor), 1) <> 2 THEN
    RAISE EXCEPTION 'expected one decision obligation lookup';
  END IF;
  EXECUTE replace(d, anchor,
    $call$core.governance_gating_obligations(v_tenant, v_rule, v_point, p_input -> 'bindingScope')$call$);
END $$;
DROP FUNCTION core.governance_gating_obligations(uuid, text);
