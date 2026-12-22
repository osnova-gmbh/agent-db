SET LOCAL check_function_bodies = off;

-- 000600: idempotency records, content-addressed artifacts, intent-before-effect actions,
-- action attempts and action reviews, with their commands.
--
-- Queue rows: core.artifacts.work_item_id, core.actions.work_item_id and
-- core.executions.work_item_id name the core.queue item (tenant_id, item_id) that produced
-- them. The foreign key to core.queue is added here once 000400 defines that table.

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
  run_id uuid,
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
      'cancelled',
      'unknown',
      'reconciliation_required',
      'retry_authorized'
    )
  ),
  CONSTRAINT actions_policy_decision_check CHECK (jsonb_typeof(policy_decision) = 'object'),
  CONSTRAINT actions_result_check CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
  CONSTRAINT actions_version_check CHECK (version >= 1)
);
CREATE INDEX actions_run_lifecycle_idx ON core.actions (tenant_id, run_id, lifecycle);
CREATE INDEX actions_case_idx ON core.actions (tenant_id, case_id) WHERE case_id IS NOT NULL;
-- One action per provider operation identity of a tenant.
CREATE UNIQUE INDEX actions_provider_operation_uidx ON core.actions (
  tenant_id, (intent ->> 'provider'), (intent ->> 'credentialAccount'), (intent ->> 'operation'),
  idempotency_key
) WHERE action_type = 'provider.operation';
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

-- Action capability catalogue: which provider operations a tenant principal holding
-- action.execute may prepare. Host configuration only (coordinator); not tenant data.
CREATE TABLE core.provider_operations (
  provider text NOT NULL,
  operation text NOT NULL,
  idempotent boolean NOT NULL,
  has_status_lookup boolean NOT NULL,
  requires_approval boolean NOT NULL DEFAULT false,
  risk_class text NOT NULL DEFAULT 'low',
  PRIMARY KEY (provider, operation),
  CONSTRAINT provider_operations_provider_check CHECK (char_length(provider) BETWEEN 1 AND 64),
  CONSTRAINT provider_operations_operation_check CHECK (char_length(operation) BETWEEN 1 AND 64),
  CONSTRAINT provider_operations_risk_check CHECK (risk_class IN ('low', 'medium', 'high')),
  CONSTRAINT provider_operations_status_check CHECK (idempotent OR has_status_lookup)
);
ALTER TABLE core.provider_operations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.provider_operations FROM PUBLIC, agentdb_api, agentdb_coordinator;

-- Approval gate on every path that moves an action to 'approved':
--   * the principal named as the action's actor never approves its own action;
--   * an action held by the governance primary gate require_review
--     (policy_decision.gate = 'require_review', the pre-tool hook outcome recorded on the
--     action) is released only when core.governance_may_release_action (020000) says the
--     approving principal is an eligible reviewer.
CREATE FUNCTION core.guard_action_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_principal uuid := core.current_principal_id();
BEGIN
  IF NEW.lifecycle IS DISTINCT FROM 'approved' OR OLD.lifecycle = 'approved' THEN
    RETURN NEW;
  END IF;
  IF v_principal IS NOT NULL AND NEW.intent ->> 'actorPrincipalId' = v_principal::text THEN
    PERFORM core.fail_closed('permission_denied', 'action actor cannot approve');
  END IF;
  IF jsonb_typeof(OLD.policy_decision) = 'object'
     AND OLD.policy_decision ->> 'gate' = 'require_review' THEN
    -- Fail closed while the governance plane does not define the release check.
    IF to_regprocedure('core.governance_may_release_action(uuid,uuid)') IS NULL THEN
      PERFORM core.fail_closed('policy_denied', 'governance review holds the action');
    END IF;
    IF NOT COALESCE(core.governance_may_release_action(OLD.action_id, v_principal), false) THEN
      PERFORM core.fail_closed('policy_denied', 'governance review holds the action');
    END IF;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_action_approval() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_action_approval() FROM PUBLIC;

CREATE TRIGGER action_approval_gate BEFORE UPDATE OF lifecycle ON core.actions
  FOR EACH ROW WHEN (NEW.lifecycle = 'approved')
  EXECUTE FUNCTION core.guard_action_approval();

