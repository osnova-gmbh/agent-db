-- Restore the action, context manifest and provider dispatch commands that the API and the
-- coordinator still call (POST /v1/actions/{id}/approve failed with "function
-- core.cmd_transition_action does not exist"). Ported from the last pre-baseline definitions
-- (000049, 000051, 000054, 000056-000058, 000072, 000078, 000112, 000114, 000130, 000142,
-- 000145, 000182) onto the timestamp baseline:
--   * the request context is the transaction GUCs; tenant isolation is forced RLS plus
--     explicit tenant_id predicates; events are flat core.events rows carrying the case and
--     action ids; the removed core.objects registry and core.outbox_messages are not used;
--   * a provider action is a core.actions row of action_type 'provider.operation': provider,
--     credential account, operation, input commitment, actor and compensated action live in
--     the immutable intent (the protected worker path writes the same keys), the input
--     commitment is intent_sha256, risk_class is risk_tier and requiresApproval is recorded
--     in policy_decision. A tenant-prepared action belongs to no run, so run_id is optional;
--   * the baseline stores its own lifecycle vocabulary; the API vocabulary is mapped at the
--     boundary (awaiting_approval = review_required, dispatching = dispatched; an action
--     attempt is active while its status is dispatched). The pre-baseline states unknown,
--     reconciliation_required and retry_authorized are added to the baseline constraint;
--   * an artifact upload is a pending core.artifacts row (upload id = artifact id); provider
--     evidence uploads carry their provider attempt in the artifact metadata, as execution
--     uploads carry their execution;
--   * the worker that prepared an action is the action's work_item_id (no binding table);
--   * a case is reached by its owner or an active participant (core.require_case_participant).
-- Not restored here: worker-scope preparation through cmd_prepare_action (the API routes a
-- worker action to the protected action path) and the producers that mint provider dispatch
-- authority (action dispatch claims), so every provider dispatch credential is refused until
-- those are restored. cmd_prepare_governed_action keeps its live execution check and then
-- fails closed: the governance snapshot, policy evaluation and module hook tables it needs
-- do not exist on the baseline.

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

-- Host configuration: aliases for the same external writer MUST share resource_key.
CREATE TABLE core.provider_account_resources (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  provider text NOT NULL,
  credential_account text NOT NULL,
  resource_key text NOT NULL CHECK (length(resource_key) BETWEEN 1 AND 256),
  PRIMARY KEY (tenant_id, provider, credential_account)
);
ALTER TABLE core.provider_account_resources OWNER TO agentdb_owner;

ALTER TABLE core.actions ALTER COLUMN run_id DROP NOT NULL;
ALTER TABLE core.actions ADD COLUMN current_attempt_id uuid;
ALTER TABLE core.actions DROP CONSTRAINT actions_lifecycle_check;
ALTER TABLE core.actions ADD CONSTRAINT actions_lifecycle_check CHECK (
  lifecycle IN (
    'prepared', 'review_required', 'approved', 'dispatched', 'succeeded', 'failed', 'rejected',
    'cancelled', 'unknown', 'reconciliation_required', 'retry_authorized'
  )
);
-- One action per provider operation identity of a tenant (pre-baseline unique index).
CREATE UNIQUE INDEX actions_provider_operation_uidx ON core.actions (
  tenant_id, (intent ->> 'provider'), (intent ->> 'credentialAccount'), (intent ->> 'operation'),
  idempotency_key
) WHERE action_type = 'provider.operation';
CREATE INDEX actions_case_idx ON core.actions (tenant_id, case_id) WHERE case_id IS NOT NULL;
ALTER TABLE core.action_attempts ADD COLUMN kind text NOT NULL DEFAULT 'dispatch'
  CONSTRAINT action_attempts_kind_check CHECK (kind IN ('dispatch', 'reconciliation'));
ALTER TABLE core.actions ADD CONSTRAINT actions_current_attempt_fk
  FOREIGN KEY (tenant_id, current_attempt_id)
  REFERENCES core.action_attempts (tenant_id, action_attempt_id);

CREATE TABLE core.provider_resource_ownership (
  resource_key text PRIMARY KEY,
  tenant_id uuid NOT NULL,
  action_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  quarantined boolean NOT NULL DEFAULT false,
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.action_attempts (tenant_id, action_attempt_id)
);
ALTER TABLE core.provider_resource_ownership OWNER TO agentdb_owner;

CREATE TABLE core.provider_dispatch_authorities (
  tenant_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  token_hash bytea NOT NULL,
  resource_key text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  receipt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.action_attempts (tenant_id, action_attempt_id),
  CHECK (octet_length(token_hash) = 32)
);
ALTER TABLE core.provider_dispatch_authorities OWNER TO agentdb_owner;

CREATE TABLE core.action_evidence_artifacts (
  tenant_id uuid NOT NULL,
  action_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  artifact_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, action_id, attempt_id, artifact_id),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.action_attempts (tenant_id, action_attempt_id),
  FOREIGN KEY (tenant_id, artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id)
);
ALTER TABLE core.action_evidence_artifacts OWNER TO agentdb_owner;

