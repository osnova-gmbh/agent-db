-- Baseline 9: Append-only event envelopes with async Merkle batch sealing,
-- first-class core.signals (agentdb.signal-instance.v2, backward-compatible with v1)
-- with PostgreSQL NOTIFY agentdb_signals, and self-evolving learnings & experiments
-- with strict is_wall boundary enforcement.

SET LOCAL check_function_bodies = off;

CREATE TABLE core.event_merkle_batches (
  batch_id bigserial PRIMARY KEY,
  tenant_id uuid REFERENCES core.tenants (tenant_id),
  first_seq bigint NOT NULL,
  last_seq bigint NOT NULL,
  event_count integer NOT NULL,
  merkle_root bytea NOT NULL,
  previous_batch_root bytea,
  sealed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT event_merkle_batches_seq_check CHECK (first_seq >= 1 AND last_seq >= first_seq),
  CONSTRAINT event_merkle_batches_count_check CHECK (event_count >= 1),
  CONSTRAINT event_merkle_batches_root_check CHECK (octet_length(merkle_root) = 32),
  CONSTRAINT event_merkle_batches_prev_root_check
    CHECK (previous_batch_root IS NULL OR octet_length(previous_batch_root) = 32)
);
CREATE INDEX event_merkle_batches_tenant_idx
  ON core.event_merkle_batches (tenant_id, sealed_at DESC);
ALTER TABLE core.event_merkle_batches OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.event_merkle_batches FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.event_merkle_batches TO agentdb_api, agentdb_coordinator;
GRANT USAGE, SELECT ON SEQUENCE core.event_merkle_batches_batch_id_seq
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.event_merkle_batches');
CREATE POLICY event_merkle_batches_isolation ON core.event_merkle_batches
  USING (tenant_id IS NULL AND core.current_scope() = 'platform' OR core.tenant_visible(tenant_id))
  WITH CHECK (tenant_id IS NULL AND core.current_scope() = 'platform' OR core.tenant_visible(tenant_id));
CREATE TRIGGER event_merkle_batches_immutable
  BEFORE UPDATE OR DELETE ON core.event_merkle_batches
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Append-only event envelope ledger sealed asynchronously by coordinator Merkle batches.
CREATE TABLE core.events (
  seq bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  stream_id uuid,
  event_type text NOT NULL,
  case_id uuid,
  task_id uuid,
  run_id uuid,
  work_item_id uuid,
  execution_id uuid,
  action_id uuid,
  actor_principal_id uuid REFERENCES core.principals (principal_id),
  request_id text,
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_identity text,
  causation_event_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  payload_sha256 bytea NOT NULL,
  merkle_batch_id bigint REFERENCES core.event_merkle_batches (batch_id),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, event_id),
  CONSTRAINT events_type_check
    CHECK (event_type = lower(btrim(event_type)) AND event_type ~ '^[a-z][a-z0-9._-]{1,127}$'),
  CONSTRAINT events_config_fingerprint_check CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT events_payload_check CHECK (jsonb_typeof(payload) = 'object'),
  CONSTRAINT events_payload_sha256_check CHECK (octet_length(payload_sha256) = 32)
);
CREATE INDEX events_tenant_seq_idx ON core.events (tenant_id, seq DESC);
CREATE INDEX events_unsealed_idx ON core.events (seq ASC) WHERE merkle_batch_id IS NULL;
CREATE INDEX events_case_idx ON core.events (tenant_id, case_id, seq DESC) WHERE case_id IS NOT NULL;
CREATE INDEX events_run_idx ON core.events (tenant_id, run_id, seq DESC) WHERE run_id IS NOT NULL;
CREATE UNIQUE INDEX events_source_identity_uidx
  ON core.events (tenant_id, source_identity)
  WHERE source_identity IS NOT NULL;