-- Artifact upload: allocation inserts a 'pending' core.artifacts row (artifact id = upload
-- id) whose storage handle is the lease; finalize marks it 'finalized'. Unknown digest or
-- size at allocation are stored as zero values flagged in metadata.
CREATE FUNCTION core.cmd_allocate_artifact_upload(p_upload_id uuid, p_media_type text,
  p_classification text, p_sha256 text, p_byte_length bigint, p_idempotency_key text,
  p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_digest bytea; v_handle text; v_expires timestamptz := core.now_utc() + interval '15 minutes';
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key,
    p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_classification IS NULL
     OR p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  IF p_byte_length IS NOT NULL AND p_byte_length < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'byteLength');
  END IF;
  v_digest := CASE WHEN p_sha256 IS NULL OR btrim(p_sha256) = '' THEN NULL
    ELSE core.require_sha256(p_sha256) END;
  v_handle := 't/' || v_tenant::text || '/u/' || p_upload_id::text || '/g/1';
  INSERT INTO core.artifacts (tenant_id, artifact_id, content_sha256, byte_size, media_type,
    storage_handle, classification, status, metadata, created_by_principal_id)
  VALUES (v_tenant, p_upload_id, COALESCE(v_digest, decode(repeat('00', 32), 'hex')),
    COALESCE(p_byte_length, 0), btrim(p_media_type), v_handle, p_classification, 'pending',
    jsonb_strip_nulls(jsonb_build_object('expiresAt', v_expires,
      'digestUnknown', CASE WHEN v_digest IS NULL THEN true END,
      'sizeUnknown', CASE WHEN p_byte_length IS NULL THEN true END)),
    v_actor);
  PERFORM core.record_tenant_event(v_tenant, 'artifact.upload.allocated',
    jsonb_build_object('uploadId', p_upload_id, 'sha256', p_sha256, 'byteLength', p_byte_length));
  v_result := jsonb_build_object('uploadId', p_upload_id, 'handle', v_handle, 'generation', 1,
    'expiresAt', v_expires);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, 201,
    v_result, 'upload', p_upload_id);
  RETURN v_result;
END $$;

CREATE FUNCTION core.artifact_resource(p_row core.artifacts) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('artifactId', p_row.artifact_id,
    'sha256', encode(p_row.content_sha256, 'hex'), 'byteLength', p_row.byte_size,
    'mediaType', p_row.media_type, 'classification', p_row.classification,
    'handle', p_row.storage_handle);
$$;

CREATE FUNCTION core.cmd_finalize_artifact_upload(p_upload_id uuid, p_artifact_id uuid,
  p_sha256 text, p_byte_length bigint, p_idempotency_key text, p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_digest bytea; v_row core.artifacts%ROWTYPE; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_digest := core.require_sha256(p_sha256);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key,
    p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_row FROM core.artifacts
   WHERE tenant_id = v_tenant AND artifact_id = p_upload_id FOR UPDATE;
  IF v_row.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'upload'); END IF;
  IF v_row.status <> 'pending' OR (v_row.metadata ->> 'expiresAt')::timestamptz <= core.now_utc() THEN
    PERFORM core.fail_closed('invalid_transition', 'upload');
  END IF;
  IF p_byte_length IS NULL OR p_byte_length < 0
     OR (v_row.metadata -> 'digestUnknown') IS NULL AND v_row.content_sha256 <> v_digest
     OR (v_row.metadata -> 'sizeUnknown') IS NULL AND v_row.byte_size <> p_byte_length THEN
    PERFORM core.fail_closed('validation_failed', 'upload commitment');
  END IF;
  UPDATE core.artifacts SET content_sha256 = v_digest, byte_size = p_byte_length,
      status = 'finalized', finalized_at = clock_timestamp(),
      metadata = metadata - 'digestUnknown' - 'sizeUnknown' - 'expiresAt'
   WHERE tenant_id = v_tenant AND artifact_id = p_upload_id
   RETURNING * INTO v_row;
  PERFORM core.record_tenant_event(v_tenant, 'artifact.finalized',
    jsonb_build_object('artifactId', v_row.artifact_id, 'sha256', p_sha256));
  v_result := core.artifact_resource(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, 200,
    v_result, 'artifact', v_row.artifact_id);
  RETURN v_result;
END $$;

