-- Follow-up 13: a free-standing governance decision may name a published, bound business rule.
-- Released files stay unchanged (append-only).
--
-- #553 took a free-standing decision's obligations only from an active, unexpired require_review
-- or require_decision row of core.governance_rules, which no route writes, so every
-- approval-gated action of a deployment failed at its decision with not_found. The hook path
-- already gates on published, bound business rules (core.governance_active_set). Without such a
-- governance rule (the tenant's, else the system's, as before), the business rule set the ruleId
-- names now gates: its setKey, bare or as rule_set:<setKey> as hook receipts name it, the
-- tenant's set before the system's, with its newest published require_review or require_decision
-- version that has an active binding in the tenant or at system scope, and that version's
-- obligations. Anything else stays not_found.
CREATE OR REPLACE FUNCTION core.governance_gating_obligations(t uuid, p_rule text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE r jsonb;
BEGIN
  SELECT g.obligations INTO r FROM core.governance_rules g WHERE g.rule_id = p_rule
    AND (g.tenant_id = t OR g.tenant_id IS NULL) AND g.status = 'active'
    AND g.effect IN ('require_review', 'require_decision')
    AND (g.expires_at IS NULL OR g.expires_at > clock_timestamp())
    ORDER BY g.tenant_id NULLS LAST LIMIT 1;
  IF NOT FOUND THEN
    SELECT v.obligations INTO r FROM core.business_rule_sets s
      JOIN core.business_rule_versions v ON v.set_id = s.set_id
     WHERE s.set_key = CASE WHEN starts_with(p_rule, 'rule_set:') THEN substr(p_rule, 10) ELSE p_rule END
       AND (s.tenant_id = t OR s.tenant_id IS NULL) AND v.status = 'published'
       AND v.effect IN ('require_review', 'require_decision')
       AND EXISTS (SELECT FROM core.business_rule_bindings b WHERE b.version_id = v.version_id
         AND b.active AND (b.tenant_id = t OR b.scope_level = 'system'))
     ORDER BY s.tenant_id NULLS LAST, v.version DESC LIMIT 1;
  END IF;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'active gating rule'); END IF;
  RETURN r;
END $$;