-- Versioned context items, immutable manifests and compiled snapshots (000051).
CREATE TABLE core.context_items (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  item_id uuid NOT NULL,
  item_version integer NOT NULL,
  authority_class text NOT NULL,
  slot text,
  provenance text NOT NULL,
  classification text NOT NULL,
  classification_registry_version integer NOT NULL DEFAULT 1,
  purpose text,
  content text,
  artifact_id uuid,
  content_sha256 bytea NOT NULL,
  byte_length bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, item_id, item_version),
  CONSTRAINT context_items_version_check CHECK (item_version >= 1),
  CONSTRAINT context_items_authority_check CHECK (authority_class IN (
    'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'
  )),
  CONSTRAINT context_items_class_check
    CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT context_items_registry_check CHECK (classification_registry_version >= 1),
  CONSTRAINT context_items_sha256_check CHECK (octet_length(content_sha256) = 32),
  CONSTRAINT context_items_length_check CHECK (byte_length >= 0),
  CONSTRAINT context_items_inline_check
    CHECK (content IS NULL OR octet_length(convert_to(content, 'UTF8')) <= 65536),
  CONSTRAINT context_items_body_check CHECK ((content IS NULL) <> (artifact_id IS NULL)),
  CONSTRAINT context_items_provenance_check CHECK (char_length(provenance) BETWEEN 1 AND 256),
  CONSTRAINT context_items_slot_check CHECK (slot IS NULL OR char_length(slot) BETWEEN 1 AND 128),
  FOREIGN KEY (tenant_id, artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id)
);
ALTER TABLE core.context_items OWNER TO agentdb_owner;

CREATE TABLE core.context_manifests (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  manifest_id uuid NOT NULL,
  case_id uuid,
  max_classification text NOT NULL,
  classification_registry_version integer NOT NULL DEFAULT 1,
  purpose text,
  budget_bytes bigint NOT NULL,
  budget_items integer NOT NULL,
  budget_tokens integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, manifest_id),
  CONSTRAINT context_manifests_class_check
    CHECK (max_classification IN ('public', 'internal', 'confidential', 'restricted')),
  CONSTRAINT context_manifests_registry_check CHECK (classification_registry_version >= 1),
  CONSTRAINT context_manifests_budget_bytes_check CHECK (budget_bytes >= 0),
  CONSTRAINT context_manifests_budget_items_check CHECK (budget_items >= 0),
  CONSTRAINT context_manifests_budget_tokens_check CHECK (budget_tokens >= 0),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id)
);
ALTER TABLE core.context_manifests OWNER TO agentdb_owner;

CREATE TABLE core.context_manifest_items (
  tenant_id uuid NOT NULL,
  manifest_id uuid NOT NULL,
  position integer NOT NULL,
  item_id uuid NOT NULL,
  item_version integer NOT NULL,
  authority_class text NOT NULL,
  PRIMARY KEY (tenant_id, manifest_id, position),
  CONSTRAINT context_manifest_items_position_check CHECK (position >= 1),
  FOREIGN KEY (tenant_id, manifest_id) REFERENCES core.context_manifests (tenant_id, manifest_id),
  FOREIGN KEY (tenant_id, item_id, item_version)
    REFERENCES core.context_items (tenant_id, item_id, item_version)
);
ALTER TABLE core.context_manifest_items OWNER TO agentdb_owner;

CREATE TABLE core.compiled_context_snapshots (
  tenant_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  manifest_id uuid NOT NULL,
  rendered_sha256 bytea NOT NULL,
  rendered_byte_length bigint NOT NULL,
  item_versions jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, snapshot_id),
  CONSTRAINT compiled_context_snapshots_sha256_check CHECK (octet_length(rendered_sha256) = 32),
  CONSTRAINT compiled_context_snapshots_length_check CHECK (rendered_byte_length >= 0),
  FOREIGN KEY (tenant_id, manifest_id) REFERENCES core.context_manifests (tenant_id, manifest_id)
);
ALTER TABLE core.compiled_context_snapshots OWNER TO agentdb_owner;