CREATE FUNCTION core.cmd_get_artifact(p_artifact_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_row core.artifacts%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_row FROM core.artifacts
   WHERE artifact_id = p_artifact_id AND tenant_id = core.current_tenant_id() AND status = 'finalized';
  IF v_row.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'artifact'); END IF;
  RETURN core.artifact_resource(v_row);
END $$;

-- Upload lease read used by the content PUT.
CREATE FUNCTION core.get_artifact_upload(p_upload_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_row core.artifacts%ROWTYPE; v_expires timestamptz;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_row FROM core.artifacts
   WHERE artifact_id = p_upload_id AND tenant_id = core.current_tenant_id();
  IF v_row.artifact_id IS NULL THEN RETURN '{}'::jsonb; END IF;
  v_expires := (v_row.metadata ->> 'expiresAt')::timestamptz;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'handle', v_row.storage_handle,
    'sha256', CASE WHEN (v_row.metadata -> 'digestUnknown') IS NULL
      THEN encode(v_row.content_sha256, 'hex') END,
    'byteLength', CASE WHEN (v_row.metadata -> 'sizeUnknown') IS NULL THEN v_row.byte_size END,
    'lifecycle', CASE v_row.status WHEN 'pending' THEN 'allocated' ELSE v_row.status END,
    'expiresAt', v_expires,
    'expired', COALESCE(v_expires <= core.now_utc(), false)));
END $$;

-- Retention of expired, never-finalized uploads (coordinator): each claimed row turns
-- 'deleted' with an audited claim id; the coordinator then deletes the stored bytes.
CREATE FUNCTION core.cmd_claim_orphan_artifacts(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  v_row core.artifacts; v_claim uuid; v_audit uuid; v_claims jsonb := '[]'::jsonb;
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR v_row IN SELECT * FROM core.artifacts a
      WHERE a.status = 'pending' AND (a.metadata->>'expiresAt')::timestamptz <= core.now_utc()
        AND NOT EXISTS (SELECT FROM core.artifacts o WHERE o.storage_handle = a.storage_handle
          AND o.artifact_id <> a.artifact_id AND o.status <> 'deleted')
      ORDER BY a.created_at, a.artifact_id
      LIMIT GREATEST(COALESCE(p_limit, 20), 1)
      FOR UPDATE SKIP LOCKED
  LOOP
    v_claim := gen_random_uuid();
    v_audit := core.record_tenant_event(v_row.tenant_id, 'artifact.orphan.claimed',
      jsonb_build_object('claimId', v_claim, 'uploadId', v_row.artifact_id, 'generation', 1));
    UPDATE core.artifacts SET status = 'deleted',
      metadata = metadata || jsonb_build_object('retentionClaimId', v_claim, 'auditId', v_audit)
     WHERE tenant_id = v_row.tenant_id AND artifact_id = v_row.artifact_id;
    v_claims := v_claims || jsonb_build_array(jsonb_build_object(
      'handle', v_row.storage_handle, 'retentionClaimId', v_claim, 'auditId', v_audit));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN v_claims;
END $$;

-- A finalized artifact of the tenant. Finalized rows never change content (only pending
-- uploads are claimed for retention), so no row lock is taken.
CREATE FUNCTION core.require_finalized_artifact(p_tenant uuid, p_artifact uuid,
  p_sha256 bytea DEFAULT NULL) RETURNS core.artifacts
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE a core.artifacts;
BEGIN
  SELECT * INTO a FROM core.artifacts WHERE tenant_id = p_tenant AND artifact_id = p_artifact
    AND status = 'finalized' AND (p_sha256 IS NULL OR content_sha256 = p_sha256);
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'artifact'); END IF;
  RETURN a;
END $$;

