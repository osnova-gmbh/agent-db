SET LOCAL check_function_bodies = off;

-- Slice 3A: lifecycle governance hooks, dual-effect signal obligations, rule expiry/ablation,
-- decision receipts, adaptive audit sampling and hierarchical budget enforcement at PreLLM/PostLLM.
-- Also defines the business-rule DDL (sets, versions, bindings) that slice 3B builds on.
-- Slice 3E (universal policy in the four planes, CONTEXT 3.3) adds, at the end of this file:
-- generic enforcement points with fail-closed complete-set coverage, review and evidence
-- obligations, core.governance_may_release_action, policy_set_digest stamping and the
-- active-set ETag, policy.coverage_gap signals and the coverage read, idempotent hook
-- outcomes on (tenant, request_id, enforcement_point, subject_id), and typed settings rule
-- sets in the settings.<key> namespace. Nothing here is domain specific.

-- ---------------------------------------------------------------------------------------------
-- Shape validators used by CHECK constraints below (defined first: CHECK expressions resolve
-- their functions at CREATE TABLE time).
-- ---------------------------------------------------------------------------------------------
-- Generic enforcement point keys: action.<provider>.<operation>, tool.<name>, llm.call,
-- agent.run, checkpoint[.<name>]. No domain is built in.
CREATE FUNCTION core.governance_enforcement_points_valid(p_points text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_points IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM unnest(p_points) AS p(point)
     WHERE p.point IS NULL
        OR char_length(p.point) > 160
        OR p.point !~ '^(action\.[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_.-]*|tool\.[a-z0-9][a-z0-9_.-]*|llm\.call|agent\.run|checkpoint(\.[a-z0-9][a-z0-9_.-]*)?)$'
  );
