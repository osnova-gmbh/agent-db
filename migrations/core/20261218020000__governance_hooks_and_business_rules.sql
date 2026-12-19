-- Slice 3A: lifecycle governance hooks, dual-effect signal obligations, rule expiry/ablation,
-- decision receipts, adaptive audit sampling and hierarchical budget enforcement at PreLLM/PostLLM.
-- Also defines the business-rule DDL (sets, versions, bindings) that slice 3B builds on.

-- ---------------------------------------------------------------------------------------------
-- Governance rule catalog (cumulative scope lattice system -> tenant -> agent_group -> agent ->
-- agent_user). tenant_id is NULL only for system rules.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE core.governance_rules (
  rule_pk uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  rule_id text NOT NULL,
  scope_level text NOT NULL,
  scope_group_id uuid,
  scope_agent_id uuid,
  scope_user_id uuid,
  hook_points text[] NOT NULL,
  match jsonb NOT NULL DEFAULT '{}'::jsonb,
  effect text NOT NULL,
  emit_signals jsonb NOT NULL DEFAULT '[]'::jsonb,
  rationale text NOT NULL,
  is_wall boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  hit_count bigint NOT NULL DEFAULT 0,
  last_hit_at timestamptz,
  expires_at timestamptz,
  ablate_on_model_change boolean NOT NULL DEFAULT false,
  ablation_idle_days integer NOT NULL DEFAULT 30,
  created_model_id text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT governance_rules_rule_id_check CHECK (rule_id ~ '^[a-z][a-z0-9._-]{1,127}$'),
  CONSTRAINT governance_rules_scope_level_check
    CHECK (scope_level IN ('system', 'tenant', 'agent_group', 'agent', 'agent_user')),
  CONSTRAINT governance_rules_scope_shape_check CHECK (
    (scope_level = 'system' AND tenant_id IS NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NULL AND scope_user_id IS NULL)
    OR (scope_level = 'tenant' AND tenant_id IS NOT NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NULL AND scope_user_id IS NULL)
    OR (scope_level = 'agent_group' AND tenant_id IS NOT NULL
      AND scope_group_id IS NOT NULL AND scope_agent_id IS NULL AND scope_user_id IS NULL)
    OR (scope_level = 'agent' AND tenant_id IS NOT NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NOT NULL AND scope_user_id IS NULL)
    OR (scope_level = 'agent_user' AND tenant_id IS NOT NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NOT NULL AND scope_user_id IS NOT NULL)
  ),
  CONSTRAINT governance_rules_hook_points_check CHECK (
    cardinality(hook_points) >= 1
    AND hook_points <@ ARRAY['pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool']::text[]
  ),
  CONSTRAINT governance_rules_match_check CHECK (jsonb_typeof(match) = 'object'),
  CONSTRAINT governance_rules_effect_check
    CHECK (effect IN ('deny', 'require_review', 'require_decision', 'decide_and_report', 'allow', 'signal')),
  CONSTRAINT governance_rules_emit_signals_check
    CHECK (jsonb_typeof(emit_signals) = 'array' AND jsonb_array_length(emit_signals) <= 16),
  CONSTRAINT governance_rules_signal_effect_check
    CHECK (effect <> 'signal' OR jsonb_array_length(emit_signals) >= 1),
  CONSTRAINT governance_rules_rationale_check
    CHECK (char_length(rationale) BETWEEN 1 AND 2048),
  CONSTRAINT governance_rules_status_check CHECK (status IN ('trial', 'active', 'retired')),
  CONSTRAINT governance_rules_hit_count_check CHECK (hit_count >= 0),
  CONSTRAINT governance_rules_idle_days_check CHECK (ablation_idle_days BETWEEN 1 AND 3650),
  CONSTRAINT governance_rules_version_check CHECK (version >= 1),
  -- Walls (security / financial / measurement) never expire and are never ablated.
  CONSTRAINT governance_rules_wall_immunity_check
    CHECK (NOT is_wall OR (expires_at IS NULL AND NOT ablate_on_model_change))
);
CREATE UNIQUE INDEX governance_rules_identity_uidx
  ON core.governance_rules (tenant_id, rule_id) NULLS NOT DISTINCT;
CREATE INDEX governance_rules_lookup_idx
  ON core.governance_rules (tenant_id, status, scope_level)
  WHERE status <> 'retired';
CREATE INDEX governance_rules_hook_points_gin_idx
  ON core.governance_rules USING gin (hook_points);
ALTER TABLE core.governance_rules OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.governance_rules FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.governance_rules TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.governance_rules');
CREATE POLICY governance_rules_read ON core.governance_rules FOR SELECT
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY governance_rules_insert ON core.governance_rules FOR INSERT
  WITH CHECK (
    (tenant_id IS NULL AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  );
-- System rules may be updated by any tenant context ONLY for hit accounting; the guard trigger
-- below rejects every other column change unless the caller is platform scope.
CREATE POLICY governance_rules_update ON core.governance_rules FOR UPDATE
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id))
  WITH CHECK (tenant_id IS NULL OR core.tenant_visible(tenant_id));

CREATE FUNCTION core.guard_governance_rule_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.rule_pk IS DISTINCT FROM OLD.rule_pk
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.rule_id IS DISTINCT FROM OLD.rule_id
     OR NEW.scope_level IS DISTINCT FROM OLD.scope_level THEN
    RAISE EXCEPTION 'governance rule identity is immutable' USING ERRCODE = '55000';
  END IF;
  -- Walls can never be demoted, retired, or relaxed.
  IF OLD.is_wall AND (
       NEW.is_wall IS DISTINCT FROM OLD.is_wall
       OR NEW.status = 'retired'
       OR NEW.effect IS DISTINCT FROM OLD.effect
       OR NEW.expires_at IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'governance wall rules are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.tenant_id IS NULL AND core.current_scope() IS DISTINCT FROM 'platform' AND (
       NEW.effect IS DISTINCT FROM OLD.effect
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.match IS DISTINCT FROM OLD.match
       OR NEW.emit_signals IS DISTINCT FROM OLD.emit_signals
       OR NEW.hook_points IS DISTINCT FROM OLD.hook_points
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR NEW.is_wall IS DISTINCT FROM OLD.is_wall
       OR NEW.rationale IS DISTINCT FROM OLD.rationale
       OR NEW.version IS DISTINCT FROM OLD.version
     ) THEN
    RAISE EXCEPTION 'system governance rules require platform scope' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_governance_rule_update() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_governance_rule_update() FROM PUBLIC;