CREATE FUNCTION core.artifact_commitment(p_tenant uuid, p_artifact uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('artifactId', artifact_id, 'sha256', encode(content_sha256, 'hex'),
    'byteLength', byte_size, 'mediaType', media_type)
  FROM core.artifacts WHERE tenant_id = p_tenant AND artifact_id = p_artifact;
$$;

-- Exact commitments of finalized tenant artifacts, sorted by artifact id.
CREATE FUNCTION core.validate_input_attachments(p_attachments jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_item jsonb; v_art core.artifacts; v_seen uuid[] := '{}'; v_id uuid; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  IF p_attachments IS NULL OR jsonb_typeof(p_attachments) <> 'array'
     OR jsonb_array_length(p_attachments) > 32 THEN
    PERFORM core.fail_closed('validation_failed', 'input attachments');
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_attachments) LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NOT (v_item ?& ARRAY['artifactId', 'sha256', 'byteLength', 'mediaType'])
       OR (SELECT count(*) FROM jsonb_object_keys(v_item)) <> 4
       OR jsonb_typeof(v_item -> 'artifactId') <> 'string' OR jsonb_typeof(v_item -> 'sha256') <> 'string'
       OR jsonb_typeof(v_item -> 'mediaType') <> 'string' OR jsonb_typeof(v_item -> 'byteLength') <> 'number'
       OR (v_item ->> 'byteLength') !~ '^[0-9]+$' OR (v_item ->> 'byteLength')::numeric > 5000000
       OR (v_item ->> 'artifactId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      PERFORM core.fail_closed('validation_failed', 'input attachment commitment');
    END IF;
    v_id := (v_item ->> 'artifactId')::uuid;
    IF v_id = ANY (v_seen) THEN
      PERFORM core.fail_closed('validation_failed', 'duplicate input attachment');
    END IF;
    v_seen := array_append(v_seen, v_id);
    v_art := core.require_finalized_artifact(core.current_tenant_id(), v_id,
      core.require_sha256(v_item ->> 'sha256'));
    IF v_art.byte_size IS DISTINCT FROM (v_item ->> 'byteLength')::bigint
       OR v_art.media_type IS DISTINCT FROM v_item ->> 'mediaType' THEN
      PERFORM core.fail_closed('validation_failed', 'input attachment commitment');
    END IF;
  END LOOP;
  SELECT COALESCE(jsonb_agg(value ORDER BY value ->> 'artifactId'), '[]'::jsonb) INTO v_result
    FROM jsonb_array_elements(p_attachments);
  RETURN v_result;
END $$;

-- Action JSON and events. The stored lifecycle vocabulary is mapped to the API at the
-- boundary (awaiting_approval = review_required, dispatching = dispatched).
CREATE FUNCTION core.action_api_lifecycle(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE p WHEN 'review_required' THEN 'awaiting_approval' WHEN 'dispatched' THEN 'dispatching'
    ELSE p END;
$$;

CREATE FUNCTION core.action_json(p_row core.actions) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'actionId', p_row.action_id,
    'lifecycle', core.action_api_lifecycle(p_row.lifecycle),
    'version', p_row.version,
    'caseId', p_row.case_id,
    'provider', p_row.intent ->> 'provider',
    'credentialAccount', p_row.intent ->> 'credentialAccount',
    'operation', p_row.intent ->> 'operation',
    'idempotencyKey', p_row.idempotency_key,
    'requiresApproval', COALESCE((p_row.policy_decision -> 'requiresApproval')::boolean,
      p_row.action_type = 'provider.approve'),
    'riskClass', p_row.risk_tier,
    'inputSha256', p_row.intent ->> 'inputSha256',
    'compensatesActionId', p_row.intent ->> 'compensatesActionId',
    'inputArtifact', core.artifact_commitment(p_row.tenant_id, (p_row.intent ->> 'inputArtifactId')::uuid),
    'inputAttachments', p_row.intent -> 'inputAttachments',
    'evidenceArtifacts', CASE WHEN p_row.evidence_artifact_id IS NULL THEN '[]'::jsonb
      ELSE jsonb_build_array(core.artifact_commitment(p_row.tenant_id, p_row.evidence_artifact_id)) END
  ));
$$;

CREATE FUNCTION core.record_action_event(p_tenant uuid, p_type text, p_payload jsonb,
  p_action uuid, p_case uuid, p_run uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_event uuid := gen_random_uuid();
BEGIN
  INSERT INTO core.events (tenant_id, event_id, event_type, case_id, run_id, action_id,
    actor_principal_id, request_id, payload, payload_sha256)
  VALUES (p_tenant, v_event, p_type, p_case, p_run, p_action, core.current_principal_id(),
    NULLIF(current_setting('agentdb.request_id', true), ''), p_payload,
    sha256(convert_to(p_payload::text, 'UTF8')));
  RETURN v_event;
END $$;

-- The operation must be in the catalogue and the caller must hold an unscoped action.execute.
CREATE FUNCTION core.require_action_capability(p_provider text, p_operation text)
RETURNS core.provider_operations
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE v_op core.provider_operations;
BEGIN
  SELECT * INTO v_op FROM core.provider_operations WHERE provider = p_provider AND operation = p_operation;
  IF v_op.provider IS NULL THEN PERFORM core.fail_closed('capability_not_installed', p_operation); END IF;
  IF NOT v_op.idempotent AND NOT v_op.has_status_lookup THEN
    PERFORM core.fail_closed('capability_not_installed', 'status lookup required');
  END IF;
  IF NOT EXISTS (SELECT FROM core.capability_grants g WHERE g.tenant_id = core.current_tenant_id()
      AND g.principal_id = core.current_principal_id() AND g.revoked_at IS NULL
      AND NOT (g.scope ? 'moduleKey') AND g.capability = 'action.execute') THEN
    PERFORM core.fail_closed('capability_not_installed', 'action.execute');
  END IF;
  RETURN v_op;
END $$;

-- A case action needs the case, any other action an active membership of the tenant.
CREATE FUNCTION core.lock_tenant_action(p_action uuid) RETURNS core.actions
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_row core.actions; v_tenant uuid := core.current_tenant_id();
BEGIN
  SELECT * INTO v_row FROM core.actions WHERE tenant_id = v_tenant AND action_id = p_action FOR UPDATE;
  IF v_row.action_id IS NULL THEN PERFORM core.fail_closed('not_found', 'action'); END IF;
  IF v_row.case_id IS NOT NULL THEN
    PERFORM core.require_case_participant(v_row.case_id);
  ELSIF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = v_tenant
      AND m.principal_id = core.current_principal_id() AND m.revoked_at IS NULL) THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  RETURN v_row;
END $$;

-- Host configuration of the action capability catalogue; an installed operation is immutable.
CREATE FUNCTION core.cmd_configure_provider_operation(p_provider text, p_operation text,
  p_idempotent boolean, p_status boolean, p_approval boolean, p_risk text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_existing core.provider_operations;
BEGIN
  SELECT * INTO v_existing FROM core.provider_operations WHERE provider = p_provider AND operation = p_operation;
  IF FOUND AND (v_existing.idempotent IS DISTINCT FROM p_idempotent
      OR v_existing.has_status_lookup IS DISTINCT FROM p_status
      OR v_existing.requires_approval IS DISTINCT FROM p_approval
      OR v_existing.risk_class IS DISTINCT FROM p_risk) THEN
    PERFORM core.fail_closed('idempotency_conflict', 'immutable provider operation');
  END IF;
  INSERT INTO core.provider_operations VALUES (p_provider, p_operation, p_idempotent, p_status,
    p_approval, p_risk) ON CONFLICT DO NOTHING;
END $$;

-- Tenant-scope preparation. Worker actions go through the protected action path.
CREATE FUNCTION core.cmd_prepare_action(p_action_id uuid, p_provider text,
  p_credential_account text, p_operation text, p_action_key text, p_input_sha256 text,
  p_case_id uuid, p_execution_id uuid, p_compensates_action_id uuid, p_generation integer,
  p_idempotency_key text, p_request_hash bytea, p_input_artifact_id uuid DEFAULT NULL,
  p_input_attachments jsonb DEFAULT '[]'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_op core.provider_operations; v_digest bytea; v_exec core.executions; v_case uuid := p_case_id;
  v_art core.artifacts; v_refs jsonb := '[]'::jsonb; v_existing core.actions; v_row core.actions;
  v_intent jsonb; v_lifecycle text; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  IF p_input_artifact_id IS NULL AND COALESCE(p_input_attachments, '[]'::jsonb) <> '[]'::jsonb THEN
    PERFORM core.fail_closed('validation_failed', 'action manifest required');
  END IF;
  IF p_execution_id IS NOT NULL THEN
    SELECT * INTO v_exec FROM core.executions WHERE tenant_id = v_tenant AND execution_id = p_execution_id;
    IF v_exec.execution_id IS NULL THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
    SELECT r.case_id INTO v_case FROM core.runs r
     WHERE r.tenant_id = v_tenant AND r.run_id = v_exec.run_id;
    IF p_case_id IS NOT NULL AND p_case_id IS DISTINCT FROM v_case THEN
      PERFORM core.fail_closed('validation_failed', 'case mismatch');
    END IF;
  END IF;
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.prepare', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_op := core.require_action_capability(p_provider, p_operation);
  v_digest := core.require_sha256(p_input_sha256);
  IF char_length(COALESCE(p_credential_account, '')) NOT BETWEEN 1 AND 128
     OR char_length(COALESCE(p_action_key, '')) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed', 'provider operation identity');
  END IF;
  IF v_case IS NOT NULL THEN PERFORM core.require_case_participant(v_case); END IF;
  IF p_compensates_action_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.actions
      WHERE tenant_id = v_tenant AND action_id = p_compensates_action_id) THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  IF p_input_artifact_id IS NOT NULL THEN
    v_refs := core.validate_input_attachments(COALESCE(p_input_attachments, '[]'::jsonb));
    v_art := core.require_finalized_artifact(v_tenant, p_input_artifact_id);
    IF v_art.content_sha256 IS DISTINCT FROM v_digest OR v_art.media_type <> 'application/json'
       OR v_art.byte_size > 1000000 THEN
      PERFORM core.fail_closed('validation_failed', 'action manifest commitment');
    END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    v_tenant::text || p_provider || p_credential_account || p_operation || p_action_key, 1));
  SELECT * INTO v_existing FROM core.actions
   WHERE tenant_id = v_tenant AND action_type = 'provider.operation'
     AND intent ->> 'provider' = p_provider AND intent ->> 'credentialAccount' = p_credential_account
     AND intent ->> 'operation' = p_operation AND idempotency_key = p_action_key
   FOR UPDATE;
  IF v_existing.action_id IS NOT NULL THEN
    IF v_existing.intent_sha256 IS DISTINCT FROM v_digest THEN
      PERFORM core.fail_closed('idempotency_conflict', 'provider operation reused');
    END IF;
    IF v_existing.intent ->> 'inputArtifactId' IS DISTINCT FROM p_input_artifact_id::text
       OR COALESCE(v_existing.intent -> 'inputAttachments', '[]'::jsonb) IS DISTINCT FROM v_refs THEN
      PERFORM core.fail_closed('idempotency_conflict', 'action artifacts');
    END IF;
    v_result := core.action_json(v_existing);
    PERFORM core.finish_idempotency(v_tenant, v_actor, 'actions.prepare', p_idempotency_key, 201,
      v_result, 'action', v_existing.action_id);
    RETURN v_result;
  END IF;
  v_lifecycle := CASE WHEN v_op.requires_approval THEN 'review_required' ELSE 'prepared' END;
  v_intent := jsonb_strip_nulls(jsonb_build_object('provider', p_provider,
    'credentialAccount', p_credential_account, 'operation', p_operation,
    'idempotencyKey', p_action_key, 'inputSha256', encode(v_digest, 'hex'),
    'actorPrincipalId', v_actor, 'compensatesActionId', p_compensates_action_id,
    'inputArtifactId', p_input_artifact_id,
    'inputAttachments', CASE WHEN p_input_artifact_id IS NOT NULL THEN v_refs END));
  INSERT INTO core.actions (tenant_id, action_id, case_id, run_id, work_item_id, execution_id,
    action_type, idempotency_key, intent, intent_sha256, risk_tier, lifecycle, policy_decision)
  VALUES (v_tenant, p_action_id, v_case, v_exec.run_id, v_exec.work_item_id, v_exec.execution_id,
    'provider.operation', p_action_key, v_intent, v_digest, v_op.risk_class, v_lifecycle,
    jsonb_build_object('requiresApproval', v_op.requires_approval))
  RETURNING * INTO v_row;
  PERFORM core.record_action_event(v_tenant, 'action.prepared', jsonb_build_object(
    'actionId', p_action_id, 'provider', p_provider, 'operation', p_operation,
    'lifecycle', core.action_api_lifecycle(v_lifecycle), 'inputSha256', encode(v_digest, 'hex')),
    p_action_id, v_case, v_exec.run_id);
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'actions.prepare', p_idempotency_key, 201,
    v_result, 'action', p_action_id);
  RETURN v_result;