-- Only the SECURITY DEFINER commands below read or write the new tables.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['context_items', 'context_manifests', 'context_manifest_items',
    'compiled_context_snapshots'] LOOP
    PERFORM core.apply_forced_rls(('core.' || t)::regclass);
    EXECUTE format('CREATE POLICY %I ON core.%I USING (core.tenant_visible(tenant_id)) '
      'WITH CHECK (core.tenant_visible(tenant_id))', t || '_isolation', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['provider_account_resources', 'provider_resource_ownership',
    'provider_dispatch_authorities', 'action_evidence_artifacts'] LOOP
    PERFORM core.apply_forced_rls(('core.' || t)::regclass);
    EXECUTE format('CREATE POLICY %I ON core.%I USING (current_user = %L) WITH CHECK (current_user = %L)',
      t || '_private', t, 'agentdb_owner', 'agentdb_owner');
  END LOOP;
END $$;
-- The tenant purge (20261223000100) reads and deletes a purged tenant's rows of every core
-- table with a tenant_id and row security, and refuses to run on one without its policies.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['action_evidence_artifacts', 'compiled_context_snapshots',
    'context_items', 'context_manifest_items', 'context_manifests', 'provider_account_resources',
    'provider_dispatch_authorities', 'provider_resource_ownership'] LOOP
    EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR SELECT TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(t, 'read'), t);
    EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR DELETE TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(t, 'delete'), t);
  END LOOP;
END $$;
REVOKE ALL ON core.provider_operations, core.provider_account_resources,
  core.provider_resource_ownership, core.provider_dispatch_authorities,
  core.action_evidence_artifacts, core.context_items, core.context_manifests,
  core.context_manifest_items, core.compiled_context_snapshots
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