$$;
ALTER FUNCTION core.governance_enforcement_points_valid(text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_enforcement_points_valid(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_enforcement_points_valid(text[]) TO agentdb_api, agentdb_coordinator;

-- Obligations: {review: {eligible: {principals: [uuid], groups: [uuid], capabilities: [text]},
-- exclude_actor: boolean}, evidence: [{kind: text, artifact_required: boolean}]}.
CREATE FUNCTION core.governance_obligations_valid(p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_typeof(p) = 'object'
     AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('review', 'evidence'))
     AND (NOT p ? 'review' OR (
       jsonb_typeof(p -> 'review') = 'object'
       AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p -> 'review') k
                        WHERE k NOT IN ('eligible', 'exclude_actor'))
       AND jsonb_typeof(p #> '{review,eligible}') = 'object'
       AND NOT EXISTS (SELECT 1 FROM jsonb_each(p #> '{review,eligible}') e
                        WHERE e.key NOT IN ('principals', 'groups', 'capabilities')
                           OR jsonb_typeof(e.value) <> 'array'
                           OR jsonb_array_length(e.value) > 64)
       AND EXISTS (SELECT 1 FROM jsonb_each(p #> '{review,eligible}') e
                    WHERE jsonb_array_length(e.value) > 0)
       AND COALESCE(jsonb_typeof(p #> '{review,exclude_actor}'), 'boolean') = 'boolean'
     ))
     AND (NOT p ? 'evidence' OR (
       jsonb_typeof(p -> 'evidence') = 'array'
       AND jsonb_array_length(p -> 'evidence') BETWEEN 1 AND 16
       AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(p -> 'evidence') e(value)
          WHERE jsonb_typeof(e.value) <> 'object'
             OR jsonb_typeof(e.value -> 'kind') IS DISTINCT FROM 'string'
             OR (e.value ->> 'kind') !~ '^[a-z][a-z0-9._-]{0,63}$'
             OR COALESCE(jsonb_typeof(e.value -> 'artifact_required'), 'boolean') <> 'boolean'
             OR EXISTS (SELECT 1 FROM jsonb_object_keys(e.value) k
                         WHERE k NOT IN ('kind', 'artifact_required'))
       )
     ));
$$;
ALTER FUNCTION core.governance_obligations_valid(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_obligations_valid(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_obligations_valid(jsonb) TO agentdb_api, agentdb_coordinator;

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
  -- Generic enforcement points this rule covers (empty: every call of its hook points, which
  -- never counts as coverage). Obligations: {review: {eligible, exclude_actor}, evidence: [...]}.
  enforcement_points text[] NOT NULL DEFAULT '{}'::text[],
  obligations jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT governance_rules_enforcement_points_check CHECK (
    cardinality(enforcement_points) <= 32
    AND core.governance_enforcement_points_valid(enforcement_points)
  ),
  CONSTRAINT governance_rules_obligations_check CHECK (core.governance_obligations_valid(obligations)),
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
    AND hook_points <@ ARRAY['pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool',
                             'checkpoint']::text[]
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
       OR NEW.enforcement_points IS DISTINCT FROM OLD.enforcement_points
       OR NEW.obligations IS DISTINCT FROM OLD.obligations
     ) THEN
    RAISE EXCEPTION 'system governance rules require platform scope' USING ERRCODE = '42501';
  END IF;
  -- Tenant rules: hit accounting is free, every content change needs governance.publish.
  IF OLD.tenant_id IS NOT NULL AND (
       NEW.effect IS DISTINCT FROM OLD.effect
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.match IS DISTINCT FROM OLD.match
       OR NEW.emit_signals IS DISTINCT FROM OLD.emit_signals
       OR NEW.hook_points IS DISTINCT FROM OLD.hook_points
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR NEW.is_wall IS DISTINCT FROM OLD.is_wall
       OR NEW.rationale IS DISTINCT FROM OLD.rationale
       OR NEW.version IS DISTINCT FROM OLD.version
       OR NEW.enforcement_points IS DISTINCT FROM OLD.enforcement_points
       OR NEW.obligations IS DISTINCT FROM OLD.obligations
     ) AND NOT core.governance_may_publish(OLD.tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'governance.publish required');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_governance_rule_update() OWNER TO agentdb_owner;
-- (core.governance_may_publish is SECURITY DEFINER; the guard itself runs as the caller.)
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
  -- Four-plane identity of the decision: generic enforcement point, the subject it gates
  -- (an action id, a deploy id, ...), the acting principal and the obligations copied from
  -- the rule at decision time. Evidence: finalized, content-addressed artifacts it cites.
  enforcement_point text,
  subject_id uuid,
  actor_id uuid,
  obligations jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_artifact_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  policy_set_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, decision_id),
  CONSTRAINT governance_decisions_identity_key
    UNIQUE NULLS NOT DISTINCT (tenant_id, request_id, enforcement_point, subject_id, rule_id),
  CONSTRAINT governance_decisions_point_check CHECK (
    enforcement_point IS NULL OR core.governance_enforcement_points_valid(ARRAY[enforcement_point])
  ),
  CONSTRAINT governance_decisions_obligations_check CHECK (core.governance_obligations_valid(obligations)),
  CONSTRAINT governance_decisions_digest_check
    CHECK (policy_set_digest IS NULL OR policy_set_digest ~ '^[0-9a-f]{64}$'),
  CONSTRAINT governance_decisions_hook_check
    CHECK (hook IN ('pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool',
                    'checkpoint')),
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
CREATE INDEX governance_decisions_subject_idx
  ON core.governance_decisions (tenant_id, subject_id) WHERE subject_id IS NOT NULL;
CREATE INDEX governance_decisions_point_idx
  ON core.governance_decisions (tenant_id, enforcement_point) WHERE enforcement_point IS NOT NULL;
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
  -- Rule plane at a generic enforcement point (NULL: evaluated only by explicit rule
  -- evaluation, e.g. settings.<key> sets) and the obligations its gate carries.
  enforcement_point text,
  obligations jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (set_id, version),
  CONSTRAINT business_rule_versions_point_check CHECK (
    enforcement_point IS NULL OR core.governance_enforcement_points_valid(ARRAY[enforcement_point])
  ),
  CONSTRAINT business_rule_versions_obligations_check CHECK (core.governance_obligations_valid(obligations)),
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
    -- Tenant offboarding (CONTEXT 3.5) deletes as agentdb_owner for the tenant being deleted.
    IF current_user = 'agentdb_owner' AND core.tenant_purge_allows(OLD.tenant_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'business rule versions are immutable' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.version_id, NEW.set_id, NEW.tenant_id, NEW.version, NEW.facts_schema, NEW.rule_ast,
         NEW.effect, NEW.is_wall, NEW.rationale, NEW.etag, NEW.content_sha256,
         NEW.enforcement_point, NEW.obligations)
     IS DISTINCT FROM
     ROW(OLD.version_id, OLD.set_id, OLD.tenant_id, OLD.version, OLD.facts_schema, OLD.rule_ast,
         OLD.effect, OLD.is_wall, OLD.rationale, OLD.etag, OLD.content_sha256,
         OLD.enforcement_point, OLD.obligations) THEN
    RAISE EXCEPTION 'business rule version content is immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.is_wall AND NEW.status = 'retired' THEN
    RAISE EXCEPTION 'business rule wall versions cannot retire' USING ERRCODE = '55000';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT core.governance_may_publish(OLD.tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'governance.publish required');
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

-- =============================================================================================
-- Slice 3E: universal policy in the four planes (CONTEXT 3.3). Hook plane: core.governance_rules.
-- Rule plane: core.business_rule_sets/_versions/_bindings. Decision plane:
-- core.governance_decisions and core.governance_outcomes. Signal plane: core.signals.
-- =============================================================================================

INSERT INTO core.signal_types (type_key, display_name) VALUES
  ('policy.coverage_gap', 'Enforcement point evaluated without a covering rule set')
ON CONFLICT (type_key) DO NOTHING;
INSERT INTO core.signal_type_versions (type_key, type_version, contract) VALUES
  ('policy.coverage_gap', 1,
   '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"high","defaultRecoverability":"requires_operator","consumerPlanes":["policy_audit","learning"]}'::jsonb)
ON CONFLICT DO NOTHING;

-- Publish authority: platform scope (system rows), or a principal of the row's tenant holding an
-- active governance.publish capability grant.
CREATE FUNCTION core.governance_may_publish(p_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT core.current_scope() = 'platform'
      OR (
        p_tenant IS NOT NULL
        AND p_tenant = core.current_tenant_id()
        AND EXISTS (
          SELECT 1
            FROM core.capability_grants g
            JOIN core.principals p ON p.principal_id = g.principal_id AND p.status = 'active'
           WHERE g.tenant_id = p_tenant
             AND g.principal_id = core.current_principal_id()
             AND g.capability = 'governance.publish'
             AND g.revoked_at IS NULL
        )
      );
$$;
ALTER FUNCTION core.governance_may_publish(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_may_publish(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_may_publish(uuid) TO agentdb_api, agentdb_coordinator;

-- Facts typing against a facts_schema ({field: {type, values?}}). Returns NULL when the facts
-- conform, otherwise the first violation. p_require_all: every schema field must be present.
CREATE FUNCTION core.governance_facts_type_error(p_schema jsonb, p_facts jsonb, p_require_all boolean)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    (SELECT format('unknown fact %s', f.key)
       FROM jsonb_each(COALESCE(p_facts, '{}'::jsonb)) f
      WHERE NOT COALESCE(p_schema, '{}'::jsonb) ? f.key
      ORDER BY f.key LIMIT 1),
    (SELECT format('fact %s must be %s', s.key, s.value ->> 'type')
       FROM jsonb_each(COALESCE(p_schema, '{}'::jsonb)) s
       LEFT JOIN LATERAL (SELECT COALESCE(p_facts, '{}'::jsonb) -> s.key AS v) x ON true
      WHERE (x.v IS NULL AND p_require_all)
         OR (x.v IS NOT NULL AND NOT CASE s.value ->> 'type'
               WHEN 'integer' THEN (jsonb_typeof(x.v) = 'number' AND (x.v #>> '{}') ~ '^-?\d+$')
                                 OR (jsonb_typeof(x.v) = 'string' AND (x.v #>> '{}') ~ '^-?\d{1,20}$')
               WHEN 'integer_cents' THEN (jsonb_typeof(x.v) = 'number' AND (x.v #>> '{}') ~ '^-?\d+$')
                                 OR (jsonb_typeof(x.v) = 'string' AND (x.v #>> '{}') ~ '^-?\d{1,20}$')
               WHEN 'decimal' THEN jsonb_typeof(x.v) = 'number'
                                 OR (jsonb_typeof(x.v) = 'string' AND (x.v #>> '{}') ~ '^-?\d{1,20}(\.\d{1,18})?$')
               WHEN 'boolean' THEN jsonb_typeof(x.v) = 'boolean'
               WHEN 'string' THEN jsonb_typeof(x.v) = 'string' AND char_length(x.v #>> '{}') <= 256
               WHEN 'enum' THEN jsonb_typeof(x.v) = 'string'
                                AND COALESCE(s.value -> 'values', '[]'::jsonb) @> jsonb_build_array(x.v)
               ELSE false
             END)
      ORDER BY s.key LIMIT 1)
  );
$$;
ALTER FUNCTION core.governance_facts_type_error(jsonb, jsonb, boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_facts_type_error(jsonb, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_facts_type_error(jsonb, jsonb, boolean)
  TO agentdb_api, agentdb_coordinator;

-- One comparison of the business-rule AST (eq/neq/in/lt/lte/gt/gte/prefix). Numbers and decimal
-- strings compare exactly as numeric; everything else compares as JSON / text.
CREATE FUNCTION core.business_rule_compare(p_op text, p_fact jsonb, p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_num_re constant text := '^-?\d{1,20}(\.\d{1,18})?$';
  v_fact_num numeric;
  v_val_num numeric;
  v_item jsonb;
BEGIN
  IF p_fact IS NULL OR jsonb_typeof(p_fact) = 'null' THEN
    RETURN false;
  END IF;
  IF p_op = 'in' THEN
    IF jsonb_typeof(p_value) <> 'array' THEN RETURN false; END IF;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_value) LOOP
      IF core.business_rule_compare('eq', p_fact, v_item) THEN RETURN true; END IF;
    END LOOP;
    RETURN false;
  END IF;
  IF p_op = 'prefix' THEN
    RETURN jsonb_typeof(p_fact) = 'string' AND jsonb_typeof(p_value) = 'string'
       AND left(p_fact #>> '{}', char_length(p_value #>> '{}')) = p_value #>> '{}';
  END IF;
  IF jsonb_typeof(p_fact) IN ('number', 'string') AND (p_fact #>> '{}') ~ v_num_re
     AND jsonb_typeof(p_value) IN ('number', 'string') AND (p_value #>> '{}') ~ v_num_re THEN
    v_fact_num := (p_fact #>> '{}')::numeric;
    v_val_num := (p_value #>> '{}')::numeric;
    RETURN CASE p_op
      WHEN 'eq' THEN v_fact_num = v_val_num
      WHEN 'neq' THEN v_fact_num <> v_val_num
      WHEN 'lt' THEN v_fact_num < v_val_num
      WHEN 'lte' THEN v_fact_num <= v_val_num
      WHEN 'gt' THEN v_fact_num > v_val_num
      WHEN 'gte' THEN v_fact_num >= v_val_num
      ELSE false END;
  END IF;
  RETURN CASE p_op
    WHEN 'eq' THEN p_fact = p_value
    WHEN 'neq' THEN p_fact <> p_value
    ELSE false END;
END;
$$;
ALTER FUNCTION core.business_rule_compare(text, jsonb, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.business_rule_compare(text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.business_rule_compare(text, jsonb, jsonb) TO agentdb_api, agentdb_coordinator;

-- Fact lookup: a flat dotted key wins, otherwise the nested path.
CREATE FUNCTION core.business_rule_fact(p_facts jsonb, p_field text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(p_facts -> p_field, p_facts #> string_to_array(p_field, '.'));
$$;
ALTER FUNCTION core.business_rule_fact(jsonb, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.business_rule_fact(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.business_rule_fact(jsonb, text) TO agentdb_api, agentdb_coordinator;

-- Predicate node: {all: [...]} | {any: [...]} | {not: node} | {op, field, value}. Depth <= 8.
CREATE FUNCTION core.business_rule_node_matches(p_node jsonb, p_facts jsonb, p_depth integer DEFAULT 1)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_child jsonb;
BEGIN
  IF p_depth > 8 OR jsonb_typeof(p_node) <> 'object' THEN
    RETURN false;
  END IF;
  IF p_node ? 'all' THEN
    FOR v_child IN SELECT value FROM jsonb_array_elements(p_node -> 'all') LOOP
      IF NOT core.business_rule_node_matches(v_child, p_facts, p_depth + 1) THEN RETURN false; END IF;
    END LOOP;
    RETURN true;
  ELSIF p_node ? 'any' THEN
    FOR v_child IN SELECT value FROM jsonb_array_elements(p_node -> 'any') LOOP
      IF core.business_rule_node_matches(v_child, p_facts, p_depth + 1) THEN RETURN true; END IF;
    END LOOP;
    RETURN false;
  ELSIF p_node ? 'not' THEN
    RETURN NOT core.business_rule_node_matches(p_node -> 'not', p_facts, p_depth + 1);
  END IF;
  RETURN core.business_rule_compare(
    p_node ->> 'op', core.business_rule_fact(p_facts, p_node ->> 'field'), p_node -> 'value');
END;
$$;
ALTER FUNCTION core.business_rule_node_matches(jsonb, jsonb, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.business_rule_node_matches(jsonb, jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.business_rule_node_matches(jsonb, jsonb, integer)
  TO agentdb_api, agentdb_coordinator;

-- Whole definition: NULL = no hit; otherwise the gate it yields (the version effect for a
-- predicate hit or an outcome-less table row; the row outcome for a decision table).
CREATE FUNCTION core.business_rule_outcome(p_ast jsonb, p_effect text, p_facts jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_row jsonb;
  v_cell record;
  v_hit boolean;
BEGIN
  IF p_ast ->> 'kind' = 'predicate' THEN
    RETURN CASE WHEN core.business_rule_node_matches(p_ast -> 'when', p_facts) THEN p_effect END;
  ELSIF p_ast ->> 'kind' = 'decision_table' THEN
    FOR v_row IN SELECT value FROM jsonb_array_elements(p_ast -> 'rows') LOOP
      v_hit := true;
      FOR v_cell IN SELECT key, value FROM jsonb_each(v_row -> 'when') LOOP
        IF jsonb_typeof(v_cell.value) = 'object' THEN
          v_hit := core.business_rule_compare(
            (SELECT k FROM jsonb_object_keys(v_cell.value) k LIMIT 1),
            core.business_rule_fact(p_facts, v_cell.key),
            (SELECT value FROM jsonb_each(v_cell.value) LIMIT 1));
        ELSE
          v_hit := core.business_rule_compare('eq', core.business_rule_fact(p_facts, v_cell.key), v_cell.value);
        END IF;
        EXIT WHEN NOT v_hit;
      END LOOP;
      IF v_hit THEN
        RETURN COALESCE(v_row ->> 'outcome', p_effect);
      END IF;
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
ALTER FUNCTION core.business_rule_outcome(jsonb, text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.business_rule_outcome(jsonb, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.business_rule_outcome(jsonb, text, jsonb) TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Declared enforcement points: typed facts and the fail-closed coverage requirement. A tenant
-- declaration of a point refines the system one.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE core.governance_enforcement_points (
  point_pk uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  enforcement_point text NOT NULL,
  requires_coverage boolean NOT NULL DEFAULT true,
  facts_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
  description text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT governance_enforcement_points_key_check
    CHECK (core.governance_enforcement_points_valid(ARRAY[enforcement_point])),
  CONSTRAINT governance_enforcement_points_schema_check
    CHECK (jsonb_typeof(facts_schema) = 'object' AND octet_length(facts_schema::text) <= 65536),
  CONSTRAINT governance_enforcement_points_description_check
    CHECK (description IS NULL OR char_length(description) BETWEEN 1 AND 1024)
);
CREATE UNIQUE INDEX governance_enforcement_points_identity_uidx
  ON core.governance_enforcement_points (tenant_id, enforcement_point) NULLS NOT DISTINCT;
ALTER TABLE core.governance_enforcement_points OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.governance_enforcement_points FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.governance_enforcement_points TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.governance_enforcement_points');
CREATE POLICY governance_enforcement_points_read ON core.governance_enforcement_points FOR SELECT
  USING (tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY governance_enforcement_points_insert ON core.governance_enforcement_points FOR INSERT
  WITH CHECK (
    (tenant_id IS NULL AND core.current_scope() = 'platform')
    OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id))
  );
CREATE POLICY governance_enforcement_points_update ON core.governance_enforcement_points FOR UPDATE
  USING ((tenant_id IS NULL AND core.current_scope() = 'platform')
         OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id)))
  WITH CHECK ((tenant_id IS NULL AND core.current_scope() = 'platform')
              OR (tenant_id IS NOT NULL AND core.tenant_visible(tenant_id)));

-- Idempotent hook outcomes: a retry with the same (tenant, request, point, subject) returns the
-- original decision, whatever the policy set has become since. Immutable once written.
CREATE TABLE core.governance_outcomes (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  outcome_id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id text NOT NULL,
  enforcement_point text NOT NULL,
  subject_id uuid,
  hook text NOT NULL,
  outcome text NOT NULL,
  winning_rule_id text,
  actor_id uuid,
  policy_set_digest text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, outcome_id),
  CONSTRAINT governance_outcomes_identity_key
    UNIQUE NULLS NOT DISTINCT (tenant_id, request_id, enforcement_point, subject_id),
  CONSTRAINT governance_outcomes_point_check
    CHECK (core.governance_enforcement_points_valid(ARRAY[enforcement_point])),
  CONSTRAINT governance_outcomes_hook_check
    CHECK (hook IN ('pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool', 'checkpoint')),
  CONSTRAINT governance_outcomes_outcome_check
    CHECK (outcome IN ('deny', 'require_review', 'require_decision', 'decide_and_report', 'allow')),
  CONSTRAINT governance_outcomes_digest_check CHECK (policy_set_digest ~ '^[0-9a-f]{64}$'),
  CONSTRAINT governance_outcomes_result_check CHECK (jsonb_typeof(result) = 'object')
);
CREATE INDEX governance_outcomes_point_idx
  ON core.governance_outcomes (tenant_id, enforcement_point, created_at DESC);
CREATE INDEX governance_outcomes_subject_idx
  ON core.governance_outcomes (tenant_id, subject_id) WHERE subject_id IS NOT NULL;
ALTER TABLE core.governance_outcomes OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.governance_outcomes FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.governance_outcomes TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.governance_outcomes');
CREATE POLICY governance_outcomes_isolation ON core.governance_outcomes
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Publish guard for every plane's authority rows. Business-rule versions in the settings.<key>
-- namespace are typed values: {kind: 'settings', values: {...}} checked against facts_schema.
CREATE FUNCTION core.guard_governance_publish()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_set_key text;
  v_set_tenant uuid;
  v_error text;
BEGIN
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'business_rule_bindings' THEN
    IF ROW(NEW.binding_id, NEW.tenant_id, NEW.version_id, NEW.scope_level, NEW.scope_group_id,
           NEW.scope_agent_id, NEW.scope_user_id)
       IS DISTINCT FROM
       ROW(OLD.binding_id, OLD.tenant_id, OLD.version_id, OLD.scope_level, OLD.scope_group_id,
           OLD.scope_agent_id, OLD.scope_user_id) THEN
      RAISE EXCEPTION 'business rule binding identity is immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'governance_enforcement_points' THEN
    IF NEW.point_pk IS DISTINCT FROM OLD.point_pk OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.enforcement_point IS DISTINCT FROM OLD.enforcement_point THEN
      RAISE EXCEPTION 'enforcement point identity is immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF NOT core.governance_may_publish(NEW.tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'governance.publish required');
  END IF;
  IF TG_TABLE_NAME = 'business_rule_versions' THEN
    SELECT set_key, tenant_id INTO v_set_key, v_set_tenant
      FROM core.business_rule_sets WHERE set_id = NEW.set_id;
    IF v_set_tenant IS DISTINCT FROM NEW.tenant_id THEN
      PERFORM core.fail_closed('validation_failed', 'rule version tenant differs from its set');
    END IF;
    IF v_set_key LIKE 'settings.%' THEN
      IF NEW.rule_ast ->> 'kind' IS DISTINCT FROM 'settings'
         OR jsonb_typeof(NEW.rule_ast -> 'values') IS DISTINCT FROM 'object'
         OR EXISTS (SELECT 1 FROM jsonb_object_keys(NEW.rule_ast) k WHERE k NOT IN ('kind', 'values'))
         OR NEW.effect <> 'allow' OR NEW.enforcement_point IS NOT NULL
         OR NEW.obligations <> '{}'::jsonb THEN
        PERFORM core.fail_closed('validation_failed',
          'settings rule sets carry {kind: settings, values} with effect allow');
      END IF;
      v_error := core.governance_facts_type_error(NEW.facts_schema, NEW.rule_ast -> 'values', true);
      IF v_error IS NOT NULL THEN
        PERFORM core.fail_closed('validation_failed', 'settings value: ' || v_error);
      END IF;
    ELSIF NEW.rule_ast ->> 'kind' = 'settings' THEN
      PERFORM core.fail_closed('validation_failed', 'settings values belong in the settings.<key> namespace');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_governance_publish() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_governance_publish() FROM PUBLIC;
CREATE TRIGGER governance_rules_publish_guard
  BEFORE INSERT ON core.governance_rules
  FOR EACH ROW EXECUTE FUNCTION core.guard_governance_publish();
CREATE TRIGGER business_rule_sets_publish_guard
  BEFORE INSERT ON core.business_rule_sets
  FOR EACH ROW EXECUTE FUNCTION core.guard_governance_publish();
CREATE TRIGGER business_rule_versions_publish_guard
  BEFORE INSERT ON core.business_rule_versions
  FOR EACH ROW EXECUTE FUNCTION core.guard_governance_publish();
CREATE TRIGGER business_rule_bindings_publish_guard
  BEFORE INSERT OR UPDATE ON core.business_rule_bindings
  FOR EACH ROW EXECUTE FUNCTION core.guard_governance_publish();
CREATE TRIGGER governance_enforcement_points_publish_guard
  BEFORE INSERT OR UPDATE ON core.governance_enforcement_points
  FOR EACH ROW EXECUTE FUNCTION core.guard_governance_publish();

-- ---------------------------------------------------------------------------------------------
-- Complete-set resolution. The host resolves the whole active set for a scope and (optionally)
-- an enforcement point; callers never pick policies. covers = the item names the point.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.governance_active_set(
  p_tenant uuid,
  p_point text,
  p_agent uuid,
  p_user uuid,
  p_groups uuid[]
)
RETURNS TABLE (
  plane text,
  item_key text,
  rule_pk uuid,
  version_id uuid,
  binding_id uuid,
  scope_level text,
  status text,
  effect text,
  covers boolean,
  digest_part text
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT 'hook', r.rule_id, r.rule_pk, NULL::uuid, NULL::uuid, r.scope_level, r.status, r.effect,
         p_point IS NOT NULL AND p_point = ANY (r.enforcement_points) AND r.status = 'active'
           AND r.effect <> 'signal',
         format('hook:%s:%s@%s:%s:%s:%s', COALESCE(r.tenant_id::text, 'system'), r.rule_id, r.version,
                r.status, r.effect, array_to_string(r.hook_points, '+'))
    FROM core.governance_rules r
   WHERE r.status IN ('trial', 'active')
     AND (r.expires_at IS NULL OR r.expires_at > clock_timestamp())
     AND (CASE WHEN p_point IS NULL THEN true
               ELSE cardinality(r.enforcement_points) = 0 OR p_point = ANY (r.enforcement_points) END)
     AND (
       r.scope_level = 'system'
       OR (r.scope_level = 'tenant' AND r.tenant_id = p_tenant)
       OR (r.scope_level = 'agent_group' AND r.tenant_id = p_tenant
           AND r.scope_group_id = ANY (COALESCE(p_groups, ARRAY[]::uuid[])))
       OR (r.scope_level = 'agent' AND r.tenant_id = p_tenant AND r.scope_agent_id = p_agent)
       OR (r.scope_level = 'agent_user' AND r.tenant_id = p_tenant
           AND r.scope_agent_id = p_agent AND r.scope_user_id = p_user)
     )
  UNION ALL
  SELECT 'rule', s.set_key, NULL::uuid, v.version_id, b.binding_id, b.scope_level, v.status, v.effect,
         p_point IS NOT NULL AND v.enforcement_point = p_point AND v.effect <> 'signal',
         format('rule:%s:%s@%s:%s:%s', COALESCE(s.tenant_id::text, 'system'), s.set_key, v.version,
                v.etag, b.binding_id)
    FROM core.business_rule_bindings b
    JOIN core.business_rule_versions v ON v.version_id = b.version_id
    JOIN core.business_rule_sets s ON s.set_id = v.set_id
   WHERE b.active
     AND v.status = 'published'
     AND (p_point IS NULL OR v.enforcement_point = p_point)
     AND (
       b.scope_level = 'system'
       OR (b.scope_level = 'tenant' AND b.tenant_id = p_tenant)
       OR (b.scope_level = 'agent_group' AND b.tenant_id = p_tenant
           AND b.scope_group_id = ANY (COALESCE(p_groups, ARRAY[]::uuid[])))
       OR (b.scope_level = 'agent' AND b.tenant_id = p_tenant AND b.scope_agent_id = p_agent)
       OR (b.scope_level = 'agent_user' AND b.tenant_id = p_tenant
           AND b.scope_agent_id = p_agent AND b.scope_user_id = p_user)
     );
$$;
ALTER FUNCTION core.governance_active_set(uuid, text, uuid, uuid, uuid[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_active_set(uuid, text, uuid, uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_active_set(uuid, text, uuid, uuid, uuid[])
  TO agentdb_api, agentdb_coordinator;

-- policy_set_digest: SHA-256 (hex) of the resolved active set. Stamped on hook outcomes,
-- decisions and signals (config_fingerprint.policy_set_digest), callable by admission to stamp
-- runs and attempts, and served as the ETag of the active rules read.
CREATE FUNCTION core.governance_policy_set_digest(
  p_tenant uuid,
  p_point text,
  p_agent uuid,
  p_user uuid,
  p_groups uuid[]
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT encode(sha256(convert_to(
           'agentdb.policy-set.v1' || chr(10) || COALESCE(p_point, '*') || chr(10)
           || COALESCE(string_agg(a.digest_part, chr(10) ORDER BY a.digest_part), ''),
           'UTF8')), 'hex')
    FROM core.governance_active_set(p_tenant, p_point, p_agent, p_user, p_groups) a;
$$;
ALTER FUNCTION core.governance_policy_set_digest(uuid, text, uuid, uuid, uuid[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_policy_set_digest(uuid, text, uuid, uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_policy_set_digest(uuid, text, uuid, uuid, uuid[])
  TO agentdb_api, agentdb_coordinator;

-- Reviewer eligibility: active principal, not an actor when exclude_actor (default true), and
-- named directly, an active member of a named group, or holding an active grant of a named
-- capability (delegation is a binding of the eligible set: grant the capability, optionally
-- scoped to {"enforcementPoint": ...}; revoking the grant ends the delegation).
CREATE FUNCTION core.governance_principal_eligible(
  p_tenant uuid,
  p_review jsonb,
  p_point text,
  p_principal uuid,
  p_actors uuid[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT p_principal IS NOT NULL
     AND jsonb_typeof(p_review) = 'object'
     AND NOT (COALESCE((p_review ->> 'exclude_actor')::boolean, true)
              AND p_principal = ANY (COALESCE(p_actors, ARRAY[]::uuid[])))
     AND EXISTS (SELECT 1 FROM core.principals p WHERE p.principal_id = p_principal AND p.status = 'active')
     AND (
       COALESCE(p_review #> '{eligible,principals}', '[]'::jsonb) @> to_jsonb(ARRAY[p_principal::text])
       OR EXISTS (
         SELECT 1 FROM core.agent_group_members m
          WHERE m.tenant_id = p_tenant AND m.principal_id = p_principal AND m.revoked_at IS NULL
            AND COALESCE(p_review #> '{eligible,groups}', '[]'::jsonb) @> to_jsonb(ARRAY[m.group_id::text]))
       OR EXISTS (
         SELECT 1 FROM core.capability_grants g
          WHERE g.tenant_id = p_tenant AND g.principal_id = p_principal AND g.revoked_at IS NULL
            AND COALESCE(p_review #> '{eligible,capabilities}', '[]'::jsonb) @> to_jsonb(ARRAY[g.capability])
            AND (NOT g.scope ? 'enforcementPoint' OR g.scope ->> 'enforcementPoint' = p_point))
     );
$$;
ALTER FUNCTION core.governance_principal_eligible(uuid, jsonb, text, uuid, uuid[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_principal_eligible(uuid, jsonb, text, uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_principal_eligible(uuid, jsonb, text, uuid, uuid[])
  TO agentdb_api, agentdb_coordinator;

-- Evidence obligations: NULL when every required kind is cited by a finalized, content-addressed
-- artifact of the tenant (artifacts.metadata.kind), otherwise the first unmet kind or bad id.
CREATE FUNCTION core.governance_evidence_error(p_tenant uuid, p_obligations jsonb, p_artifacts uuid[])
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT COALESCE(
    (SELECT format('artifact %s is not a finalized artifact of the tenant', a.id)
       FROM unnest(COALESCE(p_artifacts, ARRAY[]::uuid[])) a(id)
      WHERE NOT EXISTS (
        SELECT 1 FROM core.artifacts x
         WHERE x.tenant_id = p_tenant AND x.artifact_id = a.id AND x.status = 'finalized'
           AND octet_length(x.content_sha256) = 32)
      LIMIT 1),
    (SELECT format('evidence %s required', e.value ->> 'kind')
       FROM jsonb_array_elements(COALESCE(p_obligations -> 'evidence', '[]'::jsonb)) e(value)
      WHERE COALESCE((e.value ->> 'artifact_required')::boolean, true)
        AND NOT EXISTS (
          SELECT 1 FROM core.artifacts x
           WHERE x.tenant_id = p_tenant AND x.artifact_id = ANY (COALESCE(p_artifacts, ARRAY[]::uuid[]))
             AND x.status = 'finalized' AND x.metadata ->> 'kind' = e.value ->> 'kind')
      LIMIT 1)
  );
$$;
ALTER FUNCTION core.governance_evidence_error(uuid, jsonb, uuid[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_evidence_error(uuid, jsonb, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_evidence_error(uuid, jsonb, uuid[]) TO agentdb_api, agentdb_coordinator;

-- Receipt for one gating hit (hook rule or rule set): decide_and_report audit sampling included.
CREATE FUNCTION core.governance_gate_receipt(
  p_tenant uuid, p_hook text, p_request text, p_point text, p_subject uuid, p_actor uuid,
  p_agent uuid, p_user uuid, p_rule_id text, p_effect text, p_obligations jsonb,
  p_digest text, p_fingerprint jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_sampled boolean := false;
  v_rate integer;
  v_decision uuid;
  v_sig jsonb;
BEGIN
  IF p_effect = 'decide_and_report' THEN
    v_rate := core.governance_audit_rate(p_tenant, p_rule_id);
    v_sampled := core.governance_audit_hit(p_request, p_rule_id, v_rate);
  END IF;
  INSERT INTO core.governance_decisions (
    tenant_id, request_id, rule_id, hook, agent_id, user_id, gate_effect, audit_sampled,
    config_fingerprint, enforcement_point, subject_id, actor_id, obligations, policy_set_digest
  ) VALUES (
    p_tenant, p_request, p_rule_id, p_hook, p_agent, p_user, p_effect, v_sampled,
    p_fingerprint, p_point, p_subject, p_actor, COALESCE(p_obligations, '{}'::jsonb), p_digest
  )
  ON CONFLICT ON CONSTRAINT governance_decisions_identity_key DO NOTHING
  RETURNING decision_id INTO v_decision;
  IF v_decision IS NULL THEN
    SELECT decision_id, audit_sampled INTO v_decision, v_sampled
      FROM core.governance_decisions
     WHERE tenant_id = p_tenant AND request_id = p_request AND rule_id = p_rule_id
       AND enforcement_point IS NOT DISTINCT FROM p_point AND subject_id IS NOT DISTINCT FROM p_subject;
  END IF;
  IF v_sampled THEN
    v_sig := core.emit_governance_signal(
      p_tenant, 'decision.audit_sample',
      format('hook:%s:%s:%s:decision.audit_sample', p_hook, p_request, p_rule_id),
      'low', 'requires_operator', ARRAY['policy_audit'], 'owner_audit',
      'DECISION_AUDIT_SAMPLE', p_request, p_rule_id, p_fingerprint,
      jsonb_build_object('decisionId', v_decision, 'sampleRatePpm', v_rate), '{}'::jsonb);
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'decisionId', v_decision, 'ruleId', p_rule_id, 'effect', p_effect, 'auditSampled', v_sampled,
    'obligations', NULLIF(COALESCE(p_obligations, '{}'::jsonb), '{}'::jsonb), 'signal', v_sig));
END;
$$;
ALTER FUNCTION core.governance_gate_receipt(uuid, text, text, text, uuid, uuid, uuid, uuid, text, text, jsonb, text, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_gate_receipt(uuid, text, text, text, uuid, uuid, uuid, uuid, text, text, jsonb, text, jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_gate_receipt(uuid, text, text, text, uuid, uuid, uuid, uuid, text, text, jsonb, text, jsonb)
  TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Main hook evaluator (pre/post agent, llm, tool and checkpoint). Primary gate
-- deny > require_review > require_decision > decide_and_report > allow over the complete active
-- set of both planes, unioned effect='signal' obligations, fail-closed coverage for declared
-- enforcement points, idempotent outcomes, policy_set_digest on everything it writes.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.evaluate_governance_hook(p_hook text, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_request text := p_input ->> 'requestId';
  v_point text := NULLIF(p_input ->> 'enforcementPoint', '');
  v_subject uuid := NULLIF(p_input ->> 'subjectId', '')::uuid;
  v_agent uuid := NULLIF(p_input ->> 'agentId', '')::uuid;
  v_user uuid := NULLIF(p_input ->> 'userId', '')::uuid;
  v_actor uuid := COALESCE(NULLIF(p_input ->> 'actorId', '')::uuid, core.current_principal_id());
  v_groups uuid[] := COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_input -> 'groupIds', '[]'::jsonb))::uuid),
    ARRAY[]::uuid[]);
  v_facts jsonb := COALESCE(p_input -> 'facts', '{}'::jsonb);
  v_model text := p_input #>> '{fingerprint,modelId}';
  v_rules core.governance_rules[];
  v_rule core.governance_rules;
  v_set record;
  v_hit text;
  v_gate text := 'allow';
  v_gate_rule text;
  v_gate_scope text;
  v_gate_obligations jsonb;
  v_reason text;
  v_fingerprint jsonb;
  v_matched jsonb := '[]'::jsonb;
  v_signals jsonb := '[]'::jsonb;
  v_decisions jsonb := '[]'::jsonb;
  v_receipt jsonb;
  v_sig jsonb;
  v_elem jsonb;
  v_type text;
  v_code text;
  v_budget jsonb := NULL;
  v_currency text := COALESCE(p_input #>> '{usage,currency}', 'EUR');
  v_tokens bigint := COALESCE((p_input #>> '{usage,tokens}')::bigint, 0);
  v_cost bigint := COALESCE((p_input #>> '{usage,costMicros}')::bigint, 0);
  v_actual_tokens bigint := COALESCE((p_input #>> '{usage,actualTokens}')::bigint, 0);
  v_actual_cost bigint := COALESCE((p_input #>> '{usage,actualCostMicros}')::bigint, 0);
  v_policy_digest text;
  v_declared core.governance_enforcement_points%ROWTYPE;
  v_covered boolean := false;
  v_type_error text;
  v_existing jsonb;
  v_result jsonb;
BEGIN
  IF p_hook NOT IN ('pre-agent', 'post-agent', 'pre-llm', 'post-llm', 'pre-tool', 'post-tool', 'checkpoint') THEN
    PERFORM core.fail_closed('validation_failed', 'unknown governance hook');
  END IF;
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;
  IF v_request IS NULL OR char_length(v_request) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'requestId required');
  END IF;
  IF v_point IS NOT NULL AND NOT core.governance_enforcement_points_valid(ARRAY[v_point]) THEN
    PERFORM core.fail_closed('validation_failed', 'unknown enforcement point shape');
  END IF;
  IF jsonb_typeof(v_facts) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'facts must be an object');
  END IF;

  -- 0. A retry of the same (tenant, request, point, subject) returns the original decision.
  IF v_point IS NOT NULL THEN
    SELECT o.result INTO v_existing
      FROM core.governance_outcomes o
     WHERE o.tenant_id = v_tenant AND o.request_id = v_request
       AND o.enforcement_point = v_point AND o.subject_id IS NOT DISTINCT FROM v_subject;
    IF FOUND THEN
      RETURN v_existing || jsonb_build_object('replayed', true);
    END IF;

    -- Facts are typed by the point's facts_schema (tenant declaration refines system).
    SELECT * INTO v_declared
      FROM core.governance_enforcement_points d
     WHERE d.enforcement_point = v_point AND (d.tenant_id IS NULL OR d.tenant_id = v_tenant)
     ORDER BY d.tenant_id NULLS LAST
     LIMIT 1;
    IF FOUND AND v_declared.facts_schema <> '{}'::jsonb THEN
      v_type_error := core.governance_facts_type_error(v_declared.facts_schema, v_facts, false);
      IF v_type_error IS NOT NULL THEN
        PERFORM core.fail_closed('validation_failed', v_type_error);
      END IF;
    END IF;
  END IF;

  -- 1. Complete active set (host-resolved). Hook-plane rules of this hook; rules naming
  --    enforcement points apply only at those points.
  SELECT array_agg(r ORDER BY core.governance_gate_rank(r.effect) DESC,
                              CASE r.scope_level WHEN 'agent_user' THEN 1 WHEN 'agent' THEN 2
                                WHEN 'agent_group' THEN 3 WHEN 'tenant' THEN 4 ELSE 5 END,
                              r.rule_id)
    INTO v_rules
    FROM core.governance_rules r
   WHERE r.status IN ('trial', 'active')
     AND (r.expires_at IS NULL OR r.expires_at > clock_timestamp())
     AND p_hook = ANY (r.hook_points)
     AND (CASE WHEN v_point IS NULL THEN cardinality(r.enforcement_points) = 0
               ELSE cardinality(r.enforcement_points) = 0 OR v_point = ANY (r.enforcement_points) END)
     AND (
       r.scope_level = 'system'
       OR (r.scope_level = 'tenant' AND r.tenant_id = v_tenant)
       OR (r.scope_level = 'agent_group' AND r.tenant_id = v_tenant AND r.scope_group_id = ANY (v_groups))
       OR (r.scope_level = 'agent' AND r.tenant_id = v_tenant AND r.scope_agent_id = v_agent)
       OR (r.scope_level = 'agent_user' AND r.tenant_id = v_tenant
           AND r.scope_agent_id = v_agent AND r.scope_user_id = v_user)
     )
     AND core.governance_facts_match(r.match, v_facts);

  v_policy_digest := core.governance_policy_set_digest(v_tenant, v_point, v_agent, v_user, v_groups);
  v_fingerprint := jsonb_strip_nulls(jsonb_build_object(
    'policy_set_digest', v_policy_digest,
    'hook_spec_digest', encode(sha256(convert_to('agentdb.governance-hook.v1:' || p_hook, 'UTF8')), 'hex'),
    'enforcement_point', v_point,
    'agent_version_id', p_input #>> '{fingerprint,agentVersionId}',
    'model_id', v_model,
    'prompt_digest', p_input #>> '{fingerprint,promptDigest}'
  ));

  -- 2. Hook plane: primary gate + signal obligations.
  IF v_rules IS NOT NULL THEN
    FOREACH v_rule IN ARRAY v_rules LOOP
      UPDATE core.governance_rules
         SET hit_count = hit_count + 1, last_hit_at = clock_timestamp()
       WHERE rule_pk = v_rule.rule_pk;

      v_matched := v_matched || jsonb_build_array(jsonb_build_object(
        'plane', 'hook', 'ruleId', v_rule.rule_id, 'scopeLevel', v_rule.scope_level,
        'status', v_rule.status, 'effect', v_rule.effect, 'isWall', v_rule.is_wall));

      IF v_rule.status = 'trial' THEN
        v_sig := core.emit_governance_signal(
          v_tenant, 'policy.shadow_hit',
          format('hook:%s:%s:%s:policy.shadow_hit', p_hook, v_request, v_rule.rule_id),
          'low', 'automatic_retry', ARRAY['policy_audit', 'learning'], 'owner_audit',
          'POLICY_SHADOW_HIT', v_request, v_rule.rule_id, v_fingerprint,
          jsonb_build_object('hook', p_hook, 'wouldEffect', v_rule.effect,
                             'scopeLevel', v_rule.scope_level, 'enforcementPoint', v_point),
          '{}'::jsonb);
        v_signals := v_signals || jsonb_build_array(v_sig);
        CONTINUE;
      END IF;

      IF core.governance_gate_rank(v_rule.effect) > core.governance_gate_rank(v_gate) THEN
        v_gate := v_rule.effect;
        v_gate_rule := v_rule.rule_id;
        v_gate_scope := v_rule.scope_level;
        v_gate_obligations := v_rule.obligations;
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
                             'scopeLevel', v_rule.scope_level, 'enforcementPoint', v_point),
          '{}'::jsonb);
        v_signals := v_signals || jsonb_build_array(v_sig);
      END LOOP;

      IF v_rule.effect IN ('decide_and_report', 'require_decision', 'require_review') THEN
        v_receipt := core.governance_gate_receipt(
          v_tenant, p_hook, v_request, v_point, v_subject, v_actor, v_agent, v_user,
          v_rule.rule_id, v_rule.effect, v_rule.obligations, v_policy_digest, v_fingerprint);
        IF v_receipt ? 'signal' THEN
          v_signals := v_signals || jsonb_build_array(v_receipt -> 'signal');
        END IF;
        v_decisions := v_decisions || jsonb_build_array(v_receipt - 'signal');
      END IF;
    END LOOP;
  END IF;

  -- 3. Rule plane: bound business-rule versions at this enforcement point (typed AST).
  IF v_point IS NOT NULL THEN
    FOR v_set IN
      SELECT a.item_key, a.version_id, a.scope_level, v.rule_ast, v.effect, v.obligations, v.is_wall
        FROM core.governance_active_set(v_tenant, v_point, v_agent, v_user, v_groups) a
        JOIN core.business_rule_versions v ON v.version_id = a.version_id
       WHERE a.plane = 'rule'
       ORDER BY a.item_key, a.version_id
    LOOP
      v_hit := core.business_rule_outcome(v_set.rule_ast, v_set.effect, v_facts);
      CONTINUE WHEN v_hit IS NULL;
      v_matched := v_matched || jsonb_build_array(jsonb_build_object(
        'plane', 'rule', 'ruleId', 'rule_set:' || v_set.item_key, 'scopeLevel', v_set.scope_level,
        'status', 'active', 'effect', v_hit, 'isWall', v_set.is_wall,
        'versionId', v_set.version_id));
      IF v_hit = 'signal' THEN
        v_sig := core.emit_governance_signal(
          v_tenant, 'policy.shadow_hit',
          format('hook:%s:%s:rule_set:%s:policy.shadow_hit', p_hook, v_request, v_set.item_key),
          'low', 'automatic_retry', ARRAY['policy_audit', 'learning'], 'owner_audit',
          'POLICY_SHADOW_HIT', v_request, 'rule_set:' || v_set.item_key, v_fingerprint,
          jsonb_build_object('hook', p_hook, 'enforcementPoint', v_point,
                             'versionId', v_set.version_id),
          '{}'::jsonb);
        v_signals := v_signals || jsonb_build_array(v_sig);
        CONTINUE;
      END IF;
      IF core.governance_gate_rank(v_hit) > core.governance_gate_rank(v_gate) THEN
        v_gate := v_hit;
        v_gate_rule := 'rule_set:' || v_set.item_key;
        v_gate_scope := v_set.scope_level;
        v_gate_obligations := v_set.obligations;
      END IF;
      IF v_hit IN ('decide_and_report', 'require_decision', 'require_review') THEN
        v_receipt := core.governance_gate_receipt(
          v_tenant, p_hook, v_request, v_point, v_subject, v_actor, v_agent, v_user,
          'rule_set:' || v_set.item_key, v_hit, v_set.obligations, v_policy_digest, v_fingerprint);
        IF v_receipt ? 'signal' THEN
          v_signals := v_signals || jsonb_build_array(v_receipt -> 'signal');
        END IF;
        v_decisions := v_decisions || jsonb_build_array(v_receipt - 'signal');
      END IF;
    END LOOP;

    -- 4. Coverage: the point is covered when an active, gating item of either plane names it,
    --    whatever the facts. Uncovered: policy.coverage_gap; fail closed when required.
    SELECT EXISTS (
      SELECT 1 FROM core.governance_active_set(v_tenant, v_point, v_agent, v_user, v_groups) a
       WHERE a.covers)
      INTO v_covered;
    IF NOT v_covered THEN
      v_sig := core.emit_governance_signal(
        v_tenant, 'policy.coverage_gap',
        format('coverage:%s:%s:%s', v_point, v_request, COALESCE(v_subject::text, '-')),
        CASE WHEN COALESCE(v_declared.requires_coverage, false) THEN 'high' ELSE 'medium' END,
        'requires_operator', ARRAY['policy_audit', 'learning'], 'owner_audit',
        'POLICY_COVERAGE_GAP', v_request, NULL, v_fingerprint,
        jsonb_build_object('hook', p_hook, 'enforcementPoint', v_point,
                           'requiresCoverage', COALESCE(v_declared.requires_coverage, false),
                           'declared', v_declared.point_pk IS NOT NULL),
        '{}'::jsonb);
      v_signals := v_signals || jsonb_build_array(v_sig);
      IF COALESCE(v_declared.requires_coverage, false) THEN
        v_gate := 'deny';
        v_gate_rule := 'coverage_gap';
        v_gate_scope := NULL;
        v_gate_obligations := NULL;
        v_reason := 'coverage_gap';
      END IF;
    END IF;
  END IF;

  -- 5. Budgets at PreLLM / PostLLM.
  IF p_hook IN ('pre-llm', 'post-llm') AND v_gate <> 'deny' THEN
    v_budget := core.governance_hook_budget(
      CASE WHEN p_hook = 'pre-llm' THEN 'reserve' ELSE 'settle' END,
      v_tenant, v_agent, v_groups, v_currency, v_tokens, v_cost, v_actual_tokens, v_actual_cost,
      v_request, v_fingerprint);
    IF NOT (v_budget ->> 'allowed')::boolean THEN
      v_gate := 'deny';
      v_gate_rule := 'budget_exceeded';
      v_gate_scope := v_budget #>> '{exceeded,scopeType}';
      v_gate_obligations := NULL;
      v_reason := 'budget_exceeded';
    END IF;
    v_signals := v_signals || COALESCE(v_budget -> 'signals', '[]'::jsonb);
  END IF;

  -- 6. Expiry / unused / model-change ablation notices (once per rule and day).
  IF p_hook = 'pre-agent' THEN
    v_signals := v_signals || core.scan_governance_ablation(v_tenant, v_model, v_request, v_fingerprint);
  END IF;

  v_result := jsonb_build_object(
    'hook', p_hook,
    'requestId', v_request,
    'enforcementPoint', v_point,
    'subjectId', v_subject,
    'outcome', v_gate,
    'winningRuleId', v_gate_rule,
    'winningScope', v_gate_scope,
    'reason', v_reason,
    'obligations', CASE WHEN v_gate IN ('require_review', 'require_decision')
                        THEN NULLIF(v_gate_obligations, '{}'::jsonb) END,
    'covered', CASE WHEN v_point IS NOT NULL THEN v_covered END,
    'policySetDigest', v_policy_digest,
    'matchedRules', v_matched,
    'signals', v_signals,
    'decisions', v_decisions,
    'budget', v_budget,
    'configFingerprint', v_fingerprint,
    'replayed', false
  );

  IF v_point IS NOT NULL THEN
    INSERT INTO core.governance_outcomes (
      tenant_id, request_id, enforcement_point, subject_id, hook, outcome, winning_rule_id,
      actor_id, policy_set_digest, result
    ) VALUES (
      v_tenant, v_request, v_point, v_subject, p_hook, v_gate, v_gate_rule, v_actor,
      v_policy_digest, v_result
    )
    ON CONFLICT ON CONSTRAINT governance_outcomes_identity_key DO NOTHING;
    IF NOT FOUND THEN
      SELECT o.result || jsonb_build_object('replayed', true) INTO v_result
        FROM core.governance_outcomes o
       WHERE o.tenant_id = v_tenant AND o.request_id = v_request
         AND o.enforcement_point = v_point AND o.subject_id IS NOT DISTINCT FROM v_subject;
    END IF;
  END IF;
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.evaluate_governance_hook(text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_governance_hook(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.evaluate_governance_hook(text, jsonb) TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Decisions endpoint: prediction, verdict receipt or human resolution. A humanResolution on a
-- decision with a review obligation is accepted only from an eligible principal who is not the
-- actor; an approving resolution must cite the evidence its obligations require.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.record_governance_decision(p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_principal uuid := core.current_principal_id();
  v_row core.governance_decisions%ROWTYPE;
  v_request text := p_input ->> 'requestId';
  v_rule text := p_input ->> 'ruleId';
  v_point text := NULLIF(p_input ->> 'enforcementPoint', '');
  v_subject uuid := NULLIF(p_input ->> 'subjectId', '')::uuid;
  v_decision uuid := NULLIF(p_input ->> 'decisionId', '')::uuid;
  v_resolution jsonb := p_input -> 'humanResolution';
  v_evidence uuid[] := ARRAY(SELECT jsonb_array_elements_text(
                               COALESCE(p_input -> 'evidenceArtifactIds', '[]'::jsonb))::uuid);
  v_signals jsonb := '[]'::jsonb;
  v_sig jsonb;
  v_match boolean;
  v_miss boolean := false;
  v_state core.governance_audit_state%ROWTYPE;
  v_new_rate integer;
  v_wait uuid := NULLIF(p_input ->> 'waitId', '')::uuid;
  v_wait_satisfied boolean := false;
  v_sigbytes bytea := CASE WHEN p_input ? 'signatureHex' THEN decode(p_input ->> 'signatureHex', 'hex') END;
  v_error text;
BEGIN
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;

  IF v_decision IS NOT NULL THEN
    SELECT * INTO v_row FROM core.governance_decisions
     WHERE tenant_id = v_tenant AND decision_id = v_decision FOR UPDATE;
  ELSE
    SELECT * INTO v_row FROM core.governance_decisions
     WHERE tenant_id = v_tenant AND request_id = v_request AND rule_id = v_rule
       AND enforcement_point IS NOT DISTINCT FROM v_point AND subject_id IS NOT DISTINCT FROM v_subject
     FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    IF v_request IS NULL OR v_rule IS NULL OR v_decision IS NOT NULL THEN
      PERFORM core.fail_closed('not_found', 'governance decision');
    END IF;
    -- A free-standing decision (no hook receipt) never carries obligations.
    INSERT INTO core.governance_decisions (
      tenant_id, request_id, rule_id, hook, gate_effect, config_fingerprint, enforcement_point,
      subject_id, actor_id
    ) VALUES (
      v_tenant, v_request, v_rule, COALESCE(p_input ->> 'hook', 'post-agent'),
      COALESCE(p_input ->> 'gateEffect', 'require_decision'),
      COALESCE(p_input -> 'configFingerprint', '{}'::jsonb), v_point, v_subject, v_principal
    ) RETURNING * INTO v_row;
  END IF;

  IF v_row.status = 'resolved' AND v_resolution IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'decision already resolved');
  END IF;

  IF v_resolution IS NOT NULL THEN
    IF jsonb_typeof(v_resolution) <> 'object' THEN
      PERFORM core.fail_closed('validation_failed', 'humanResolution must be an object');
    END IF;
    IF v_row.obligations ? 'review' AND NOT core.governance_principal_eligible(
         v_tenant, v_row.obligations -> 'review', v_row.enforcement_point, v_principal,
         array_remove(ARRAY[v_row.actor_id, v_row.agent_id, v_row.user_id], NULL)) THEN
      PERFORM core.fail_closed('permission_denied', 'principal is not an eligible reviewer');
    END IF;
    IF v_resolution ->> 'answer' = 'approve' AND v_row.obligations ? 'evidence' THEN
      v_error := core.governance_evidence_error(v_tenant, v_row.obligations, v_evidence);
      IF v_error IS NOT NULL THEN
        PERFORM core.fail_closed('validation_failed', v_error);
      END IF;
    ELSIF cardinality(v_evidence) > 0 THEN
      v_error := core.governance_evidence_error(v_tenant, '{}'::jsonb, v_evidence);
      IF v_error IS NOT NULL THEN
        PERFORM core.fail_closed('validation_failed', v_error);
      END IF;
    END IF;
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
           resolved_by = COALESCE(v_principal, resolved_by),
           resolved_at = clock_timestamp(),
           status = 'resolved',
           audit_miss = CASE WHEN v_row.audit_sampled THEN v_miss END,
           evidence_artifact_ids = v_evidence,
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
    'enforcementPoint', v_row.enforcement_point, 'subjectId', v_row.subject_id,
    'status', v_row.status, 'auditSampled', v_row.audit_sampled, 'auditMiss', v_row.audit_miss,
    'evidenceArtifactIds', to_jsonb(v_row.evidence_artifact_ids),
    'policySetDigest', v_row.policy_set_digest,
    'waitSatisfied', v_wait_satisfied, 'signals', v_signals,
    'sampleRatePpm', core.governance_audit_rate(v_tenant, v_row.rule_id)
  );
END;
$$;
ALTER FUNCTION core.record_governance_decision(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_governance_decision(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_governance_decision(jsonb) TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Release contract for the 000600 action-approval trigger. True only when the action's subject
-- has at least one review decision, no hook outcome for it denied, every review decision is
-- resolved 'approve' by an eligible non-actor with its evidence cited, and p_principal is itself
-- an eligible non-actor for each of them.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.governance_may_release_action(p_action_id uuid, p_principal uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  WITH a AS (
    SELECT x.tenant_id, x.action_id, NULLIF(x.intent ->> 'actorPrincipalId', '')::uuid AS actor
      FROM core.actions x
     WHERE x.action_id = p_action_id AND core.tenant_visible(x.tenant_id)
  ), d AS (
    SELECT g.*, a.actor
      FROM core.governance_decisions g JOIN a ON g.tenant_id = a.tenant_id AND g.subject_id = a.action_id
     WHERE g.gate_effect = 'require_review'
  )
  SELECT p_principal IS NOT NULL
     AND EXISTS (SELECT 1 FROM d)
     AND NOT EXISTS (
       SELECT 1 FROM core.governance_outcomes o JOIN a ON o.tenant_id = a.tenant_id
        WHERE o.subject_id = a.action_id AND o.outcome = 'deny')
     AND NOT EXISTS (
       SELECT 1 FROM d
        WHERE d.status <> 'resolved'
           OR d.human_resolution ->> 'answer' IS DISTINCT FROM 'approve'
           OR (d.obligations ? 'review' AND NOT (
                 core.governance_principal_eligible(d.tenant_id, d.obligations -> 'review', d.enforcement_point,
                   d.resolved_by, array_remove(ARRAY[d.actor, d.actor_id, d.agent_id, d.user_id], NULL))
                 AND core.governance_principal_eligible(d.tenant_id, d.obligations -> 'review', d.enforcement_point,
                   p_principal, array_remove(ARRAY[d.actor, d.actor_id, d.agent_id, d.user_id], NULL))))
           OR (NOT d.obligations ? 'review'
               AND p_principal = ANY (array_remove(ARRAY[d.actor, d.actor_id, d.agent_id, d.user_id], NULL)))
           OR (d.obligations ? 'evidence'
               AND core.governance_evidence_error(d.tenant_id, d.obligations, d.evidence_artifact_ids) IS NOT NULL)
     );
$$;
ALTER FUNCTION core.governance_may_release_action(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_may_release_action(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.governance_may_release_action(uuid, uuid) TO agentdb_api, agentdb_coordinator;

-- ---------------------------------------------------------------------------------------------
-- Reads (zero WAL): GET /v1/business-rules/active (ETag = policy_set_digest),
-- GET /v1/governance/coverage?enforcement_point=, and settings.<key> through PolicyStore.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION core.get_active_business_rules(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_point text := NULLIF(p ->> 'enforcementPoint', '');
  v_agent uuid := NULLIF(p ->> 'agentId', '')::uuid;
  v_user uuid := NULLIF(p ->> 'userId', '')::uuid;
  v_groups uuid[] := COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p -> 'groupIds', '[]'::jsonb))::uuid), ARRAY[]::uuid[]);
  v_digest text;
BEGIN
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;
  IF v_point IS NOT NULL AND NOT core.governance_enforcement_points_valid(ARRAY[v_point]) THEN
    PERFORM core.fail_closed('validation_failed', 'unknown enforcement point shape');
  END IF;
  v_digest := core.governance_policy_set_digest(v_tenant, v_point, v_agent, v_user, v_groups);
  RETURN jsonb_build_object(
    'etag', v_digest,
    'policySetDigest', v_digest,
    'enforcementPoint', v_point,
    'notModified', p ->> 'ifNoneMatch' IS NOT DISTINCT FROM v_digest,
    'items', CASE WHEN p ->> 'ifNoneMatch' IS NOT DISTINCT FROM v_digest THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'plane', a.plane, 'key', a.item_key, 'scopeLevel', a.scope_level, 'status', a.status,
               'effect', a.effect, 'versionId', a.version_id, 'bindingId', a.binding_id,
               'enforcementPoints', CASE WHEN a.plane = 'hook' THEN to_jsonb(r.enforcement_points)
                                         ELSE to_jsonb(ARRAY[v.enforcement_point]) END,
               'hookPoints', to_jsonb(r.hook_points),
               'match', r.match,
               'factsSchema', v.facts_schema, 'ruleAst', v.rule_ast,
               'obligations', COALESCE(r.obligations, v.obligations),
               'isWall', COALESCE(r.is_wall, v.is_wall), 'etag', v.etag))
             ORDER BY a.plane, a.item_key, a.version_id)
        FROM core.governance_active_set(v_tenant, v_point, v_agent, v_user, v_groups) a
        LEFT JOIN core.governance_rules r ON r.rule_pk = a.rule_pk
        LEFT JOIN core.business_rule_versions v ON v.version_id = a.version_id), '[]'::jsonb) END
  );
END;
$$;
ALTER FUNCTION core.get_active_business_rules(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_active_business_rules(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_active_business_rules(jsonb) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.get_governance_coverage(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_point text := NULLIF(p ->> 'enforcementPoint', '');
BEGIN
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;
  RETURN jsonb_build_object('points', COALESCE((
    WITH points AS (
      SELECT d.enforcement_point AS point FROM core.governance_enforcement_points d
       WHERE d.tenant_id IS NULL OR d.tenant_id = v_tenant
      UNION
      SELECT unnest(r.enforcement_points) FROM core.governance_rules r
       WHERE r.status <> 'retired' AND (r.tenant_id IS NULL OR r.tenant_id = v_tenant)
      UNION
      SELECT v.enforcement_point FROM core.business_rule_versions v
       WHERE v.enforcement_point IS NOT NULL AND (v.tenant_id IS NULL OR v.tenant_id = v_tenant)
      UNION
      SELECT o.enforcement_point FROM core.governance_outcomes o WHERE o.tenant_id = v_tenant
    ), rows AS (
      SELECT pt.point,
             COALESCE((SELECT d.requires_coverage FROM core.governance_enforcement_points d
                        WHERE d.enforcement_point = pt.point AND (d.tenant_id IS NULL OR d.tenant_id = v_tenant)
                        ORDER BY d.tenant_id NULLS LAST LIMIT 1), false) AS requires_coverage,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('plane', r.plane, 'key', r.item_key,
                                                   'scopeLevel', r.scope_level, 'effect', r.effect)
                                ORDER BY r.plane, r.item_key)
                 FROM core.governance_rules gr
                 CROSS JOIN LATERAL (SELECT 'hook'::text AS plane, gr.rule_id AS item_key,
                                            gr.scope_level, gr.effect) r
                WHERE (gr.tenant_id IS NULL OR gr.tenant_id = v_tenant)
                  AND gr.status = 'active' AND gr.effect <> 'signal'
                  AND (gr.expires_at IS NULL OR gr.expires_at > clock_timestamp())
                  AND pt.point = ANY (gr.enforcement_points)), '[]'::jsonb)
             || COALESCE((
               SELECT jsonb_agg(jsonb_build_object('plane', 'rule', 'key', s.set_key,
                                                   'scopeLevel', b.scope_level, 'effect', v.effect)
                                ORDER BY s.set_key, b.scope_level)
                 FROM core.business_rule_bindings b
                 JOIN core.business_rule_versions v ON v.version_id = b.version_id
                 JOIN core.business_rule_sets s ON s.set_id = v.set_id
                WHERE b.active AND v.status = 'published' AND v.effect <> 'signal'
                  AND v.enforcement_point = pt.point
                  AND (b.tenant_id IS NULL OR b.tenant_id = v_tenant)), '[]'::jsonb) AS covering,
             (SELECT jsonb_object_agg(x.outcome, x.n) FROM (
                SELECT o.outcome, count(*) AS n FROM core.governance_outcomes o
                 WHERE o.tenant_id = v_tenant AND o.enforcement_point = pt.point
                 GROUP BY o.outcome) x) AS outcomes,
             (SELECT count(*) FROM core.governance_outcomes o
               WHERE o.tenant_id = v_tenant AND o.enforcement_point = pt.point
                 AND o.winning_rule_id = 'coverage_gap') AS gap_denials,
             (SELECT count(*) FROM core.governance_decisions g
               WHERE g.tenant_id = v_tenant AND g.enforcement_point = pt.point) AS decisions,
             (SELECT max(o.created_at) FROM core.governance_outcomes o
               WHERE o.tenant_id = v_tenant AND o.enforcement_point = pt.point) AS last_outcome_at
        FROM points pt
       WHERE pt.point IS NOT NULL AND (v_point IS NULL OR pt.point = v_point)
    )
    SELECT jsonb_agg(jsonb_build_object(
             'enforcementPoint', rows.point,
             'requiresCoverage', rows.requires_coverage,
             'covered', jsonb_array_length(rows.covering) > 0,
             'gap', jsonb_array_length(rows.covering) = 0,
             'coveringRules', rows.covering,
             'outcomes', COALESCE(rows.outcomes, '{}'::jsonb),
             'coverageGapDenials', rows.gap_denials,
             'decisions', rows.decisions,
             'lastOutcomeAt', rows.last_outcome_at,
             'policySetDigest', core.governance_policy_set_digest(v_tenant, rows.point, NULL, NULL, NULL))
           ORDER BY rows.point)
      FROM rows), '[]'::jsonb));
END;
$$;
ALTER FUNCTION core.get_governance_coverage(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_governance_coverage(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_governance_coverage(jsonb) TO agentdb_api, agentdb_coordinator;

-- Settings are typed rule sets (settings.<key>): the bound version at the most specific scope
-- wins, except that a wall bound higher up can never be overridden.
CREATE FUNCTION core.get_effective_settings(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_key text := p ->> 'key';
  v_agent uuid := NULLIF(p ->> 'agentId', '')::uuid;
  v_user uuid := NULLIF(p ->> 'userId', '')::uuid;
  v_groups uuid[] := COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(p -> 'groupIds', '[]'::jsonb))::uuid), ARRAY[]::uuid[]);
  v_out jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'tenant context required');
  END IF;
  IF v_key IS NULL OR v_key !~ '^settings\.[a-z0-9][a-z0-9._-]{0,118}$' THEN
    PERFORM core.fail_closed('validation_failed', 'settings key must be settings.<key>');
  END IF;
  SELECT jsonb_build_object(
           'key', s.set_key, 'values', v.rule_ast -> 'values', 'factsSchema', v.facts_schema,
           'version', v.version, 'versionId', v.version_id, 'etag', v.etag,
           'scopeLevel', b.scope_level, 'isWall', v.is_wall)
    INTO v_out
    FROM core.business_rule_bindings b
    JOIN core.business_rule_versions v ON v.version_id = b.version_id
    JOIN core.business_rule_sets s ON s.set_id = v.set_id
   WHERE s.set_key = v_key AND b.active AND v.status = 'published'
     AND (
       b.scope_level = 'system'
       OR (b.scope_level = 'tenant' AND b.tenant_id = v_tenant)
       OR (b.scope_level = 'agent_group' AND b.tenant_id = v_tenant AND b.scope_group_id = ANY (v_groups))
       OR (b.scope_level = 'agent' AND b.tenant_id = v_tenant AND b.scope_agent_id = v_agent)
       OR (b.scope_level = 'agent_user' AND b.tenant_id = v_tenant
           AND b.scope_agent_id = v_agent AND b.scope_user_id = v_user)
     )
   ORDER BY
     CASE WHEN v.is_wall THEN 0 ELSE 1 END,
     CASE WHEN v.is_wall THEN
       CASE b.scope_level WHEN 'system' THEN 1 WHEN 'tenant' THEN 2 WHEN 'agent_group' THEN 3
                          WHEN 'agent' THEN 4 ELSE 5 END
     ELSE
       CASE b.scope_level WHEN 'agent_user' THEN 1 WHEN 'agent' THEN 2 WHEN 'agent_group' THEN 3
                          WHEN 'tenant' THEN 4 ELSE 5 END
     END,
     b.bound_at DESC
   LIMIT 1;
  IF v_out IS NULL THEN
    PERFORM core.fail_closed('not_found', 'settings');
  END IF;
  RETURN v_out;
END;
$$;
ALTER FUNCTION core.get_effective_settings(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_effective_settings(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_effective_settings(jsonb) TO agentdb_api, agentdb_coordinator;