ALTER TABLE core.events OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.events FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE (merkle_batch_id) ON TABLE core.events TO agentdb_api, agentdb_coordinator;
GRANT USAGE, SELECT ON SEQUENCE core.events_seq_seq TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.events');
CREATE POLICY events_isolation ON core.events
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Events are strictly append-only; only sealing merkle_batch_id from NULL -> batch_id is permitted.
CREATE FUNCTION core.guard_events_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'core.events is append-only' USING ERRCODE = '55000';
  END IF;
  IF OLD.merkle_batch_id IS NOT NULL
     OR NEW.merkle_batch_id IS NULL
     OR NEW.seq <> OLD.seq
     OR NEW.tenant_id <> OLD.tenant_id
     OR NEW.event_id <> OLD.event_id
     OR NEW.event_type <> OLD.event_type
     OR NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.payload_sha256 <> OLD.payload_sha256
     OR NEW.config_fingerprint IS DISTINCT FROM OLD.config_fingerprint THEN
    RAISE EXCEPTION 'core.events rows are immutable except initial merkle_batch_id sealing'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_events_append_only() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_events_append_only() FROM PUBLIC;

CREATE TRIGGER events_append_only_guard
  BEFORE UPDATE OR DELETE ON core.events
  FOR EACH ROW EXECUTE FUNCTION core.guard_events_append_only();

-- Direct event writes by the runtime roles are attributed to the caller and stay out of the
-- event types that only owner commands (SECURITY DEFINER, current_user agentdb_owner) write.
CREATE FUNCTION core.guard_runtime_event_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF current_user NOT IN ('agentdb_api', 'agentdb_coordinator') THEN
    RETURN NEW;
  END IF;
  IF NEW.event_type LIKE 'capability.%' OR NEW.event_type LIKE 'recovery.%'
     OR NEW.event_type IN ('tenant.purge_requested', 'tenant.deleted') THEN
    PERFORM core.fail_closed('permission_denied', 'reserved event type');
  END IF;
  IF current_user = 'agentdb_api' AND NEW.actor_principal_id IS NOT NULL
     AND NEW.actor_principal_id IS DISTINCT FROM core.current_principal_id() THEN
    PERFORM core.fail_closed('permission_denied', 'event actor');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_runtime_event_insert() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_runtime_event_insert() FROM PUBLIC;

CREATE TRIGGER events_runtime_insert
  BEFORE INSERT ON core.events
  FOR EACH ROW EXECUTE FUNCTION core.guard_runtime_event_insert();

-- First-class signal type registry and immutable signal-type versions.
CREATE TABLE core.signal_types (
  type_key text PRIMARY KEY,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT signal_types_key_check CHECK (type_key ~ '^[a-z][a-z0-9._]{1,127}$'),
  CONSTRAINT signal_types_display_name_check
    CHECK (char_length(display_name) BETWEEN 1 AND 128 AND display_name = btrim(display_name))
);
ALTER TABLE core.signal_types OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.signal_types FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.signal_types TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.signal_type_versions (
  type_key text NOT NULL REFERENCES core.signal_types (type_key),
  type_version integer NOT NULL,
  contract jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (type_key, type_version),
  CONSTRAINT signal_type_versions_version_check CHECK (type_version BETWEEN 1 AND 2147483647),
  CONSTRAINT signal_type_versions_contract_check CHECK (jsonb_typeof(contract) = 'object')
);
ALTER TABLE core.signal_type_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.signal_type_versions FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.signal_type_versions TO agentdb_api, agentdb_coordinator;
CREATE TRIGGER signal_type_versions_immutable
  BEFORE UPDATE OR DELETE ON core.signal_type_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Seed canonical baseline signal types.
