-- Baseline 6: Idempotency records, content-addressed artifacts,
-- intent-before-effect actions, action attempts, and action reviews.

CREATE TABLE core.idempotency_records (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  operation text NOT NULL,
  idempotency_key text NOT NULL,
  request_sha256 bytea NOT NULL,
  status text NOT NULL DEFAULT 'in_progress',
  http_status integer,
  response jsonb,
  resource_kind text,
  resource_id uuid,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, principal_id, operation, idempotency_key),
  CONSTRAINT idempotency_records_operation_check
    CHECK (char_length(btrim(operation)) BETWEEN 1 AND 128),
  CONSTRAINT idempotency_records_key_check
    CHECK (char_length(btrim(idempotency_key)) BETWEEN 1 AND 256),
  CONSTRAINT idempotency_records_sha256_check CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT idempotency_records_status_check
    CHECK (status IN ('in_progress', 'completed', 'failed')),
  CONSTRAINT idempotency_records_http_status_check
    CHECK (http_status IS NULL OR http_status BETWEEN 100 AND 599)
);
CREATE INDEX idempotency_records_expires_idx ON core.idempotency_records (expires_at);
ALTER TABLE core.idempotency_records OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.idempotency_records FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.idempotency_records TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.idempotency_records');
CREATE POLICY idempotency_records_isolation ON core.idempotency_records
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Content-addressed artifacts with verified SHA-256 digest and byte size.
CREATE TABLE core.artifacts (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  artifact_id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid,
  run_id uuid,
  work_item_id uuid,
  content_sha256 bytea NOT NULL,
  byte_size bigint NOT NULL,
  media_type text NOT NULL DEFAULT 'application/octet-stream',
  storage_backend text NOT NULL DEFAULT 'filesystem',
  storage_handle text NOT NULL,
  classification text NOT NULL DEFAULT 'internal',
  status text NOT NULL DEFAULT 'pending',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by_principal_id uuid REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finalized_at timestamptz,
  PRIMARY KEY (tenant_id, artifact_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  CONSTRAINT artifacts_sha256_check CHECK (octet_length(content_sha256) = 32),
  CONSTRAINT artifacts_byte_size_check CHECK (byte_size >= 0),
  CONSTRAINT artifacts_media_type_check
    CHECK (char_length(btrim(media_type)) BETWEEN 1 AND 256),
  CONSTRAINT artifacts_backend_check CHECK (storage_backend IN ('filesystem', 's3', 'inline')),
  CONSTRAINT artifacts_handle_check CHECK (char_length(btrim(storage_handle)) BETWEEN 1 AND 1024),
  CONSTRAINT artifacts_classification_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT artifacts_status_check CHECK (status IN ('pending', 'finalized', 'deleted')),
  CONSTRAINT artifacts_finalized_consistency_check
    CHECK (status <> 'finalized' OR finalized_at IS NOT NULL),
  CONSTRAINT artifacts_metadata_check CHECK (jsonb_typeof(metadata) = 'object')
);
CREATE INDEX artifacts_content_sha256_idx
  ON core.artifacts (tenant_id, content_sha256)
  WHERE status = 'finalized';
CREATE INDEX artifacts_run_idx ON core.artifacts (tenant_id, run_id) WHERE run_id IS NOT NULL;
ALTER TABLE core.artifacts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.artifacts FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.artifacts TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.artifacts');
CREATE POLICY artifacts_isolation ON core.artifacts
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Intent-before-effect actions: every external side effect records its immutable
-- intent and SHA-256 commitment before dispatch or approval.
CREATE TABLE core.actions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  action_id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid,
  task_id uuid,
  run_id uuid NOT NULL,
  work_item_id uuid,
  execution_id uuid,
  action_type text NOT NULL,
  idempotency_key text NOT NULL,
  intent jsonb NOT NULL,
  intent_sha256 bytea NOT NULL,
  risk_tier text NOT NULL DEFAULT 'medium',
  lifecycle text NOT NULL DEFAULT 'prepared',
  policy_decision jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_artifact_id uuid,
  result jsonb,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  PRIMARY KEY (tenant_id, action_id),
  UNIQUE (tenant_id, run_id, idempotency_key),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, execution_id) REFERENCES core.executions (tenant_id, execution_id),
  FOREIGN KEY (tenant_id, evidence_artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id),
  CONSTRAINT actions_type_check
    CHECK (action_type = lower(btrim(action_type)) AND action_type ~ '^[a-z][a-z0-9._-]{1,127}$'),
  CONSTRAINT actions_idempotency_key_check
    CHECK (char_length(btrim(idempotency_key)) BETWEEN 1 AND 256),
  CONSTRAINT actions_intent_check CHECK (jsonb_typeof(intent) = 'object'),
  CONSTRAINT actions_intent_sha256_check CHECK (octet_length(intent_sha256) = 32),
  CONSTRAINT actions_risk_tier_check CHECK (risk_tier IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT actions_lifecycle_check CHECK (
    lifecycle IN (
      'prepared',
      'review_required',
      'approved',
      'dispatched',
      'succeeded',
      'failed',
      'rejected',
      'cancelled'
    )
  ),
  CONSTRAINT actions_policy_decision_check CHECK (jsonb_typeof(policy_decision) = 'object'),
  CONSTRAINT actions_result_check CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
  CONSTRAINT actions_version_check CHECK (version >= 1)
);
CREATE INDEX actions_run_lifecycle_idx ON core.actions (tenant_id, run_id, lifecycle);
ALTER TABLE core.actions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.actions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.actions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.actions');
CREATE POLICY actions_isolation ON core.actions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Guard immutable intent commitment on core.actions.
CREATE FUNCTION core.guard_action_intent_immutability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.action_type <> OLD.action_type
     OR NEW.idempotency_key <> OLD.idempotency_key
     OR NEW.intent IS DISTINCT FROM OLD.intent
     OR NEW.intent_sha256 <> OLD.intent_sha256 THEN
    PERFORM core.fail_closed('idempotency_conflict', 'action intent is immutable');
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_action_intent_immutability() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_action_intent_immutability() FROM PUBLIC;