CREATE TRIGGER governance_rules_update_guard
  BEFORE UPDATE ON core.governance_rules
  FOR EACH ROW EXECUTE FUNCTION core.guard_governance_rule_update();

-- ---------------------------------------------------------------------------------------------
-- Governance decision receipts: predicted answer/confidence, Multi-Engine verdict receipt,
-- ML-DSA signature, human resolution and adaptive audit-sampling flag.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE core.governance_decisions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  decision_id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id text NOT NULL,
  rule_id text NOT NULL,
  hook text NOT NULL,
  agent_id uuid,
  user_id uuid,
  gate_effect text NOT NULL,
  predicted_answer jsonb,
  predicted_confidence numeric(5, 4),
  verdict_receipt jsonb,
  signature bytea,
  signature_alg text,
  human_resolution jsonb,
  resolved_by uuid,
  resolved_at timestamptz,
  audit_sampled boolean NOT NULL DEFAULT false,
  audit_miss boolean,
  wait_id uuid,
  status text NOT NULL DEFAULT 'pending',
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, decision_id),
  UNIQUE (tenant_id, request_id, rule_id),
  CONSTRAINT governance_decisions_hook_check
    CHECK (hook IN ('pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool')),
  CONSTRAINT governance_decisions_gate_check
    CHECK (gate_effect IN ('require_review', 'require_decision', 'decide_and_report', 'allow')),
  CONSTRAINT governance_decisions_confidence_check
    CHECK (predicted_confidence IS NULL OR predicted_confidence BETWEEN 0 AND 1),
  CONSTRAINT governance_decisions_verdict_check
    CHECK (verdict_receipt IS NULL OR jsonb_typeof(verdict_receipt) = 'object'),
  CONSTRAINT governance_decisions_signature_check CHECK (
    (signature IS NULL AND signature_alg IS NULL)
    OR (signature IS NOT NULL AND signature_alg IN ('ML-DSA-65', 'ML-DSA-87'))
  ),
  CONSTRAINT governance_decisions_status_check CHECK (status IN ('pending', 'resolved')),
  CONSTRAINT governance_decisions_resolution_check CHECK (
    (status = 'resolved' AND human_resolution IS NOT NULL AND resolved_at IS NOT NULL)
    OR (status = 'pending' AND human_resolution IS NULL)
  )
);
CREATE INDEX governance_decisions_pending_idx
  ON core.governance_decisions (tenant_id, created_at DESC) WHERE status = 'pending';
ALTER TABLE core.governance_decisions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.governance_decisions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.governance_decisions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.governance_decisions');
CREATE POLICY governance_decisions_isolation ON core.governance_decisions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Adaptive audit-sampling state per (tenant, rule): tighter after a miss, lighter after clean runs.
CREATE TABLE core.governance_audit_state (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  rule_id text NOT NULL,
  sample_rate_ppm integer NOT NULL DEFAULT 100000,
  min_rate_ppm integer NOT NULL DEFAULT 10000,
  max_rate_ppm integer NOT NULL DEFAULT 1000000,
  clean_streak integer NOT NULL DEFAULT 0,
  miss_count integer NOT NULL DEFAULT 0,
  last_miss_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, rule_id),
  CONSTRAINT governance_audit_state_rate_check
    CHECK (min_rate_ppm >= 0 AND max_rate_ppm <= 1000000
      AND sample_rate_ppm BETWEEN min_rate_ppm AND max_rate_ppm),
  CONSTRAINT governance_audit_state_counts_check CHECK (clean_streak >= 0 AND miss_count >= 0)
);
ALTER TABLE core.governance_audit_state OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.governance_audit_state FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.governance_audit_state TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.governance_audit_state');
CREATE POLICY governance_audit_state_isolation ON core.governance_audit_state
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Hook evaluations touch system-scope budget counters from tenant context (read + counter update).
-- Inserts and limit management remain platform-only via the baseline policy.
CREATE POLICY usage_budget_counters_system_hook_read ON core.usage_budget_counters FOR SELECT
  USING (scope_type = 'system');
CREATE POLICY usage_budget_counters_system_hook_update ON core.usage_budget_counters FOR UPDATE
  USING (scope_type = 'system')
  WITH CHECK (scope_type = 'system');

-- ---------------------------------------------------------------------------------------------
-- Business rules (DDL consumed by slice 3B).
-- ---------------------------------------------------------------------------------------------
CREATE TABLE core.business_rule_sets (
  set_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  set_key text NOT NULL,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT business_rule_sets_key_check CHECK (set_key ~ '^[a-z][a-z0-9._-]{1,127}$'),
  CONSTRAINT business_rule_sets_name_check
    CHECK (char_length(display_name) BETWEEN 1 AND 128 AND display_name = btrim(display_name))
);
CREATE UNIQUE INDEX business_rule_sets_identity_uidx
  ON core.business_rule_sets (tenant_id, set_key) NULLS NOT DISTINCT;
ALTER TABLE core.business_rule_sets OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.business_rule_sets FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.business_rule_sets TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.business_rule_sets');
CREATE POLICY business_rule_sets_read ON core.business_rule_sets FOR SELECT
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY business_rule_sets_insert ON core.business_rule_sets FOR INSERT
  WITH CHECK (
    (tenant_id IS NULL AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  );

CREATE TABLE core.business_rule_versions (
  version_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id uuid NOT NULL REFERENCES core.business_rule_sets (set_id),
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  version integer NOT NULL,
  facts_schema jsonb NOT NULL,
  rule_ast jsonb NOT NULL,
  effect text NOT NULL,
  is_wall boolean NOT NULL DEFAULT false,
  rationale text NOT NULL,
  etag text NOT NULL,
  content_sha256 bytea NOT NULL,
  status text NOT NULL DEFAULT 'published',
  published_by uuid,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (set_id, version),
  CONSTRAINT business_rule_versions_version_check CHECK (version >= 1),
  CONSTRAINT business_rule_versions_facts_schema_check
    CHECK (jsonb_typeof(facts_schema) = 'object' AND octet_length(facts_schema::text) <= 65536),
  CONSTRAINT business_rule_versions_ast_check
    CHECK (jsonb_typeof(rule_ast) = 'object' AND octet_length(rule_ast::text) <= 262144),
  CONSTRAINT business_rule_versions_effect_check
    CHECK (effect IN ('deny', 'require_review', 'require_decision', 'decide_and_report', 'allow', 'signal')),
  CONSTRAINT business_rule_versions_rationale_check CHECK (char_length(rationale) BETWEEN 1 AND 2048),
  CONSTRAINT business_rule_versions_etag_check CHECK (etag ~ '^[0-9a-f]{64}$'),
  CONSTRAINT business_rule_versions_sha256_check CHECK (octet_length(content_sha256) = 32),
  CONSTRAINT business_rule_versions_status_check CHECK (status IN ('published', 'retired'))
);
CREATE INDEX business_rule_versions_etag_idx ON core.business_rule_versions (etag);
ALTER TABLE core.business_rule_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.business_rule_versions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.business_rule_versions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.business_rule_versions');
CREATE POLICY business_rule_versions_read ON core.business_rule_versions FOR SELECT
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY business_rule_versions_insert ON core.business_rule_versions FOR INSERT
  WITH CHECK (
    (tenant_id IS NULL AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  );
CREATE POLICY business_rule_versions_update ON core.business_rule_versions FOR UPDATE
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id))
  WITH CHECK (tenant_id IS NULL OR core.tenant_visible(tenant_id));