END $$;

-- Approve, reject, cancel and reconciliation. Approval and rejection need an active member
-- holding an unscoped action.approve; core.guard_action_approval then applies the actor and
-- governance checks. A tenant administrator may move an action awaiting approval to
-- read-only reconciliation.
CREATE FUNCTION core.cmd_transition_action(p_action uuid, p_version bigint, p_lifecycle text,
  p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
  v_row core.actions; v_replay jsonb; v_result jsonb; v_event text; v_payload jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  IF p_lifecycle IN ('approved', 'rejected') AND NOT EXISTS (SELECT FROM core.principals p
      JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = v_tenant
      JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = v_tenant
     WHERE p.principal_id = v_actor AND p.status = 'active' AND m.revoked_at IS NULL
       AND m.valid_from <= core.now_utc() AND (m.valid_until IS NULL OR m.valid_until > core.now_utc())
       AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability = 'action.approve') THEN
    PERFORM core.fail_closed('permission_denied', 'action approver');
  END IF;
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.transition', p_key, p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_row := core.lock_tenant_action(p_action);
  IF p_lifecycle = 'reconciliation_required' AND v_row.lifecycle = 'review_required' THEN
    IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = v_tenant
        AND m.principal_id = v_actor AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL
        AND m.valid_from <= core.now_utc() AND (m.valid_until IS NULL OR m.valid_until > core.now_utc())) THEN
      PERFORM core.fail_closed('permission_denied', 'tenant administrator required');
    END IF;
    IF v_row.version IS DISTINCT FROM p_version THEN
      PERFORM core.fail_closed('version_conflict', 'review resolution');
    END IF;
    v_event := 'action.reconciliation_required';
    v_payload := jsonb_build_object('actionId', p_action, 'lifecycle', 'reconciliation_required',
      'reason', 'authorized_review_resolution');
  ELSE
    IF v_row.version IS DISTINCT FROM p_version THEN
      PERFORM core.fail_closed('version_conflict', 'action version');
    END IF;
    IF p_lifecycle = 'approved' AND v_row.lifecycle = 'review_required' THEN
      v_event := 'action.approved';
    ELSIF p_lifecycle = 'rejected' AND v_row.lifecycle = 'review_required' THEN
      v_event := 'action.rejected';
    ELSIF p_lifecycle = 'cancelled'
      AND v_row.lifecycle IN ('prepared', 'review_required', 'approved', 'retry_authorized') THEN
      v_event := 'action.cancelled';
    ELSIF p_lifecycle = 'reconciliation_required' AND v_row.lifecycle = 'unknown' THEN
      v_event := 'action.reconciliation_required';
    ELSE
      PERFORM core.fail_closed('invalid_transition', core.action_api_lifecycle(v_row.lifecycle));
    END IF;
    v_payload := jsonb_build_object('actionId', p_action, 'lifecycle', p_lifecycle);
  END IF;
  UPDATE core.actions SET lifecycle = p_lifecycle, version = version + 1, updated_at = clock_timestamp(),
      settled_at = CASE WHEN p_lifecycle IN ('rejected', 'cancelled') THEN clock_timestamp() END
   WHERE tenant_id = v_tenant AND action_id = p_action RETURNING * INTO v_row;
  PERFORM core.record_action_event(v_tenant, v_event, v_payload, p_action, v_row.case_id, v_row.run_id);
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'actions.transition', p_key, 200, v_result,
    'action', p_action);
  RETURN v_result;