INSERT INTO core.signal_types (type_key, display_name) VALUES
  ('work.exhausted', 'Work retry budget exhausted'),
  ('policy.shadow_hit', 'Shadow or trial policy rule matched'),
  ('policy.ablation_candidate', 'Policy rule eligible for expiry or ablation'),
  ('budget.pacing_tight', 'Budget utilization crossed pacing threshold'),
  ('budget.pacing_slack', 'Pre-reset budget slack available'),
  ('decision.audit_sample', 'Silent decision selected for acceptance sampling'),
  ('decision.calibration', 'Predicted decision compared with human outcome'),
  ('coding.hook_feedback', 'Compiled hook gate returned structured feedback'),
  ('module.contract_violation', 'Module schema or contract validation violation')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.signal_type_versions (type_key, type_version, contract) VALUES
  (
    'work.exhausted',
    1,
    '{"contractVersion":"agentdb.signal-type.v1","defaultSeverity":"high","defaultRecoverability":"requires_operator","normalizerKey":"agentdb.work.exhaustion","normalizerVersion":1}'::jsonb
  ),
  (
    'policy.shadow_hit',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"low","defaultRecoverability":"automatic_retry","consumerPlanes":["policy_audit","learning"]}'::jsonb
  ),
  (
    'policy.ablation_candidate',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"low","defaultRecoverability":"agent_replan","consumerPlanes":["policy_audit","learning"]}'::jsonb
  ),
  (
    'budget.pacing_tight',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"medium","defaultRecoverability":"agent_replan","consumerPlanes":["controller","performance"]}'::jsonb
  ),
  (
    'budget.pacing_slack',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"low","defaultRecoverability":"automatic_retry","consumerPlanes":["performance","learning"]}'::jsonb
  ),
  (
    'decision.audit_sample',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"low","defaultRecoverability":"requires_operator","consumerPlanes":["policy_audit"]}'::jsonb
  ),
  (
    'decision.calibration',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"medium","defaultRecoverability":"agent_replan","consumerPlanes":["policy_audit","learning"]}'::jsonb
  ),
  (
    'coding.hook_feedback',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"medium","defaultRecoverability":"agent_replan","consumerPlanes":["coding_agent"]}'::jsonb
  ),
  (
    'module.contract_violation',
    1,
    '{"contractVersion":"agentdb.signal-type.v2","defaultSeverity":"high","defaultRecoverability":"agent_replan","consumerPlanes":["coding_agent","controller"]}'::jsonb
  )
ON CONFLICT (type_key, type_version) DO NOTHING;

-- First-class core.signals (agentdb.signal-instance.v2, backward-compatible with v1).
CREATE TABLE core.signals (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  signal_id uuid NOT NULL DEFAULT gen_random_uuid(),
  contract_version text NOT NULL DEFAULT 'agentdb.signal-instance.v2',
  source_identity text NOT NULL,
  signal_type_key text NOT NULL,
  type_version integer NOT NULL DEFAULT 1,
  severity text NOT NULL,
  recoverability text NOT NULL,
  consumer_planes text[] NOT NULL DEFAULT ARRAY['controller']::text[],
  visibility_tier text NOT NULL DEFAULT 'worker',
  related_objects jsonb NOT NULL DEFAULT '[]'::jsonb,
  scope_refs jsonb NOT NULL DEFAULT '{}'::jsonb,
  request_id text,
  rule_id text,
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  normalized_code text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_hash bytea NOT NULL,
  classification text NOT NULL DEFAULT 'internal',
  retention jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  resolution_event_id uuid,
  superseded_signal_id uuid,
  superseded_by_signal_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, signal_id),
  FOREIGN KEY (signal_type_key, type_version)
    REFERENCES core.signal_type_versions (type_key, type_version),
  FOREIGN KEY (tenant_id, superseded_signal_id)
    REFERENCES core.signals (tenant_id, signal_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tenant_id, superseded_by_signal_id)
    REFERENCES core.signals (tenant_id, signal_id)
    DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT signals_contract_version_check
    CHECK (contract_version IN ('agentdb.signal-instance.v1', 'agentdb.signal-instance.v2')),
  CONSTRAINT signals_source_identity_check
    CHECK (char_length(source_identity) BETWEEN 1 AND 256 AND source_identity = btrim(source_identity)),
  CONSTRAINT signals_type_version_check CHECK (type_version >= 1),
  CONSTRAINT signals_severity_check CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT signals_recoverability_check CHECK (
    recoverability IN (
      'automatic_retry',
      'agent_replan',
      'requires_user_input',
      'requires_operator',
      'nonrecoverable'
    )
  ),
  CONSTRAINT signals_consumer_planes_check CHECK (
    cardinality(consumer_planes) >= 1
    AND consumer_planes <@ ARRAY[
      'controller',
      'coding_agent',
      'policy_audit',
      'performance',
      'learning'
    ]::text[]
  ),
  CONSTRAINT signals_visibility_tier_check
    CHECK (visibility_tier IN ('worker', 'orchestrator', 'owner_audit')),
  CONSTRAINT signals_related_objects_check
    CHECK (jsonb_typeof(related_objects) = 'array' AND jsonb_array_length(related_objects) <= 32),
  CONSTRAINT signals_scope_refs_check CHECK (jsonb_typeof(scope_refs) = 'object'),
  CONSTRAINT signals_config_fingerprint_check CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT signals_source_evidence_check CHECK (jsonb_typeof(source_evidence) = 'object'),
  CONSTRAINT signals_normalized_code_check
    CHECK (char_length(normalized_code) BETWEEN 1 AND 128 AND normalized_code ~ '^[A-Z][A-Z0-9_]{0,127}$'),
  CONSTRAINT signals_details_check
    CHECK (jsonb_typeof(details) = 'object' AND octet_length(details::text) <= 65536),
  CONSTRAINT signals_provenance_check CHECK (jsonb_typeof(provenance) = 'object'),
  CONSTRAINT signals_output_hash_check CHECK (octet_length(output_hash) = 32),
  CONSTRAINT signals_classification_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT signals_retention_check CHECK (jsonb_typeof(retention) = 'object'),
  CONSTRAINT signals_status_check CHECK (status IN ('active', 'resolved', 'superseded')),
  CONSTRAINT signals_resolution_check CHECK (
    (status = 'resolved' AND resolution_event_id IS NOT NULL)
    OR (status <> 'resolved' AND resolution_event_id IS NULL)
  ),
  CONSTRAINT signals_superseded_check CHECK (
    (status = 'superseded' AND superseded_by_signal_id IS NOT NULL)
    OR (status <> 'superseded' AND superseded_by_signal_id IS NULL)
  )
);
CREATE UNIQUE INDEX signals_source_output_uidx
  ON core.signals (tenant_id, source_identity, output_hash);