-- Published versions are content-immutable; only status may move published -> retired
-- and wall versions can never retire.
CREATE FUNCTION core.guard_business_rule_version_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'business rule versions are immutable' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.version_id, NEW.set_id, NEW.tenant_id, NEW.version, NEW.facts_schema, NEW.rule_ast,
         NEW.effect, NEW.is_wall, NEW.rationale, NEW.etag, NEW.content_sha256)
     IS DISTINCT FROM
     ROW(OLD.version_id, OLD.set_id, OLD.tenant_id, OLD.version, OLD.facts_schema, OLD.rule_ast,
         OLD.effect, OLD.is_wall, OLD.rationale, OLD.etag, OLD.content_sha256) THEN
    RAISE EXCEPTION 'business rule version content is immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.is_wall AND NEW.status = 'retired' THEN
    RAISE EXCEPTION 'business rule wall versions cannot retire' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_business_rule_version_update() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_business_rule_version_update() FROM PUBLIC;
CREATE TRIGGER business_rule_versions_guard
  BEFORE UPDATE OR DELETE ON core.business_rule_versions
  FOR EACH ROW EXECUTE FUNCTION core.guard_business_rule_version_update();

CREATE TABLE core.business_rule_bindings (
  binding_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  version_id uuid NOT NULL REFERENCES core.business_rule_versions (version_id),
  scope_level text NOT NULL,
  scope_group_id uuid,
  scope_agent_id uuid,
  scope_user_id uuid,
  active boolean NOT NULL DEFAULT true,
  bound_by uuid,
  bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT business_rule_bindings_scope_level_check
    CHECK (scope_level IN ('system', 'tenant', 'agent_group', 'agent', 'agent_user')),
  CONSTRAINT business_rule_bindings_scope_shape_check CHECK (
    (scope_level = 'system' AND tenant_id IS NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NULL AND scope_user_id IS NULL)
    OR (scope_level = 'tenant' AND tenant_id IS NOT NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NULL AND scope_user_id IS NULL)
    OR (scope_level = 'agent_group' AND tenant_id IS NOT NULL
      AND scope_group_id IS NOT NULL AND scope_agent_id IS NULL AND scope_user_id IS NULL)
    OR (scope_level = 'agent' AND tenant_id IS NOT NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NOT NULL AND scope_user_id IS NULL)
    OR (scope_level = 'agent_user' AND tenant_id IS NOT NULL
      AND scope_group_id IS NULL AND scope_agent_id IS NOT NULL AND scope_user_id IS NOT NULL)
  )
);
CREATE INDEX business_rule_bindings_active_idx
  ON core.business_rule_bindings (tenant_id, scope_level) WHERE active;
ALTER TABLE core.business_rule_bindings OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.business_rule_bindings FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.business_rule_bindings TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.business_rule_bindings');
CREATE POLICY business_rule_bindings_read ON core.business_rule_bindings FOR SELECT
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY business_rule_bindings_insert ON core.business_rule_bindings FOR INSERT
  WITH CHECK (
    (tenant_id IS NULL AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  );
CREATE POLICY business_rule_bindings_update ON core.business_rule_bindings FOR UPDATE
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id))
  WITH CHECK (tenant_id IS NULL OR core.tenant_visible(tenant_id));