END $$;

CREATE FUNCTION core.cmd_compensate_action(p_action_id uuid, p_new_action_id uuid,
  p_expected_version bigint, p_input_sha256 text, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_row core.actions; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.compensate', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_row := core.lock_tenant_action(p_action_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'action version');
  END IF;
  IF v_row.lifecycle NOT IN ('succeeded', 'failed', 'unknown', 'reconciliation_required') THEN
    PERFORM core.fail_closed('invalid_transition', core.action_api_lifecycle(v_row.lifecycle));
  END IF;
  v_result := core.cmd_prepare_action(p_new_action_id, v_row.intent ->> 'provider',
    v_row.intent ->> 'credentialAccount', 'compensate', 'compensate:' || p_action_id::text,
    p_input_sha256, v_row.case_id, NULL, p_action_id, NULL, p_idempotency_key || ':prep', p_request_hash);
  PERFORM core.record_action_event(v_tenant, 'action.compensated', jsonb_build_object(
    'actionId', p_action_id, 'compensationActionId', v_result ->> 'actionId'),
    p_action_id, v_row.case_id, v_row.run_id);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'actions.compensate', p_idempotency_key, 201,
    v_result, 'action', (v_result ->> 'actionId')::uuid);
  RETURN v_result;
END $$;

-- An attempt reads only the actions its own queue item prepared.
CREATE FUNCTION core.cmd_get_worker_action(p_attempt_id uuid, p_action_id uuid, p_token text,
  p_provider text DEFAULT NULL, p_account text DEFAULT NULL, p_operation text DEFAULT NULL,
  p_key text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_work uuid; v_action core.actions;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt_id, p_token);
  SELECT work_item_id INTO v_work FROM core.work_attempts
   WHERE tenant_id = core.current_tenant_id() AND attempt_id = p_attempt_id;
  SELECT a.* INTO v_action FROM core.actions a
   WHERE a.tenant_id = core.current_tenant_id() AND a.work_item_id = v_work
     AND ((p_action_id IS NOT NULL AND a.action_id = p_action_id)
       OR (p_action_id IS NULL AND a.intent ->> 'provider' = p_provider
         AND a.intent ->> 'credentialAccount' = p_account AND a.intent ->> 'operation' = p_operation
         AND a.idempotency_key = p_key));
  IF v_action.action_id IS NULL THEN PERFORM core.fail_closed('not_found', 'action'); END IF;
  RETURN core.action_json(v_action);