CREATE UNIQUE INDEX signals_active_source_uidx
  ON core.signals (tenant_id, source_identity)
  WHERE status = 'active';
CREATE INDEX signals_tenant_status_idx
  ON core.signals (tenant_id, status, recorded_at DESC);
CREATE INDEX signals_consumer_planes_gin_idx
  ON core.signals USING gin (consumer_planes);
ALTER TABLE core.signals OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.signals FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.signals TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.signals');
CREATE POLICY signals_isolation ON core.signals
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Real-time PostgreSQL NOTIFY agentdb_signals trigger on insert, supersede, or resolve.
CREATE FUNCTION core.notify_signal_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_event text;
  v_payload jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_event := 'inserted';
  ELSIF NEW.status = 'superseded' THEN
    v_event := 'superseded';
  ELSIF NEW.status = 'resolved' THEN
    v_event := 'resolved';
  ELSE
    RETURN NEW;
  END IF;

  v_payload := jsonb_build_object(
    'event', v_event,
    'tenantId', NEW.tenant_id,
    'signalId', NEW.signal_id,
    'signalTypeKey', NEW.signal_type_key,
    'severity', NEW.severity,
    'recoverability', NEW.recoverability,
    'status', NEW.status,
    'visibilityTier', NEW.visibility_tier,
    'consumerPlanes', to_jsonb(NEW.consumer_planes),
    'requestId', NEW.request_id,
    'ruleId', NEW.rule_id
  );
  PERFORM pg_notify('agentdb_signals', v_payload::text);
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.notify_signal_change() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.notify_signal_change() FROM PUBLIC;

CREATE TRIGGER signals_notify_change
  AFTER INSERT OR UPDATE OF status ON core.signals
  FOR EACH ROW
  EXECUTE FUNCTION core.notify_signal_change();