-- Helpers (000054, 000072, 000112).
CREATE FUNCTION core.classification_rank(p_level text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE p_level WHEN 'public' THEN 1 WHEN 'internal' THEN 2 WHEN 'confidential' THEN 3
    WHEN 'restricted' THEN 4 ELSE 0 END;
$$;
CREATE FUNCTION core.authority_rank(p_class text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE p_class WHEN 'typed_state' THEN 1 WHEN 'command_guards' THEN 2
    WHEN 'user_request' THEN 3 WHEN 'evidence' THEN 4 WHEN 'preferences' THEN 5
    WHEN 'summaries' THEN 6 ELSE 99 END;
$$;
CREATE FUNCTION core.require_inline_utf8(p_content text) RETURNS void
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
BEGIN
  IF p_content IS NOT NULL AND octet_length(convert_to(p_content, 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'inline content exceeds 64KiB');
  END IF;
END $$;

-- A finalized artifact of the tenant, locked against concurrent change (000072).
CREATE FUNCTION core.require_finalized_artifact(p_tenant uuid, p_artifact uuid,
  p_sha256 bytea DEFAULT NULL) RETURNS core.artifacts
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE a core.artifacts;
BEGIN
  SELECT * INTO a FROM core.artifacts WHERE tenant_id = p_tenant AND artifact_id = p_artifact
    AND status = 'finalized' AND (p_sha256 IS NULL OR content_sha256 = p_sha256) FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'artifact'); END IF;
  RETURN a;
END $$;

CREATE FUNCTION core.artifact_commitment(p_tenant uuid, p_artifact uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('artifactId', artifact_id, 'sha256', encode(content_sha256, 'hex'),
    'byteLength', byte_size, 'mediaType', media_type)
  FROM core.artifacts WHERE tenant_id = p_tenant AND artifact_id = p_artifact;
$$;

-- Exact commitments of finalized tenant artifacts, sorted by artifact id (000112).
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

CREATE FUNCTION core.action_api_lifecycle(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE p WHEN 'review_required' THEN 'awaiting_approval' WHEN 'dispatched' THEN 'dispatching'
    ELSE p END;
$$;

-- ActionResource (000054 action_json with the 000114 artifact commitments).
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
    'evidenceArtifacts', COALESCE((SELECT jsonb_agg(core.artifact_commitment(e.tenant_id, e.artifact_id)
        ORDER BY e.artifact_id)
      FROM (SELECT DISTINCT tenant_id, artifact_id FROM core.action_evidence_artifacts
        WHERE tenant_id = p_row.tenant_id AND action_id = p_row.action_id
          AND attempt_id = p_row.current_attempt_id) e), '[]'::jsonb)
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

-- 000054 require_action_capability with the 000182 unscoped capability rule.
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

-- 000054 require_action_access + lock_action: a case action needs the case, any other
-- action an active membership of the tenant.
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

-- Context commands (000056 bodies as last redefined by 000078).
CREATE FUNCTION core.cmd_create_context_item(p_item_id uuid, p_authority_class text,
  p_provenance text, p_classification text, p_purpose text, p_slot text, p_content text,
  p_artifact_id uuid, p_idempotency_key text, p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_version integer; v_art core.artifacts; v_digest bytea; v_bytes bigint; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.items.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_authority_class IS NULL OR p_authority_class NOT IN (
    'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'
  ) THEN PERFORM core.fail_closed('validation_failed', 'authority class'); END IF;
  IF p_classification IS NULL OR p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  IF p_provenance IS NULL OR char_length(btrim(p_provenance)) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed', 'provenance');
  END IF;
  PERFORM core.require_inline_utf8(p_content);
  IF p_content IS NOT NULL AND p_artifact_id IS NOT NULL THEN
    PERFORM core.fail_closed('validation_failed', 'content xor artifact');
  END IF;
  IF p_content IS NULL AND p_artifact_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'content or artifact required');
  END IF;
  IF p_artifact_id IS NOT NULL THEN
    v_art := core.require_finalized_artifact(v_tenant, p_artifact_id);
    IF p_classification IS DISTINCT FROM v_art.classification THEN
      PERFORM core.fail_closed('validation_failed', 'classification');
    END IF;
    v_digest := v_art.content_sha256;
    v_bytes := v_art.byte_size;
  ELSE
    v_digest := sha256(convert_to(p_content, 'UTF8'));
    v_bytes := octet_length(convert_to(p_content, 'UTF8'));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text || p_item_id::text, 51));
  SELECT COALESCE(max(item_version), 0) + 1 INTO v_version
    FROM core.context_items WHERE tenant_id = v_tenant AND item_id = p_item_id;
  INSERT INTO core.context_items (tenant_id, item_id, item_version, authority_class, slot,
    provenance, classification, classification_registry_version, purpose, content, artifact_id,
    content_sha256, byte_length)
  VALUES (v_tenant, p_item_id, v_version, p_authority_class, NULLIF(btrim(p_slot), ''),
    btrim(p_provenance), p_classification, 1, NULLIF(btrim(p_purpose), ''), p_content,
    p_artifact_id, v_digest, v_bytes);
  PERFORM core.record_action_event(v_tenant, 'context.item.created', jsonb_build_object(
    'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
    'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes), NULL, NULL);
  v_result := jsonb_build_object('itemId', p_item_id, 'itemVersion', v_version,
    'authorityClass', p_authority_class, 'classification', p_classification,
    'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes, 'classificationRegistryVersion', 1);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'context.items.create', p_idempotency_key,
    201, v_result, 'context_item', p_item_id);
  RETURN v_result;
END $$;

CREATE FUNCTION core.cmd_create_context_manifest(p_manifest_id uuid, p_case_id uuid,
  p_max_classification text, p_purpose text, p_budget_bytes bigint, p_budget_items integer,
  p_budget_tokens integer, p_item_ids uuid[], p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_item core.context_items; v_used_slots text[] := ARRAY[]::text[]; v_bytes bigint := 0;
  v_count integer := 0; v_pos integer := 0; v_items jsonb := '[]'::jsonb; v_result jsonb;
  v_budget_bytes bigint := COALESCE(p_budget_bytes, 65536);
  v_budget_items integer := COALESCE(p_budget_items, 32);
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.manifests.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_max_classification IS NULL
     OR p_max_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  IF p_case_id IS NOT NULL THEN PERFORM core.require_case_participant(p_case_id); END IF;
  INSERT INTO core.context_manifests (tenant_id, manifest_id, case_id, max_classification,
    classification_registry_version, purpose, budget_bytes, budget_items, budget_tokens)
  VALUES (v_tenant, p_manifest_id, p_case_id, p_max_classification, 1, NULLIF(btrim(p_purpose), ''),
    v_budget_bytes, v_budget_items, COALESCE(p_budget_tokens, 8192));
  FOR v_item IN
    SELECT latest.* FROM (
      SELECT DISTINCT ON (i.item_id) i.* FROM core.context_items i
       WHERE i.tenant_id = v_tenant AND (p_item_ids IS NULL OR i.item_id = ANY (p_item_ids))
         AND core.classification_rank(i.classification) <= core.classification_rank(p_max_classification)
         AND (p_purpose IS NULL OR btrim(p_purpose) = '' OR i.purpose IS NULL OR i.purpose = p_purpose)
       ORDER BY i.item_id, i.item_version DESC) latest
    ORDER BY core.authority_rank(latest.authority_class), latest.created_at, latest.item_id
  LOOP
    IF v_item.slot IS NOT NULL AND v_item.slot = ANY (v_used_slots) THEN CONTINUE; END IF;
    IF v_bytes + v_item.byte_length > v_budget_bytes OR v_count + 1 > v_budget_items THEN CONTINUE; END IF;
    v_pos := v_pos + 1;
    v_count := v_count + 1;
    v_bytes := v_bytes + v_item.byte_length;
    IF v_item.slot IS NOT NULL THEN v_used_slots := array_append(v_used_slots, v_item.slot); END IF;
    INSERT INTO core.context_manifest_items (tenant_id, manifest_id, position, item_id, item_version,
      authority_class)
    VALUES (v_tenant, p_manifest_id, v_pos, v_item.item_id, v_item.item_version, v_item.authority_class);
    v_items := v_items || jsonb_build_array(jsonb_build_object('itemId', v_item.item_id,
      'itemVersion', v_item.item_version, 'authorityClass', v_item.authority_class, 'position', v_pos));
  END LOOP;
  PERFORM core.record_action_event(v_tenant, 'context.manifest.created', jsonb_build_object(
    'manifestId', p_manifest_id, 'itemCount', v_count, 'byteLength', v_bytes), NULL, p_case_id);
  v_result := jsonb_build_object('manifestId', p_manifest_id, 'maxClassification', p_max_classification,
    'classificationRegistryVersion', 1, 'itemCount', v_count, 'byteLength', v_bytes, 'items', v_items);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'context.manifests.create', p_idempotency_key,
    201, v_result, 'manifest', p_manifest_id);
  RETURN v_result;
END $$;

CREATE FUNCTION core.cmd_compile_context_manifest(p_manifest_id uuid, p_snapshot_id uuid,
  p_idempotency_key text, p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_manifest core.context_manifests; v_item core.context_items; v_rendered text := ''; v_line text;
  v_versions jsonb := '[]'::jsonb; v_digest bytea; v_bytes bigint; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.manifests.compile', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_manifest FROM core.context_manifests WHERE tenant_id = v_tenant AND manifest_id = p_manifest_id;
  IF v_manifest.manifest_id IS NULL THEN PERFORM core.fail_closed('not_found', 'manifest'); END IF;
  FOR v_item IN
    SELECT i.* FROM core.context_manifest_items m
      JOIN core.context_items i
        ON i.tenant_id = m.tenant_id AND i.item_id = m.item_id AND i.item_version = m.item_version
     WHERE m.tenant_id = v_tenant AND m.manifest_id = p_manifest_id
     ORDER BY core.authority_rank(m.authority_class), m.position
  LOOP
    IF v_item.artifact_id IS NOT NULL THEN
      v_line := v_item.authority_class || E'\n' || v_item.provenance || E'\nartifact:'
        || encode(v_item.content_sha256, 'hex');
    ELSE
      v_line := v_item.authority_class || E'\n' || v_item.provenance || E'\n' || COALESCE(v_item.content, '');
    END IF;
    IF v_rendered <> '' THEN v_rendered := v_rendered || E'\n\n'; END IF;
    v_rendered := v_rendered || v_line;
    v_versions := v_versions || jsonb_build_array(jsonb_build_object('itemId', v_item.item_id,
      'itemVersion', v_item.item_version, 'authorityClass', v_item.authority_class,
      'sha256', encode(v_item.content_sha256, 'hex')));
  END LOOP;
  v_digest := sha256(convert_to(v_rendered, 'UTF8'));
  v_bytes := octet_length(convert_to(v_rendered, 'UTF8'));
  INSERT INTO core.compiled_context_snapshots (tenant_id, snapshot_id, manifest_id, rendered_sha256,
    rendered_byte_length, item_versions)
  VALUES (v_tenant, p_snapshot_id, p_manifest_id, v_digest, v_bytes, v_versions);
  PERFORM core.record_action_event(v_tenant, 'context.snapshot.compiled', jsonb_build_object(
    'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id, 'sha256', encode(v_digest, 'hex'),
    'byteLength', v_bytes), NULL, v_manifest.case_id);
  v_result := jsonb_build_object('snapshotId', p_snapshot_id, 'manifestId', p_manifest_id,
    'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes, 'canonicalUtf8', v_rendered,
    'itemVersions', v_versions);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'context.manifests.compile', p_idempotency_key,
    200, v_result, 'snapshot', p_snapshot_id);
  RETURN v_result;
END $$;

-- cmd_prepare_action: 000182 (input artifacts, identity lock, unscoped capability) over the
-- 000078 body. Tenant scope only: worker actions go through the protected action path.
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
    SELECT w.case_id INTO v_case FROM core.work_items w
     WHERE w.tenant_id = v_tenant AND w.work_item_id = v_exec.work_item_id;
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

-- cmd_transition_action: 000142 recovery fence over 000182 (unscoped approver capability and
-- the 000130 tenant administrator review resolution) over the 000078 body.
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
    -- 000130: an explicit tenant administrator may restart read-only reconciliation.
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

-- 000114: an attempt reads only the actions its own work item prepared.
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

-- cmd_prepare_governed_action (000176): a governed worker action names the governance
-- snapshot bound to its run. The baseline keeps no governance snapshot store
-- (20261223000600 creates none and fails its snapshot commands closed), so no snapshot can be
-- bound and the command refuses as the final definition refused an unbound snapshot, after
-- the same live execution check.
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

-- Host configuration (000114); workers cannot alter external resource identity.
CREATE FUNCTION core.cmd_configure_provider_resource(p_tenant uuid, p_provider text,
  p_account text, p_resource text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF p_tenant IS NULL OR p_provider IS NULL OR p_account IS NULL OR p_resource IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'provider resource');
  END IF;
  IF EXISTS (SELECT FROM core.provider_account_resources WHERE tenant_id = p_tenant
      AND provider = p_provider AND credential_account = p_account AND resource_key <> p_resource) THEN
    PERFORM core.fail_closed('idempotency_conflict', 'immutable provider resource');
  END IF;
  INSERT INTO core.provider_account_resources VALUES (p_tenant, p_provider, p_account, p_resource)
    ON CONFLICT DO NOTHING;
END $$;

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

-- Provider dispatch authority (000114 as last redefined by 000182). The single-use token is
-- the only credential: the commands read with platform visibility, narrow every read to the
-- attempt's tenant and restore the caller's request context before they return (a failure
-- aborts the transaction or savepoint and with it the changed settings). The pg-boss
-- delivery fence of 000182 belongs to the action delivery queue, which the baseline does not
-- have.
CREATE FUNCTION core.enter_provider_context() RETURNS text[]
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_saved text[] := ARRAY[current_setting('agentdb.scope', true),
  current_setting('agentdb.tenant_id', true)];
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  RETURN v_saved;
END $$;
CREATE FUNCTION core.leave_provider_context(p_saved text[]) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  PERFORM set_config('agentdb.scope', COALESCE(p_saved[1], ''), true);
  PERFORM set_config('agentdb.tenant_id', COALESCE(p_saved[2], ''), true);
END $$;

CREATE FUNCTION core.require_provider_authority(p_attempt uuid, p_token text)
RETURNS core.action_attempts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context();
  v_auth core.provider_dispatch_authorities; v_attempt core.action_attempts; v_action core.actions;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('authentication_required', 'provider authority');
  END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE action_attempt_id = p_attempt;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id
    AND action_id = v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id = v_attempt.tenant_id
    AND attempt_id = p_attempt FOR UPDATE;
  IF v_auth.attempt_id IS NULL OR v_auth.token_hash <> sha256(convert_to(p_token, 'UTF8')) THEN
    PERFORM core.fail_closed('authentication_required', 'provider authority');
  END IF;
  IF v_attempt.status <> 'dispatched' OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
     OR v_auth.expires_at <= clock_timestamp()
     OR v_action.lifecycle NOT IN ('dispatched', 'reconciliation_required') THEN
    PERFORM core.fail_closed('stale_attempt', 'provider authority');
  END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS (SELECT FROM core.principals WHERE principal_id = (v_action.intent ->> 'actorPrincipalId')::uuid
      AND status = 'active') THEN
    PERFORM core.fail_closed('permission_denied', 'provider principal');
  END IF;
  IF NOT EXISTS (SELECT FROM core.capability_grants WHERE tenant_id = v_action.tenant_id
      AND principal_id = (v_action.intent ->> 'actorPrincipalId')::uuid AND NOT (scope ? 'moduleKey')
      AND capability = 'action.execute' AND revoked_at IS NULL) THEN
    PERFORM core.fail_closed('permission_denied', 'provider capability');
  END IF;
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_attempt;
END $$;

CREATE FUNCTION core.cmd_get_provider_dispatch(p_attempt uuid, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context(); v_out jsonb;
  v_attempt core.action_attempts; v_action core.actions; v_auth core.provider_dispatch_authorities;
  v_principal uuid;
BEGIN
  v_attempt := core.require_provider_authority(p_attempt, p_token);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id AND action_id = v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id = v_attempt.tenant_id
    AND attempt_id = p_attempt;
  v_principal := (v_action.intent ->> 'actorPrincipalId')::uuid;
  v_out := core.action_json(v_action) || jsonb_build_object('attemptId', p_attempt,
    'tenantId', v_action.tenant_id, 'principalId', v_principal, 'generation', v_attempt.attempt_number,
    'kind', v_attempt.kind, 'resourceKey', v_auth.resource_key, 'expiresAt', v_auth.expires_at,
    'consumed', v_auth.consumed_at IS NOT NULL,
    'operationConsumed', EXISTS (SELECT FROM core.provider_dispatch_authorities u
      JOIN core.action_attempts t ON t.tenant_id = u.tenant_id AND t.action_attempt_id = u.attempt_id
      WHERE t.tenant_id = v_action.tenant_id AND t.action_id = v_action.action_id AND u.consumed_at IS NOT NULL),
    'requestScope', CASE WHEN EXISTS (SELECT FROM core.pool_workers w WHERE w.principal_id = v_principal
      AND w.status = 'active') THEN 'worker' ELSE 'tenant' END);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

-- 000145 freeze guard over the 000114 body.
CREATE FUNCTION core.cmd_validate_provider_dispatch(p_attempt uuid, p_generation integer,
  p_sha256 text, p_token text, p_consume boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context(); v_out jsonb;
  v_attempt core.action_attempts; v_action core.actions; v_auth core.provider_dispatch_authorities;
  v_owned core.provider_resource_ownership;
BEGIN
  IF p_consume IS NULL THEN PERFORM core.fail_closed('validation_failed', 'provider consume mode'); END IF;
  IF p_consume THEN PERFORM core.queue_require_recovery_active(); END IF;
  v_attempt := core.require_provider_authority(p_attempt, p_token);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id AND action_id = v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id = v_attempt.tenant_id
    AND attempt_id = p_attempt;
  IF v_attempt.attempt_number IS DISTINCT FROM p_generation
     OR v_action.intent_sha256 IS DISTINCT FROM core.require_sha256(p_sha256) THEN
    PERFORM core.fail_closed('stale_attempt', 'provider commitment');
  END IF;
  SELECT * INTO v_owned FROM core.provider_resource_ownership WHERE resource_key = v_auth.resource_key FOR UPDATE;
  IF v_owned.action_id IS DISTINCT FROM v_action.action_id OR v_owned.tenant_id IS DISTINCT FROM v_action.tenant_id
     OR (v_attempt.kind = 'dispatch' AND v_owned.attempt_id IS DISTINCT FROM p_attempt) THEN
    PERFORM core.fail_closed('permission_denied', 'provider resource');
  END IF;
  IF NOT p_consume THEN
    v_out := jsonb_build_object('valid', true, 'consumed', v_auth.consumed_at IS NOT NULL,
      'receiptId', v_auth.receipt_id);
    PERFORM core.leave_provider_context(v_ctx);
    RETURN v_out;
  END IF;
  IF v_attempt.kind <> 'dispatch' THEN
    PERFORM core.fail_closed('permission_denied', 'reconciliation cannot dispatch');
  END IF;
  IF v_auth.consumed_at IS NOT NULL THEN
    v_out := jsonb_build_object('consumed', false, 'receiptId', v_auth.receipt_id);
    PERFORM core.leave_provider_context(v_ctx);
    RETURN v_out;
  END IF;
  UPDATE core.provider_dispatch_authorities SET consumed_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt;
  UPDATE core.provider_resource_ownership SET quarantined = true WHERE resource_key = v_auth.resource_key;
  PERFORM core.record_action_event(v_action.tenant_id, 'action.dispatch_consumed', jsonb_build_object(
    'actionId', v_action.action_id, 'attemptId', p_attempt, 'generation', p_generation),
    v_action.action_id, v_action.case_id, v_action.run_id);
  v_out := jsonb_build_object('consumed', true, 'receiptId', v_auth.receipt_id);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

CREATE FUNCTION core.cmd_get_provider_artifact(p_attempt uuid, p_artifact uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context(); v_out jsonb;
  v_attempt core.action_attempts; v_action core.actions; v_art core.artifacts;
BEGIN
  v_attempt := core.require_provider_authority(p_attempt, p_token);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id AND action_id = v_attempt.action_id;
  IF v_action.intent ->> 'inputArtifactId' IS DISTINCT FROM p_artifact::text
     AND NOT COALESCE(v_action.intent -> 'inputAttachments', '[]'::jsonb)
       @> jsonb_build_array(jsonb_build_object('artifactId', p_artifact))
     AND NOT EXISTS (SELECT FROM core.action_evidence_artifacts WHERE tenant_id = v_attempt.tenant_id
       AND action_id = v_action.action_id AND artifact_id = p_artifact) THEN
    PERFORM core.fail_closed('not_found', 'provider artifact');
  END IF;
  v_art := core.require_finalized_artifact(v_attempt.tenant_id, p_artifact);
  v_out := core.artifact_commitment(v_attempt.tenant_id, p_artifact)
    || jsonb_build_object('handle', v_art.storage_handle, 'classification', v_art.classification);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

-- Evidence uploads are restricted JSON artifacts bound to the provider attempt.
CREATE FUNCTION core.cmd_allocate_provider_evidence(p_attempt uuid, p_generation integer,
  p_sha256 text, p_bytes bigint, p_key text, p_hash bytea, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context(); v_out jsonb;
  v_attempt core.action_attempts; v_result jsonb;
BEGIN
  v_attempt := core.require_provider_authority(p_attempt, p_token);
  IF v_attempt.attempt_number IS DISTINCT FROM p_generation OR p_bytes IS NULL
     OR p_bytes NOT BETWEEN 0 AND 1000000 THEN
    PERFORM core.fail_closed('validation_failed', 'provider evidence');
  END IF;
  PERFORM core.require_sha256(p_sha256);
  PERFORM set_config('agentdb.scope', 'tenant', true);
  PERFORM set_config('agentdb.tenant_id', v_attempt.tenant_id::text, true);
  v_result := core.cmd_allocate_artifact_upload(gen_random_uuid(), 'application/json', 'restricted',
    p_sha256, p_bytes, p_key, p_hash);
  UPDATE core.artifacts SET metadata = metadata || jsonb_build_object('providerAttemptId', p_attempt)
   WHERE tenant_id = v_attempt.tenant_id AND artifact_id = (v_result ->> 'uploadId')::uuid
     AND COALESCE(metadata ->> 'providerAttemptId', p_attempt::text) = p_attempt::text;
  IF NOT FOUND THEN PERFORM core.fail_closed('idempotency_conflict', 'provider evidence'); END IF;
  v_out := v_result;
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

CREATE FUNCTION core.cmd_get_provider_evidence_upload(p_attempt uuid, p_upload uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context(); v_out jsonb;
  v_attempt core.action_attempts;
BEGIN
  v_attempt := core.require_provider_authority(p_attempt, p_token);
  IF NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = v_attempt.tenant_id
      AND artifact_id = p_upload AND metadata ->> 'providerAttemptId' = p_attempt::text) THEN
    PERFORM core.fail_closed('not_found', 'provider upload');
  END IF;
  PERFORM set_config('agentdb.scope', 'tenant', true);
  PERFORM set_config('agentdb.tenant_id', v_attempt.tenant_id::text, true);
  v_out := jsonb_build_object('uploadId', p_upload) || core.get_artifact_upload(p_upload);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

CREATE FUNCTION core.cmd_finalize_provider_evidence(p_attempt uuid, p_generation integer,
  p_upload uuid, p_sha256 text, p_bytes bigint, p_key text, p_hash bytea, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context(); v_out jsonb;
  v_attempt core.action_attempts; v_result jsonb; v_artifact uuid;
BEGIN
  v_attempt := core.require_provider_authority(p_attempt, p_token);
  IF v_attempt.attempt_number IS DISTINCT FROM p_generation OR p_bytes IS NULL
     OR p_bytes NOT BETWEEN 0 AND 1000000 THEN
    PERFORM core.fail_closed('validation_failed', 'provider evidence');
  END IF;
  IF NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = v_attempt.tenant_id
      AND artifact_id = p_upload AND metadata ->> 'providerAttemptId' = p_attempt::text) THEN
    PERFORM core.fail_closed('not_found', 'provider upload');
  END IF;
  IF (SELECT count(*) FROM core.action_evidence_artifacts WHERE tenant_id = v_attempt.tenant_id
      AND action_id = v_attempt.action_id) >= 128 THEN
    PERFORM core.fail_closed('validation_failed', 'provider evidence count');
  END IF;
  PERFORM set_config('agentdb.scope', 'tenant', true);
  PERFORM set_config('agentdb.tenant_id', v_attempt.tenant_id::text, true);
  v_result := core.cmd_finalize_artifact_upload(p_upload, p_upload, p_sha256, p_bytes, p_key, p_hash);
  v_artifact := (v_result ->> 'artifactId')::uuid;
  INSERT INTO core.action_evidence_artifacts VALUES (v_attempt.tenant_id, v_attempt.action_id,
    p_attempt, v_artifact) ON CONFLICT DO NOTHING;
  v_out := core.artifact_commitment(v_attempt.tenant_id, v_artifact);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

-- Owners and privileges: helpers stay private; each command is executable only by the role
-- whose TypeScript caller invokes it (API: HTTP routes and the provider dispatch credential
-- verifier; coordinator: AGENTDB_ACTION_PROVIDERS_JSON host configuration).
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'core'::regnamespace
    AND p.proname IN ('classification_rank', 'authority_rank', 'require_inline_utf8',
      'require_finalized_artifact', 'artifact_commitment', 'validate_input_attachments',
      'action_api_lifecycle', 'action_json', 'record_action_event',
      'require_action_capability', 'lock_tenant_action', 'enter_provider_context',
      'leave_provider_context', 'require_provider_authority',
      'cmd_create_context_item', 'cmd_create_context_manifest', 'cmd_compile_context_manifest',
      'cmd_prepare_action', 'cmd_prepare_governed_action', 'cmd_transition_action',
      'cmd_compensate_action', 'cmd_get_worker_action',
      'cmd_configure_provider_resource', 'cmd_configure_provider_operation',
      'cmd_get_provider_dispatch', 'cmd_validate_provider_dispatch', 'cmd_get_provider_artifact',
      'cmd_allocate_provider_evidence', 'cmd_get_provider_evidence_upload',
      'cmd_finalize_provider_evidence') LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION
  core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea),
  core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea),
  core.cmd_compile_context_manifest(uuid, uuid, text, bytea),
  core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea, uuid, jsonb),
  core.cmd_transition_action(uuid, bigint, text, text, bytea),
  core.cmd_prepare_governed_action(jsonb, text, bytea),
  core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea),
  core.cmd_get_worker_action(uuid, uuid, text, text, text, text, text),
  core.cmd_get_provider_dispatch(uuid, text),
  core.cmd_validate_provider_dispatch(uuid, integer, text, text, boolean),
  core.cmd_get_provider_artifact(uuid, uuid, text),
  core.cmd_allocate_provider_evidence(uuid, integer, text, bigint, text, bytea, text),
  core.cmd_get_provider_evidence_upload(uuid, uuid, text),
  core.cmd_finalize_provider_evidence(uuid, integer, uuid, text, bigint, text, bytea, text)
  TO agentdb_api;
GRANT EXECUTE ON FUNCTION
  core.cmd_configure_provider_resource(uuid, text, text, text),
  core.cmd_configure_provider_operation(text, text, boolean, boolean, boolean, text)
  TO agentdb_coordinator;