-- ---------------------------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.governance_gate_rank(p_effect text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_effect
    WHEN 'deny' THEN 5
    WHEN 'require_review' THEN 4
    WHEN 'require_decision' THEN 3
    WHEN 'decide_and_report' THEN 2
    WHEN 'allow' THEN 1
    ELSE 0
  END;
$$;
ALTER FUNCTION core.governance_gate_rank(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_gate_rank(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_gate_rank(text) TO agentdb_api, agentdb_coordinator;

-- Fact matcher: every key in p_match must equal the fact (scalar) or be one of the listed values.
CREATE FUNCTION core.governance_facts_match(p_match jsonb, p_facts jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NOT EXISTS (
    SELECT 1
      FROM jsonb_each(COALESCE(p_match, '{}'::jsonb)) AS m(key, value)
     WHERE NOT COALESCE(
       CASE
         WHEN jsonb_typeof(m.value) = 'array'
           THEN m.value @> jsonb_build_array(COALESCE(p_facts, '{}'::jsonb) -> m.key)
         ELSE COALESCE(p_facts, '{}'::jsonb) -> m.key = m.value
       END,
       false
     )
  );
$$;
ALTER FUNCTION core.governance_facts_match(jsonb, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_facts_match(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_facts_match(jsonb, jsonb) TO agentdb_api, agentdb_coordinator;

-- Idempotent signal emission: returns the signal id, existing or new, plus whether it was new.
CREATE FUNCTION core.emit_governance_signal(
  p_tenant_id uuid,
  p_type_key text,
  p_source_identity text,
  p_severity text,
  p_recoverability text,
  p_planes text[],
  p_visibility text,
  p_code text,
  p_request_id text,
  p_rule_id text,
  p_fingerprint jsonb,
  p_details jsonb,
  p_evidence jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_id uuid;
  v_hash bytea := sha256(convert_to('agentdb.governance-signal.v1' || chr(31) || p_source_identity, 'UTF8'));
  v_new boolean := true;
BEGIN
  INSERT INTO core.signals (
    tenant_id, source_identity, signal_type_key, severity, recoverability, consumer_planes,
    visibility_tier, request_id, rule_id, config_fingerprint, source_evidence,
    normalized_code, details, provenance, output_hash
  ) VALUES (
    p_tenant_id, p_source_identity, p_type_key, p_severity, p_recoverability, p_planes,
    p_visibility, p_request_id, p_rule_id, COALESCE(p_fingerprint, '{}'::jsonb),
    COALESCE(p_evidence, '{}'::jsonb), p_code, COALESCE(p_details, '{}'::jsonb),
    jsonb_build_object('producer', 'agentdb.governance-hooks'), v_hash
  )
  ON CONFLICT DO NOTHING
  RETURNING signal_id INTO v_id;
  IF v_id IS NULL THEN
    v_new := false;
    SELECT signal_id INTO v_id
      FROM core.signals
     WHERE tenant_id = p_tenant_id AND source_identity = p_source_identity
     ORDER BY recorded_at DESC
     LIMIT 1;
  END IF;
  RETURN jsonb_build_object(
    'signalId', v_id, 'typeKey', p_type_key, 'ruleId', p_rule_id,
    'sourceIdentity', p_source_identity, 'deduplicated', NOT v_new
  );
END;
$$;
ALTER FUNCTION core.emit_governance_signal(uuid, text, text, text, text, text[], text, text, text, text, jsonb, jsonb, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.emit_governance_signal(uuid, text, text, text, text, text[], text, text, text, text, jsonb, jsonb, jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.emit_governance_signal(uuid, text, text, text, text, text[], text, text, text, text, jsonb, jsonb, jsonb)
  TO agentdb_api, agentdb_coordinator;

-- Effective audit-sampling rate (ppm) for a rule; defaults to 10%.
CREATE FUNCTION core.governance_audit_rate(p_tenant_id uuid, p_rule_id text)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (SELECT sample_rate_ppm FROM core.governance_audit_state
      WHERE tenant_id = p_tenant_id AND rule_id = p_rule_id),
    100000
  );
$$;
ALTER FUNCTION core.governance_audit_rate(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_audit_rate(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_audit_rate(uuid, text) TO agentdb_api, agentdb_coordinator;

-- Deterministic sampling decision from (request, rule) so replays agree.
CREATE FUNCTION core.governance_audit_hit(p_request_id text, p_rule_id text, p_rate_ppm integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_rate_ppm >= 1000000 OR (
    p_rate_ppm > 0 AND
    (('x' || substr(encode(sha256(convert_to(p_request_id || chr(31) || p_rule_id, 'UTF8')), 'hex'), 1, 8))::bit(32)::bigint
      % 1000000) < p_rate_ppm
  );
$$;
ALTER FUNCTION core.governance_audit_hit(text, text, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_audit_hit(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_audit_hit(text, text, integer) TO agentdb_api, agentdb_coordinator;

-- Expired / unused / model-changed rule notices. Walls are immune. Idempotent per rule and day.
CREATE FUNCTION core.scan_governance_ablation(
  p_tenant_id uuid,
  p_model_id text,
  p_request_id text,
  p_fingerprint jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_rule core.governance_rules%ROWTYPE;
  v_reason text;
  v_out jsonb := '[]'::jsonb;
  v_sig jsonb;
BEGIN
  FOR v_rule IN
    SELECT *
      FROM core.governance_rules r
     WHERE r.status <> 'retired'
       AND NOT r.is_wall
       AND (r.tenant_id IS NULL OR r.tenant_id = p_tenant_id)
       AND (
         (r.expires_at IS NOT NULL AND r.expires_at <= clock_timestamp())
         OR (r.ablate_on_model_change AND p_model_id IS NOT NULL
             AND r.created_model_id IS DISTINCT FROM p_model_id)
         OR COALESCE(r.last_hit_at, r.created_at)
              <= clock_timestamp() - make_interval(days => r.ablation_idle_days)
       )
     ORDER BY r.rule_id
     LIMIT 25
  LOOP
    v_reason := CASE
      WHEN v_rule.expires_at IS NOT NULL AND v_rule.expires_at <= clock_timestamp() THEN 'expired'
      WHEN v_rule.ablate_on_model_change AND p_model_id IS NOT NULL
           AND v_rule.created_model_id IS DISTINCT FROM p_model_id THEN 'model_changed'
      ELSE 'unused'
    END;
    v_sig := core.emit_governance_signal(
      p_tenant_id, 'policy.ablation_candidate',
      format('ablation:%s:%s:%s:%s', COALESCE(v_rule.tenant_id::text, 'system'), v_rule.rule_id,
             v_reason, to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYYMMDD')),
      'low', 'agent_replan', ARRAY['policy_audit', 'learning'], 'owner_audit',
      'POLICY_ABLATION_CANDIDATE', p_request_id, v_rule.rule_id, p_fingerprint,
      jsonb_build_object('reason', v_reason, 'status', v_rule.status, 'hitCount', v_rule.hit_count,
                         'lastHitAt', v_rule.last_hit_at, 'expiresAt', v_rule.expires_at),
      '{}'::jsonb
    );
    v_out := v_out || jsonb_build_array(v_sig || jsonb_build_object('reason', v_reason));
  END LOOP;
  RETURN v_out;
END;
$$;
ALTER FUNCTION core.scan_governance_ablation(uuid, text, text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.scan_governance_ablation(uuid, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.scan_governance_ablation(uuid, text, text, jsonb)
  TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Hierarchical budget enforcement (agent, agent_group, tenant, system) in one lock order.
-- p_mode: 'reserve' (PreLLM) checks all counters first and mutates none when any would overflow;
-- 'settle' (PostLLM) converts the reservation into actual usage.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.governance_hook_budget(
  p_mode text,
  p_tenant_id uuid,
  p_agent_id uuid,
  p_group_ids uuid[],
  p_currency text,
  p_tokens bigint,
  p_cost_micros bigint,
  p_actual_tokens bigint,
  p_actual_cost_micros bigint,
  p_request_id text,
  p_fingerprint jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_counters core.usage_budget_counters[];
  v_c core.usage_budget_counters;
  v_next_tokens bigint;
  v_next_cost bigint;
  v_token_pct numeric;
  v_cost_pct numeric;
  v_pct numeric;
  v_tier smallint;
  v_elapsed numeric;
  v_forecast numeric;
  v_exceeded jsonb := NULL;
  v_scopes jsonb := '[]'::jsonb;
  v_signals jsonb := '[]'::jsonb;
  v_sig jsonb;
  v_reason text;
BEGIN
  IF p_tokens < 0 OR p_cost_micros < 0 OR p_actual_tokens < 0 OR p_actual_cost_micros < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'negative budget usage');
  END IF;

  SELECT array_agg(c ORDER BY CASE c.scope_type
                                WHEN 'system' THEN 1 WHEN 'tenant' THEN 2
                                WHEN 'agent_group' THEN 3 ELSE 4 END, c.counter_id)
    INTO v_counters
    FROM (
      SELECT *
        FROM core.usage_budget_counters u
       WHERE u.currency = p_currency
         AND u.window_start <= v_now AND u.window_end > v_now
         AND (
           (u.scope_type = 'system' AND u.tenant_id IS NULL)
           OR (u.scope_type = 'tenant' AND u.tenant_id = p_tenant_id)
           OR (u.scope_type = 'agent_group' AND u.tenant_id = p_tenant_id
               AND u.scope_id = ANY (p_group_ids))
           OR (u.scope_type = 'agent' AND u.tenant_id = p_tenant_id AND u.scope_id = p_agent_id)
         )
       ORDER BY CASE u.scope_type WHEN 'system' THEN 1 WHEN 'tenant' THEN 2
                  WHEN 'agent_group' THEN 3 ELSE 4 END, u.counter_id
         FOR UPDATE
    ) c;

  IF v_counters IS NULL THEN
    RETURN jsonb_build_object('allowed', true, 'counters', '[]'::jsonb, 'signals', '[]'::jsonb);
  END IF;

  IF p_mode = 'reserve' THEN
    FOREACH v_c IN ARRAY v_counters LOOP
      v_next_tokens := v_c.tokens_used + v_c.tokens_reserved + p_tokens;
      v_next_cost := v_c.cost_used_micros + v_c.cost_reserved_micros + p_cost_micros;
      IF (v_c.token_limit IS NOT NULL AND v_next_tokens > v_c.token_limit)
         OR (v_c.cost_limit_micros IS NOT NULL AND v_next_cost > v_c.cost_limit_micros) THEN
        v_exceeded := jsonb_build_object(
          'scopeType', v_c.scope_type, 'counterId', v_c.counter_id,
          'tokensCommitted', v_c.tokens_used + v_c.tokens_reserved, 'tokenLimit', v_c.token_limit,
          'costCommittedMicros', v_c.cost_used_micros + v_c.cost_reserved_micros,
          'costLimitMicros', v_c.cost_limit_micros
        );
        EXIT;
      END IF;
    END LOOP;
    IF v_exceeded IS NOT NULL THEN
      RETURN jsonb_build_object(
        'allowed', false, 'reason', 'budget_exceeded', 'exceeded', v_exceeded,
        'counters', '[]'::jsonb, 'signals', '[]'::jsonb
      );
    END IF;
  END IF;

  FOREACH v_c IN ARRAY v_counters LOOP
    IF p_mode = 'reserve' THEN
      UPDATE core.usage_budget_counters
         SET tokens_reserved = tokens_reserved + p_tokens,
             cost_reserved_micros = cost_reserved_micros + p_cost_micros,
             updated_at = clock_timestamp()
       WHERE counter_id = v_c.counter_id
       RETURNING * INTO v_c;
    ELSE
      UPDATE core.usage_budget_counters
         SET tokens_reserved = GREATEST(0, tokens_reserved - p_tokens),
             tokens_used = tokens_used + p_actual_tokens,
             cost_reserved_micros = GREATEST(0, cost_reserved_micros - p_cost_micros),
             cost_used_micros = cost_used_micros + p_actual_cost_micros,
             updated_at = clock_timestamp()
       WHERE counter_id = v_c.counter_id
       RETURNING * INTO v_c;
    END IF;

    v_next_tokens := v_c.tokens_used + v_c.tokens_reserved;
    v_next_cost := v_c.cost_used_micros + v_c.cost_reserved_micros;
    v_token_pct := CASE WHEN v_c.token_limit > 0 THEN v_next_tokens * 100.0 / v_c.token_limit ELSE 0 END;
    v_cost_pct := CASE WHEN v_c.cost_limit_micros > 0 THEN v_next_cost * 100.0 / v_c.cost_limit_micros ELSE 0 END;
    v_pct := GREATEST(v_token_pct, v_cost_pct);
    v_tier := CASE WHEN v_pct >= 95 THEN 95 WHEN v_pct >= 85 THEN 85 WHEN v_pct >= 70 THEN 70 ELSE 0 END;
    v_elapsed := GREATEST(0.000001,
      EXTRACT(EPOCH FROM (v_now - v_c.window_start))
        / EXTRACT(EPOCH FROM (v_c.window_end - v_c.window_start)));
    v_scopes := v_scopes || jsonb_build_array(jsonb_build_object(
      'scopeType', v_c.scope_type, 'counterId', v_c.counter_id, 'utilizationPct', round(v_pct, 2),
      'tokensCommitted', v_next_tokens, 'tokenLimit', v_c.token_limit,
      'costCommittedMicros', v_next_cost, 'costLimitMicros', v_c.cost_limit_micros,
      'pacingTier', v_tier
    ));

    -- Tier crossing (70 / 85 / 95): emitted once per tier per counter window.
    IF v_tier > v_c.pacing_watermark_pct THEN
      UPDATE core.usage_budget_counters
         SET pacing_watermark_pct = v_tier, last_pacing_signal_at = clock_timestamp()
       WHERE counter_id = v_c.counter_id;
      v_sig := core.emit_governance_signal(
        p_tenant_id, 'budget.pacing_tight',
        format('budget:tight:%s:%s', v_c.counter_id, v_tier),
        CASE WHEN v_tier >= 95 THEN 'high' ELSE 'medium' END, 'agent_replan',
        ARRAY['controller', 'performance'], 'orchestrator', 'BUDGET_PACING_TIGHT',
        p_request_id, NULL, p_fingerprint,
        jsonb_build_object('scopeType', v_c.scope_type, 'tier', v_tier,
                           'utilizationPct', round(v_pct, 2), 'reason', 'threshold'),
        jsonb_build_object('counterId', v_c.counter_id)
      );
      v_signals := v_signals || jsonb_build_array(v_sig);
    ELSIF v_tier = 0 AND v_elapsed >= 0.1 AND v_pct > 0
          AND (v_pct / v_elapsed) > 100 THEN
      -- Reset-forecast overshoot: linear burn projection exceeds the limit before window end.
      v_sig := core.emit_governance_signal(
        p_tenant_id, 'budget.pacing_tight',
        format('budget:tight:forecast:%s', v_c.counter_id),
        'medium', 'agent_replan', ARRAY['controller', 'performance'], 'orchestrator',
        'BUDGET_PACING_TIGHT', p_request_id, NULL, p_fingerprint,
        jsonb_build_object('scopeType', v_c.scope_type, 'reason', 'forecast_overshoot',
                           'utilizationPct', round(v_pct, 2),
                           'forecastPct', round(v_pct / v_elapsed, 2)),
        jsonb_build_object('counterId', v_c.counter_id)
      );
      v_signals := v_signals || jsonb_build_array(v_sig);
    END IF;

    -- Pre-reset slack: window >= 90% elapsed with <= 50% utilization.
    IF v_elapsed >= 0.9 AND v_pct <= 50 AND (v_c.token_limit IS NOT NULL OR v_c.cost_limit_micros IS NOT NULL) THEN
      v_sig := core.emit_governance_signal(
        p_tenant_id, 'budget.pacing_slack',
        format('budget:slack:%s', v_c.counter_id),
        'low', 'automatic_retry', ARRAY['performance', 'learning'], 'orchestrator',
        'BUDGET_PACING_SLACK', p_request_id, NULL, p_fingerprint,
        jsonb_build_object('scopeType', v_c.scope_type, 'utilizationPct', round(v_pct, 2),
                           'windowEnd', v_c.window_end),
        jsonb_build_object('counterId', v_c.counter_id)
      );
      v_signals := v_signals || jsonb_build_array(v_sig);
    END IF;
  END LOOP;

  v_reason := NULL;
  RETURN jsonb_build_object('allowed', true, 'counters', v_scopes, 'signals', v_signals);
END;
$$;
ALTER FUNCTION core.governance_hook_budget(text, uuid, uuid, uuid[], text, bigint, bigint, bigint, bigint, text, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_hook_budget(text, uuid, uuid, uuid[], text, bigint, bigint, bigint, bigint, text, jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_hook_budget(text, uuid, uuid, uuid[], text, bigint, bigint, bigint, bigint, text, jsonb)
  TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Main hook evaluator: primary gate (deny > require_review > require_decision >
-- decide_and_report > allow) AND unioned effect='signal' obligations, emitted atomically.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.evaluate_governance_hook(p_hook text, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_request text := p_input ->> 'requestId';
  v_agent uuid := NULLIF(p_input ->> 'agentId', '')::uuid;
  v_user uuid := NULLIF(p_input ->> 'userId', '')::uuid;
  v_groups uuid[] := COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_input -> 'groupIds', '[]'::jsonb))::uuid),
    ARRAY[]::uuid[]);
  v_facts jsonb := COALESCE(p_input -> 'facts', '{}'::jsonb);
  v_model text := p_input #>> '{fingerprint,modelId}';
  v_rules core.governance_rules[];
  v_rule core.governance_rules;
  v_gate text := 'allow';
  v_gate_rule text;
  v_gate_scope text;
  v_fingerprint jsonb;
  v_matched jsonb := '[]'::jsonb;
  v_signals jsonb := '[]'::jsonb;
  v_decisions jsonb := '[]'::jsonb;
  v_sig jsonb;
  v_elem jsonb;
  v_type text;
  v_code text;
  v_rate integer;
  v_sampled boolean;
  v_decision_id uuid;
  v_budget jsonb := NULL;
  v_budget_outcome jsonb := NULL;
  v_currency text := COALESCE(p_input #>> '{usage,currency}', 'EUR');
  v_tokens bigint := COALESCE((p_input #>> '{usage,tokens}')::bigint, 0);
  v_cost bigint := COALESCE((p_input #>> '{usage,costMicros}')::bigint, 0);
  v_actual_tokens bigint := COALESCE((p_input #>> '{usage,actualTokens}')::bigint, 0);
  v_actual_cost bigint := COALESCE((p_input #>> '{usage,actualCostMicros}')::bigint, 0);
  v_ablation jsonb := '[]'::jsonb;
  v_policy_digest text;
  v_idx integer := 0;
BEGIN
  IF p_hook NOT IN ('pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool') THEN
    PERFORM core.fail_closed('validation_failed', 'unknown governance hook');
  END IF;
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;
  IF v_request IS NULL OR char_length(v_request) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'requestId required');
  END IF;

  -- 1. Cumulative lattice: every applicable scope level contributes.
  SELECT array_agg(r ORDER BY core.governance_gate_rank(r.effect) DESC,
                              CASE r.scope_level WHEN 'agent_user' THEN 1 WHEN 'agent' THEN 2
                                WHEN 'agent_group' THEN 3 WHEN 'tenant' THEN 4 ELSE 5 END,
                              r.rule_id)
    INTO v_rules
    FROM core.governance_rules r
   WHERE r.status IN ('trial', 'active')
     AND (r.expires_at IS NULL OR r.expires_at > clock_timestamp())
     AND p_hook = ANY (r.hook_points)
     AND (
       r.scope_level = 'system'
       OR (r.scope_level = 'tenant' AND r.tenant_id = v_tenant)
       OR (r.scope_level = 'agent_group' AND r.tenant_id = v_tenant AND r.scope_group_id = ANY (v_groups))
       OR (r.scope_level = 'agent' AND r.tenant_id = v_tenant AND r.scope_agent_id = v_agent)
       OR (r.scope_level = 'agent_user' AND r.tenant_id = v_tenant
           AND r.scope_agent_id = v_agent AND r.scope_user_id = v_user)
     )
     AND core.governance_facts_match(r.match, v_facts);

  SELECT encode(sha256(convert_to(COALESCE(string_agg(x.rule_id || '@' || x.version, ',' ORDER BY x.rule_id), ''), 'UTF8')), 'hex')
    INTO v_policy_digest
    FROM unnest(COALESCE(v_rules, ARRAY[]::core.governance_rules[])) AS x;

  v_fingerprint := jsonb_strip_nulls(jsonb_build_object(
    'policy_set_digest', v_policy_digest,
    'hook_spec_digest', encode(sha256(convert_to('agentdb.governance-hook.v1:' || p_hook, 'UTF8')), 'hex'),
    'agent_version_id', p_input #>> '{fingerprint,agentVersionId}',
    'model_id', v_model,
    'prompt_digest', p_input #>> '{fingerprint,promptDigest}'
  ));

  -- 2. Primary gate + signal obligations.
  IF v_rules IS NOT NULL THEN
    FOREACH v_rule IN ARRAY v_rules LOOP
      UPDATE core.governance_rules
         SET hit_count = hit_count + 1, last_hit_at = clock_timestamp()
       WHERE rule_pk = v_rule.rule_pk;

      v_matched := v_matched || jsonb_build_array(jsonb_build_object(
        'ruleId', v_rule.rule_id, 'scopeLevel', v_rule.scope_level, 'status', v_rule.status,
        'effect', v_rule.effect, 'isWall', v_rule.is_wall));

      IF v_rule.status = 'trial' THEN
        v_sig := core.emit_governance_signal(
          v_tenant, 'policy.shadow_hit',
          format('hook:%s:%s:%s:policy.shadow_hit', p_hook, v_request, v_rule.rule_id),
          'low', 'automatic_retry', ARRAY['policy_audit', 'learning'], 'owner_audit',
          'POLICY_SHADOW_HIT', v_request, v_rule.rule_id, v_fingerprint,
          jsonb_build_object('hook', p_hook, 'wouldEffect', v_rule.effect,
                             'scopeLevel', v_rule.scope_level),
          '{}'::jsonb);
        v_signals := v_signals || jsonb_build_array(v_sig);
        CONTINUE;
      END IF;

      IF core.governance_gate_rank(v_rule.effect) > core.governance_gate_rank(v_gate) THEN
        v_gate := v_rule.effect;
        v_gate_rule := v_rule.rule_id;
        v_gate_scope := v_rule.scope_level;
      END IF;

      FOR v_elem IN SELECT value FROM jsonb_array_elements(v_rule.emit_signals) LOOP
        v_type := COALESCE(v_elem ->> 'typeKey', 'policy.shadow_hit');
        v_code := COALESCE(v_elem ->> 'normalizedCode', upper(replace(v_type, '.', '_')));
        v_sig := core.emit_governance_signal(
          v_tenant, v_type,
          format('hook:%s:%s:%s:%s', p_hook, v_request, v_rule.rule_id, v_type),
          COALESCE(v_elem ->> 'severity', 'low'),
          COALESCE(v_elem ->> 'recoverability', 'agent_replan'),
          COALESCE(ARRAY(SELECT jsonb_array_elements_text(v_elem -> 'consumerPlanes')),
                   ARRAY['controller']),
          COALESCE(v_elem ->> 'visibilityTier', 'orchestrator'),
          v_code, v_request, v_rule.rule_id, v_fingerprint,
          jsonb_build_object('hook', p_hook, 'effect', v_rule.effect,
                             'scopeLevel', v_rule.scope_level),
          '{}'::jsonb);
        v_signals := v_signals || jsonb_build_array(v_sig);
      END LOOP;

      -- Silent decisions: receipts + adaptive audit sampling.
      IF v_rule.effect IN ('decide_and_report', 'require_decision', 'require_review') THEN
        v_sampled := false;
        IF v_rule.effect = 'decide_and_report' THEN
          v_rate := core.governance_audit_rate(v_tenant, v_rule.rule_id);
          v_sampled := core.governance_audit_hit(v_request, v_rule.rule_id, v_rate);
        END IF;
        INSERT INTO core.governance_decisions (
          tenant_id, request_id, rule_id, hook, agent_id, user_id, gate_effect, audit_sampled,
          config_fingerprint
        ) VALUES (
          v_tenant, v_request, v_rule.rule_id, p_hook, v_agent, v_user, v_rule.effect,
          v_sampled, v_fingerprint
        )
        ON CONFLICT (tenant_id, request_id, rule_id) DO NOTHING
        RETURNING decision_id INTO v_decision_id;
        IF v_decision_id IS NULL THEN
          SELECT decision_id, audit_sampled INTO v_decision_id, v_sampled
            FROM core.governance_decisions
           WHERE tenant_id = v_tenant AND request_id = v_request AND rule_id = v_rule.rule_id;
        END IF;
        v_decisions := v_decisions || jsonb_build_array(jsonb_build_object(
          'decisionId', v_decision_id, 'ruleId', v_rule.rule_id, 'effect', v_rule.effect,
          'auditSampled', v_sampled));
        IF v_sampled THEN
          v_sig := core.emit_governance_signal(
            v_tenant, 'decision.audit_sample',
            format('hook:%s:%s:%s:decision.audit_sample', p_hook, v_request, v_rule.rule_id),
            'low', 'requires_operator', ARRAY['policy_audit'], 'owner_audit',
            'DECISION_AUDIT_SAMPLE', v_request, v_rule.rule_id, v_fingerprint,
            jsonb_build_object('decisionId', v_decision_id, 'sampleRatePpm', v_rate),
            '{}'::jsonb);
          v_signals := v_signals || jsonb_build_array(v_sig);
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 3. Budgets at PreLLM / PostLLM.
  IF p_hook IN ('pre-llm', 'post-llm') AND v_gate <> 'deny' THEN
    v_budget := core.governance_hook_budget(
      CASE WHEN p_hook = 'pre-llm' THEN 'reserve' ELSE 'settle' END,
      v_tenant, v_agent, v_groups, v_currency, v_tokens, v_cost, v_actual_tokens, v_actual_cost,
      v_request, v_fingerprint);
    IF NOT (v_budget ->> 'allowed')::boolean THEN
      v_gate := 'deny';
      v_gate_rule := 'budget_exceeded';
      v_gate_scope := v_budget #>> '{exceeded,scopeType}';
    END IF;
    v_signals := v_signals || COALESCE(v_budget -> 'signals', '[]'::jsonb);
  END IF;

  -- 4. Expiry / unused / model-change ablation notices (once per rule and day).
  IF p_hook IN ('pre-agent') THEN
    v_ablation := core.scan_governance_ablation(v_tenant, v_model, v_request, v_fingerprint);
    v_signals := v_signals || v_ablation;
  END IF;

  RETURN jsonb_build_object(
    'hook', p_hook,
    'requestId', v_request,
    'outcome', v_gate,
    'winningRuleId', v_gate_rule,
    'winningScope', v_gate_scope,
    'reason', CASE WHEN v_gate_rule = 'budget_exceeded' THEN 'budget_exceeded' ELSE NULL END,
    'matchedRules', v_matched,
    'signals', v_signals,
    'decisions', v_decisions,
    'budget', v_budget,
    'configFingerprint', v_fingerprint
  );
END;
$$;
ALTER FUNCTION core.evaluate_governance_hook(text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_governance_hook(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.evaluate_governance_hook(text, jsonb) TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Decisions endpoint: prediction, verdict receipt or human resolution; emits calibration/audit
-- signals, adapts the audit-sampling rate, and satisfies the linked human wait.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.record_governance_decision(p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_row core.governance_decisions%ROWTYPE;
  v_request text := p_input ->> 'requestId';
  v_rule text := p_input ->> 'ruleId';
  v_decision uuid := NULLIF(p_input ->> 'decisionId', '')::uuid;
  v_resolution jsonb := p_input -> 'humanResolution';
  v_signals jsonb := '[]'::jsonb;
  v_sig jsonb;
  v_match boolean;
  v_miss boolean := false;
  v_state core.governance_audit_state%ROWTYPE;
  v_new_rate integer;
  v_wait uuid := NULLIF(p_input ->> 'waitId', '')::uuid;
  v_wait_satisfied boolean := false;
  v_sigbytes bytea := CASE WHEN p_input ? 'signatureHex' THEN decode(p_input ->> 'signatureHex', 'hex') END;
BEGIN
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;

  IF v_decision IS NOT NULL THEN
    SELECT * INTO v_row FROM core.governance_decisions
     WHERE tenant_id = v_tenant AND decision_id = v_decision FOR UPDATE;
  ELSE
    SELECT * INTO v_row FROM core.governance_decisions
     WHERE tenant_id = v_tenant AND request_id = v_request AND rule_id = v_rule FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    IF v_request IS NULL OR v_rule IS NULL THEN
      PERFORM core.fail_closed('not_found', 'governance decision');
    END IF;
    INSERT INTO core.governance_decisions (
      tenant_id, request_id, rule_id, hook, gate_effect, config_fingerprint
    ) VALUES (
      v_tenant, v_request, v_rule, COALESCE(p_input ->> 'hook', 'post-agent'),
      COALESCE(p_input ->> 'gateEffect', 'require_decision'),
      COALESCE(p_input -> 'configFingerprint', '{}'::jsonb)
    ) RETURNING * INTO v_row;
  END IF;

  IF v_row.status = 'resolved' AND v_resolution IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'decision already resolved');
  END IF;

  UPDATE core.governance_decisions
     SET predicted_answer = COALESCE(p_input -> 'predictedAnswer', predicted_answer),
         predicted_confidence = COALESCE((p_input ->> 'predictedConfidence')::numeric, predicted_confidence),
         verdict_receipt = COALESCE(p_input -> 'verdictReceipt', verdict_receipt),
         signature = COALESCE(v_sigbytes, signature),
         signature_alg = COALESCE(p_input ->> 'signatureAlg', signature_alg),
         wait_id = COALESCE(v_wait, wait_id),
         updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND decision_id = v_row.decision_id
   RETURNING * INTO v_row;

  IF v_resolution IS NOT NULL THEN
    v_match := v_row.predicted_answer IS NOT NULL
               AND v_row.predicted_answer = v_resolution -> 'answer';
    v_miss := v_row.audit_sampled AND v_row.predicted_answer IS NOT NULL AND NOT v_match;
    UPDATE core.governance_decisions
       SET human_resolution = v_resolution,
           resolved_by = COALESCE(core.current_principal_id(), resolved_by),
           resolved_at = clock_timestamp(),
           status = 'resolved',
           audit_miss = CASE WHEN v_row.audit_sampled THEN v_miss END,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_tenant AND decision_id = v_row.decision_id
     RETURNING * INTO v_row;

    v_sig := core.emit_governance_signal(
      v_tenant, 'decision.calibration',
      format('decision:calibration:%s', v_row.decision_id),
      CASE WHEN v_match THEN 'low' ELSE 'medium' END, 'agent_replan',
      ARRAY['policy_audit', 'learning'], 'owner_audit', 'DECISION_CALIBRATION',
      v_row.request_id, v_row.rule_id, v_row.config_fingerprint,
      jsonb_build_object('decisionId', v_row.decision_id, 'match', COALESCE(v_match, false),
                         'predictedConfidence', v_row.predicted_confidence),
      '{}'::jsonb);
    v_signals := v_signals || jsonb_build_array(v_sig);

    -- Adaptive audit sampling: tighter after a miss, lighter after a clean streak of 10.
    IF v_row.audit_sampled THEN
      INSERT INTO core.governance_audit_state (tenant_id, rule_id)
      VALUES (v_tenant, v_row.rule_id)
      ON CONFLICT (tenant_id, rule_id) DO NOTHING;
      SELECT * INTO v_state FROM core.governance_audit_state
       WHERE tenant_id = v_tenant AND rule_id = v_row.rule_id FOR UPDATE;
      IF v_miss THEN
        v_new_rate := LEAST(v_state.max_rate_ppm, GREATEST(v_state.sample_rate_ppm * 2, v_state.min_rate_ppm));
        UPDATE core.governance_audit_state
           SET sample_rate_ppm = v_new_rate, clean_streak = 0, miss_count = miss_count + 1,
               last_miss_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE tenant_id = v_tenant AND rule_id = v_row.rule_id;
        v_sig := core.emit_governance_signal(
          v_tenant, 'decision.audit_sample',
          format('decision:audit_miss:%s', v_row.decision_id),
          'high', 'requires_operator', ARRAY['policy_audit'], 'owner_audit',
          'DECISION_AUDIT_MISS', v_row.request_id, v_row.rule_id, v_row.config_fingerprint,
          jsonb_build_object('decisionId', v_row.decision_id, 'auditMiss', true,
                             'sampleRatePpm', v_new_rate),
          '{}'::jsonb);
        v_signals := v_signals || jsonb_build_array(v_sig);
      ELSE
        v_new_rate := v_state.sample_rate_ppm;
        IF v_state.clean_streak + 1 >= 10 THEN
          v_new_rate := GREATEST(v_state.min_rate_ppm, v_state.sample_rate_ppm / 2);
        END IF;
        UPDATE core.governance_audit_state
           SET sample_rate_ppm = v_new_rate,
               clean_streak = CASE WHEN v_state.clean_streak + 1 >= 10 THEN 0 ELSE v_state.clean_streak + 1 END,
               updated_at = clock_timestamp()
         WHERE tenant_id = v_tenant AND rule_id = v_row.rule_id;
      END IF;
    END IF;

    -- Satisfy the linked human wait.
    IF v_row.wait_id IS NOT NULL THEN
      UPDATE core.waits
         SET status = 'satisfied', satisfied_at = clock_timestamp(),
             satisfied_by_signal_id = (v_sig ->> 'signalId')::uuid
       WHERE tenant_id = v_tenant AND wait_id = v_row.wait_id AND status = 'waiting'
         AND wait_kind IN ('human_decision', 'action_review');
      v_wait_satisfied := FOUND;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'decisionId', v_row.decision_id, 'requestId', v_row.request_id, 'ruleId', v_row.rule_id,
    'status', v_row.status, 'auditSampled', v_row.audit_sampled, 'auditMiss', v_row.audit_miss,
    'waitSatisfied', v_wait_satisfied, 'signals', v_signals,
    'sampleRatePpm', core.governance_audit_rate(v_tenant, v_row.rule_id)
  );
END;
$$;
ALTER FUNCTION core.record_governance_decision(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_governance_decision(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_governance_decision(jsonb) TO agentdb_api, agentdb_coordinator;