-- Self-evolving proposal registry (core.learnings) with strict is_wall boundary enforcement.
-- Tier 3 / is_wall = true surfaces (PQ auth, tenant RLS, measurement code, financial walls)
-- are never mutable by automated proposals.
CREATE TABLE core.learnings (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  learning_id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_key text NOT NULL,
  target_surface text NOT NULL,
  rule_id text,
  is_wall boolean NOT NULL DEFAULT false,
  tier smallint NOT NULL,
  status text NOT NULL DEFAULT 'proposed',
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_signal_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  replay_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  prediction_interval jsonb,
  proposed_diff jsonb NOT NULL DEFAULT '{}'::jsonb,
  rationale text NOT NULL,
  proposed_by_principal_id uuid REFERENCES core.principals (principal_id),
  ratified_by_principal_id uuid REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ratified_at timestamptz,
  PRIMARY KEY (tenant_id, learning_id),
  UNIQUE (tenant_id, proposal_key),
  CONSTRAINT learnings_proposal_key_check
    CHECK (char_length(btrim(proposal_key)) BETWEEN 1 AND 256),
  CONSTRAINT learnings_target_surface_check
    CHECK (char_length(btrim(target_surface)) BETWEEN 1 AND 256),
  CONSTRAINT learnings_tier_check CHECK (tier IN (1, 2, 3)),
  CONSTRAINT learnings_status_check
    CHECK (status IN ('proposed', 'replayed', 'trial', 'adopted', 'rejected', 'retired')),
  CONSTRAINT learnings_wall_boundary_check CHECK (NOT is_wall AND tier <> 3),
  CONSTRAINT learnings_config_fingerprint_check CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT learnings_replay_evidence_check CHECK (jsonb_typeof(replay_evidence) = 'object'),
  CONSTRAINT learnings_prediction_interval_check
    CHECK (prediction_interval IS NULL OR jsonb_typeof(prediction_interval) = 'object'),
  CONSTRAINT learnings_proposed_diff_check CHECK (jsonb_typeof(proposed_diff) = 'object'),
  CONSTRAINT learnings_rationale_check CHECK (char_length(btrim(rationale)) BETWEEN 1 AND 2048)
);
CREATE INDEX learnings_status_idx ON core.learnings (tenant_id, status, created_at DESC);
ALTER TABLE core.learnings OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.learnings FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.learnings TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.learnings');
CREATE POLICY learnings_isolation ON core.learnings
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE FUNCTION core.enforce_evolution_wall()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF COALESCE(NEW.is_wall, false) THEN
    PERFORM core.fail_closed('policy_denied', 'immutable wall boundary cannot be mutated');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.enforce_evolution_wall() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.enforce_evolution_wall() FROM PUBLIC;

CREATE TRIGGER learnings_wall_guard
  BEFORE INSERT OR UPDATE ON core.learnings
  FOR EACH ROW EXECUTE FUNCTION core.enforce_evolution_wall();

CREATE TABLE core.experiments (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  experiment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  learning_id uuid,
  experiment_kind text NOT NULL,
  is_wall boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'planned',
  control_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  treatment_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  prediction_interval jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, experiment_id),
  FOREIGN KEY (tenant_id, learning_id) REFERENCES core.learnings (tenant_id, learning_id),
  CONSTRAINT experiments_kind_check
    CHECK (experiment_kind IN ('aa', 'paired_ablation', 'shadow_trial', 'budget_pacing')),
  CONSTRAINT experiments_wall_boundary_check CHECK (NOT is_wall),
  CONSTRAINT experiments_status_check
    CHECK (status IN ('planned', 'running', 'completed', 'aborted')),
  CONSTRAINT experiments_control_fp_check CHECK (jsonb_typeof(control_fingerprint) = 'object'),
  CONSTRAINT experiments_treatment_fp_check CHECK (jsonb_typeof(treatment_fingerprint) = 'object'),
  CONSTRAINT experiments_metrics_check CHECK (jsonb_typeof(metrics) = 'object'),
  CONSTRAINT experiments_prediction_interval_check
    CHECK (prediction_interval IS NULL OR jsonb_typeof(prediction_interval) = 'object')
);
CREATE INDEX experiments_status_idx ON core.experiments (tenant_id, status, created_at DESC);
ALTER TABLE core.experiments OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.experiments FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.experiments TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.experiments');
CREATE POLICY experiments_isolation ON core.experiments
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TRIGGER experiments_wall_guard
  BEFORE INSERT OR UPDATE ON core.experiments
  FOR EACH ROW EXECUTE FUNCTION core.enforce_evolution_wall();