END $$;

-- A governed worker action named a v1 governance snapshot. v2 governs actions through the
-- pre-tool hook (020000) and records its gate on core.actions.policy_decision, so a snapshot
-- preparation is refused after the live execution check.
CREATE FUNCTION core.cmd_prepare_governed_action(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('worker');
  IF jsonb_typeof(p) IS DISTINCT FROM 'object'
     OR (p ->> 'executionId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(p -> 'generation') IS DISTINCT FROM 'number' THEN
    PERFORM core.fail_closed('validation_failed', 'governed action');
  END IF;
  PERFORM core.live_worker_execution((p ->> 'executionId')::uuid, (p ->> 'generation')::integer);
  PERFORM core.fail_closed('validation_failed', 'governed action snapshot');
  RETURN NULL;
END $$;

-- Ownership and grants of this file's functions.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'core'::regnamespace
    AND p.proname IN ('cmd_allocate_artifact_upload', 'artifact_resource',
      'cmd_finalize_artifact_upload', 'cmd_get_artifact', 'get_artifact_upload',
      'cmd_claim_orphan_artifacts', 'require_finalized_artifact', 'artifact_commitment',
      'validate_input_attachments', 'action_api_lifecycle', 'action_json', 'record_action_event',
      'require_action_capability', 'lock_tenant_action', 'cmd_configure_provider_operation',
      'cmd_prepare_action', 'cmd_transition_action', 'cmd_compensate_action',
      'cmd_get_worker_action', 'cmd_prepare_governed_action') LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION
  core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea),
  core.artifact_resource(core.artifacts),
  core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea),
  core.cmd_get_artifact(uuid),
  core.get_artifact_upload(uuid)
  TO agentdb_api, agentdb_coordinator;
GRANT EXECUTE ON FUNCTION
  core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea, uuid, jsonb),
  core.cmd_transition_action(uuid, bigint, text, text, bytea),
  core.cmd_prepare_governed_action(jsonb, text, bytea),
  core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea),
  core.cmd_get_worker_action(uuid, uuid, text, text, text, text, text)
  TO agentdb_api;
GRANT EXECUTE ON FUNCTION
  core.cmd_claim_orphan_artifacts(integer),
  core.cmd_configure_provider_operation(text, text, boolean, boolean, boolean, text)
  TO agentdb_coordinator;

-- Provider callback route stays fail-closed (no provider dispatch in v2); removed with its route in a follow-up.
CREATE OR REPLACE FUNCTION core.cmd_provider_callback(
  p_provider text,
  p_account text,
  p_operation text,
  p_key text,
  p_delivery text,
  p_result text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.fail_closed('not_found', 'provider callback action');
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  TO agentdb_api, agentdb_coordinator;