CREATE TRIGGER actions_intent_immutable
  BEFORE UPDATE ON core.actions
  FOR EACH ROW EXECUTE FUNCTION core.guard_action_intent_immutability();

CREATE TABLE core.action_attempts (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  action_attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  action_id uuid NOT NULL,
  attempt_number integer NOT NULL,
  dispatcher_id text NOT NULL,
  status text NOT NULL DEFAULT 'dispatched',
  provider_ref text,
  receipt jsonb,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  PRIMARY KEY (tenant_id, action_attempt_id),
  UNIQUE (tenant_id, action_id, attempt_number),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  CONSTRAINT action_attempts_number_check CHECK (attempt_number >= 1),
  CONSTRAINT action_attempts_dispatcher_check
    CHECK (char_length(btrim(dispatcher_id)) BETWEEN 1 AND 128),
  CONSTRAINT action_attempts_status_check
    CHECK (status IN ('dispatched', 'succeeded', 'failed', 'uncertain', 'cancelled')),
  CONSTRAINT action_attempts_receipt_check CHECK (receipt IS NULL OR jsonb_typeof(receipt) = 'object')
);
ALTER TABLE core.action_attempts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_attempts FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.action_attempts TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.action_attempts');
CREATE POLICY action_attempts_isolation ON core.action_attempts
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.action_reviews (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  review_id uuid NOT NULL DEFAULT gen_random_uuid(),
  action_id uuid NOT NULL,
  reviewer_principal_id uuid REFERENCES core.principals (principal_id),
  predicted_decision text,
  predicted_confidence numeric(5, 4),
  decision text NOT NULL DEFAULT 'pending',
  rationale text,
  decided_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, review_id),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  CONSTRAINT action_reviews_predicted_decision_check
    CHECK (predicted_decision IS NULL OR predicted_decision IN ('approved', 'rejected')),
  CONSTRAINT action_reviews_predicted_confidence_check
    CHECK (predicted_confidence IS NULL OR (predicted_confidence >= 0 AND predicted_confidence <= 1)),
  CONSTRAINT action_reviews_decision_check
    CHECK (decision IN ('pending', 'approved', 'rejected', 'expired', 'cancelled'))
);
CREATE INDEX action_reviews_pending_idx
  ON core.action_reviews (tenant_id, created_at ASC)
  WHERE decision = 'pending';
ALTER TABLE core.action_reviews OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_reviews FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.action_reviews TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.action_reviews');
CREATE POLICY action_reviews_isolation ON core.action_reviews
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
