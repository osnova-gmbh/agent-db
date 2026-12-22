-- Restores the case intake, durable processing, discovery checkpoint and human decision
-- commands the API still calls (POST /v1/case-intakes answered 500: function
-- core.cmd_accept_case_intake does not exist). Ported from the final pre-baseline
-- definitions (000071, 000082, 000085, 000086, 000094, 000112, 000113, 000116, 000138,
-- 000152, 000188, 000189, 000194, 000200, 000216) onto the timestamp baseline:
--   * a case intake keeps the baseline receipt columns: source -> source_kind, external
--     event id -> source_key, source metadata -> payload, and payload_sha256 commits the
--     intake artifact; the artifact commitment is read from core.artifacts; there is no
--     inbox table, so an inbox id is never found;
--   * a dispatch is its work item on the single service queue (dispatchId = workItemId);
--     a processing retry requeues the same work item, a continuation is a child work item;
--   * the admitting principal receives the run access grant (20261223000300), and reads and
--     requeues check core.run_permitted; runs carry no input attachments, so the processing
--     source and its attachments are bound to the run and work item instead;
--   * audit events are flat core.events rows written by core.record_tenant_event;
--   * claims move a processing item to `processing` in a work_attempts trigger, and the
--     queue failure and park entry points project processing and human decision state, as
--     the pre-baseline queue functions did;
--   * decision-bound waits, attention items and continuations are guarded in the generic
--     wait, attention, resume and run-cancel commands (20261223000300), as in 000189;
--   * governed admission, action-bound pauses, committed-model recovery and case start
--     templates need stores or bindings the baseline does not have and fail closed.

-- Case intakes -------------------------------------------------------------------------

ALTER TABLE core.case_intakes
  ADD COLUMN artifact_id uuid,
  ADD COLUMN source_type text,
  ADD COLUMN fingerprint bytea,
  ADD COLUMN lifecycle text NOT NULL DEFAULT 'accepted',
  ADD COLUMN quarantine_status text NOT NULL DEFAULT 'none',
  ADD COLUMN quarantined_at timestamptz,
  ADD COLUMN quarantine_reason_code text,
  ADD COLUMN version bigint NOT NULL DEFAULT 1,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN triage_run_id uuid,
  ADD COLUMN triage_work_item_id uuid,
  ADD COLUMN resolved_case_id uuid,
  ADD COLUMN current_decision_id uuid,
  ADD CONSTRAINT case_intakes_artifact_fk
    FOREIGN KEY (tenant_id, artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id),
  ADD CONSTRAINT case_intakes_source_type_check
    CHECK (source_type IS NULL OR source_type ~ '^[a-z][a-z0-9._]{1,63}$'),
  ADD CONSTRAINT case_intakes_fingerprint_check
    CHECK (fingerprint IS NULL OR octet_length(fingerprint) = 32),
  ADD CONSTRAINT case_intakes_lifecycle_check CHECK (lifecycle IN (
    'accepted', 'normalizing', 'resolving', 'attached', 'created_case',
    'unresolved', 'rejected', 'reattached')),
  ADD CONSTRAINT case_intakes_quarantine_check CHECK (
    (quarantine_status = 'none' AND quarantined_at IS NULL AND quarantine_reason_code IS NULL)
    OR (quarantine_status IN ('quarantined', 'released') AND quarantined_at IS NOT NULL
        AND char_length(btrim(quarantine_reason_code)) BETWEEN 1 AND 128)),
  ADD CONSTRAINT case_intakes_version_check CHECK (version >= 1),
  ADD CONSTRAINT case_intakes_triage_binding_check CHECK (
    (triage_run_id IS NULL) = (triage_work_item_id IS NULL)),
  ADD CONSTRAINT case_intakes_triage_run_fk
    FOREIGN KEY (tenant_id, triage_run_id) REFERENCES core.runs (tenant_id, run_id),
  ADD CONSTRAINT case_intakes_triage_work_fk
    FOREIGN KEY (tenant_id, triage_work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  ADD CONSTRAINT case_intakes_resolved_case_fk
    FOREIGN KEY (tenant_id, resolved_case_id) REFERENCES core.cases (tenant_id, case_id);
CREATE UNIQUE INDEX case_intakes_triage_run_uidx
  ON core.case_intakes (tenant_id, triage_run_id) WHERE triage_run_id IS NOT NULL;

-- The receipt identity never changes after acceptance.
CREATE FUNCTION core.reject_case_intake_receipt_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.intake_id IS DISTINCT FROM OLD.intake_id
     OR NEW.source_kind IS DISTINCT FROM OLD.source_kind
     OR NEW.source_key IS DISTINCT FROM OLD.source_key
     OR NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.payload_sha256 IS DISTINCT FROM OLD.payload_sha256
     OR (OLD.artifact_id IS NOT NULL AND NEW.artifact_id IS DISTINCT FROM OLD.artifact_id)
     OR (OLD.source_type IS NOT NULL AND NEW.source_type IS DISTINCT FROM OLD.source_type)
     OR (OLD.fingerprint IS NOT NULL AND NEW.fingerprint IS DISTINCT FROM OLD.fingerprint) THEN
    PERFORM core.fail_closed('invalid_transition', 'case_intake_receipt');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.reject_case_intake_receipt_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_case_intake_receipt_mutation() FROM PUBLIC;
CREATE TRIGGER case_intakes_receipt_immutable BEFORE UPDATE ON core.case_intakes
  FOR EACH ROW EXECUTE FUNCTION core.reject_case_intake_receipt_mutation();

CREATE TABLE core.case_resolution_candidates (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  candidate_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  sequence_no bigint NOT NULL CHECK (sequence_no >= 1),
  candidate_case_id uuid,
  disposition text NOT NULL CHECK (disposition IN ('attach', 'create', 'reject', 'unresolved')),
  resolver_version text NOT NULL CHECK (char_length(btrim(resolver_version)) BETWEEN 1 AND 128),
  confidence double precision CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence_refs) = 'array' AND jsonb_array_length(evidence_refs) <= 32),
  requires_attention boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, candidate_id),
  UNIQUE (tenant_id, intake_id, sequence_no),
  FOREIGN KEY (tenant_id, intake_id) REFERENCES core.case_intakes (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, candidate_case_id) REFERENCES core.cases (tenant_id, case_id)
);
CREATE TABLE core.case_resolution_decisions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  decision_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  candidate_id uuid NOT NULL,
  disposition text NOT NULL CHECK (disposition IN ('attach', 'create', 'reject', 'unresolved')),
  resolved_case_id uuid,
  created_by uuid NOT NULL REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, decision_id),
  CONSTRAINT case_resolution_decisions_case_check CHECK (
    (disposition IN ('attach', 'create')) = (resolved_case_id IS NOT NULL)),
  FOREIGN KEY (tenant_id, intake_id) REFERENCES core.case_intakes (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, candidate_id)
    REFERENCES core.case_resolution_candidates (tenant_id, candidate_id),
  FOREIGN KEY (tenant_id, resolved_case_id) REFERENCES core.cases (tenant_id, case_id)
);
ALTER TABLE core.case_intakes ADD CONSTRAINT case_intakes_current_decision_fk
  FOREIGN KEY (tenant_id, current_decision_id)
  REFERENCES core.case_resolution_decisions (tenant_id, decision_id);

-- Durable processing -------------------------------------------------------------------

ALTER TABLE core.processing_items
  ADD COLUMN namespace text CHECK (char_length(namespace) BETWEEN 1 AND 128),
  ADD COLUMN content_sha256 bytea CHECK (octet_length(content_sha256) = 32),
  ADD COLUMN configuration_sha256 bytea CHECK (octet_length(configuration_sha256) = 32),
  ADD COLUMN source_artifact_id uuid,
  ADD COLUMN intake_id uuid,
  ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ADD COLUMN max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  ADD COLUMN retry_delay_seconds integer NOT NULL DEFAULT 60
    CHECK (retry_delay_seconds BETWEEN 1 AND 86400),
  ADD COLUMN retry_at timestamptz,
  ADD COLUMN reason_code text CHECK (char_length(reason_code) BETWEEN 1 AND 128),
  ADD COLUMN result_artifact_id uuid,
  ADD COLUMN import_identity text,
  ADD COLUMN import_commitment bytea,
  ADD CONSTRAINT processing_items_source_artifact_fk
    FOREIGN KEY (tenant_id, source_artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id),
  ADD CONSTRAINT processing_items_result_artifact_fk
    FOREIGN KEY (tenant_id, result_artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id),
  ADD CONSTRAINT processing_items_intake_fk
    FOREIGN KEY (tenant_id, intake_id) REFERENCES core.case_intakes (tenant_id, intake_id),
  ADD CONSTRAINT processing_items_content_identity_check CHECK (
    (namespace IS NULL) = (content_sha256 IS NULL));
CREATE UNIQUE INDEX processing_items_content_uidx
  ON core.processing_items (tenant_id, namespace, content_sha256) WHERE namespace IS NOT NULL;
CREATE UNIQUE INDEX processing_items_work_item_uidx
  ON core.processing_items (tenant_id, work_item_id) WHERE work_item_id IS NOT NULL;

CREATE TABLE core.processing_receipts (
  tenant_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  processing_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, intake_id) REFERENCES core.case_intakes (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, processing_id) REFERENCES core.processing_items (tenant_id, processing_id)
);
CREATE TRIGGER processing_receipts_immutable BEFORE UPDATE OR DELETE ON core.processing_receipts
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE TABLE core.discovery_checkpoints (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  namespace text NOT NULL CHECK (char_length(namespace) BETWEEN 1 AND 128),
  checkpoint_key text NOT NULL CHECK (char_length(checkpoint_key) BETWEEN 1 AND 256),
  version integer NOT NULL CHECK (version > 0),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object' AND octet_length(state::text) <= 65536),
  PRIMARY KEY (tenant_id, namespace, checkpoint_key)
);

-- Human decisions ----------------------------------------------------------------------

CREATE TABLE core.human_decision_requests (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  request_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  continuation_attempt_id uuid NOT NULL,
  continuation_generation integer NOT NULL CHECK (continuation_generation > 0),
  run_id uuid NOT NULL,
  case_id uuid,
  task_id uuid,
  processing_id uuid,
  operation_id text NOT NULL CHECK (char_length(operation_id) BETWEEN 1 AND 128),
  stable_key text NOT NULL CHECK (char_length(stable_key) BETWEEN 1 AND 256),
  request_sha256 bytea NOT NULL CHECK (octet_length(request_sha256) = 32),
  payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
  authorized_decider_id uuid NOT NULL REFERENCES core.principals (principal_id),
  expires_at timestamptz NOT NULL,
  installation_id uuid NOT NULL,
  agent_version_id uuid NOT NULL,
  agent_manifest_sha256 bytea NOT NULL CHECK (octet_length(agent_manifest_sha256) = 32),
  package_pins jsonb NOT NULL CHECK (jsonb_typeof(package_pins) = 'array'),
  package_pins_sha256 bytea NOT NULL CHECK (octet_length(package_pins_sha256) = 32),
  wait_id uuid NOT NULL,
  attention_id uuid NOT NULL,
  successor_work_item_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'approved', 'rejected', 'expired', 'cancelled', 'continued')),
  decided_at timestamptz,
  continued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, request_id),
  UNIQUE (tenant_id, work_item_id),
  UNIQUE (tenant_id, wait_id),
  UNIQUE (tenant_id, attention_id),
  UNIQUE (tenant_id, successor_work_item_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, continuation_attempt_id)
    REFERENCES core.work_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id),
  FOREIGN KEY (tenant_id, processing_id) REFERENCES core.processing_items (tenant_id, processing_id),
  FOREIGN KEY (tenant_id, agent_version_id) REFERENCES core.agent_versions (tenant_id, version_id),
  FOREIGN KEY (tenant_id, wait_id) REFERENCES core.waits (tenant_id, wait_id),
  FOREIGN KEY (tenant_id, attention_id) REFERENCES core.attention_items (tenant_id, attention_id)
);
CREATE TABLE core.human_decision_receipts (
  tenant_id uuid NOT NULL,
  request_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve', 'reject')),
  decision_key text NOT NULL CHECK (char_length(decision_key) BETWEEN 1 AND 256),
  decision_sha256 bytea NOT NULL CHECK (octet_length(decision_sha256) = 32),
  payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
  decider_id uuid NOT NULL REFERENCES core.principals (principal_id),
  agent_version_id uuid NOT NULL,
  package_pins_sha256 bytea NOT NULL CHECK (octet_length(package_pins_sha256) = 32),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, request_id),
  FOREIGN KEY (tenant_id, request_id) REFERENCES core.human_decision_requests (tenant_id, request_id)
);
CREATE TRIGGER human_decision_receipts_immutable BEFORE UPDATE OR DELETE
  ON core.human_decision_receipts FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['case_resolution_candidates', 'case_resolution_decisions',
      'processing_receipts', 'discovery_checkpoints', 'human_decision_requests',
      'human_decision_receipts'] LOOP
    EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner', t);
    EXECUTE format('REVOKE ALL ON TABLE core.%I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT ON TABLE core.%I TO agentdb_api, agentdb_coordinator', t);
    PERFORM core.apply_forced_rls('core.' || t);
    EXECUTE format('CREATE POLICY %I ON core.%I USING (core.tenant_visible(tenant_id))'
      ' WITH CHECK (core.tenant_visible(tenant_id))', t || '_isolation', t);
    -- The tenant purge reads and deletes the purged tenant's rows (20261223000100).
    EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR SELECT TO agentdb_owner'
      ' USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(t, 'read'), t);
    EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR DELETE TO agentdb_owner'
      ' USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(t, 'delete'), t);
  END LOOP;
END $$;
CREATE TRIGGER case_resolution_candidates_immutable BEFORE UPDATE OR DELETE
  ON core.case_resolution_candidates FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER case_resolution_decisions_immutable BEFORE UPDATE OR DELETE
  ON core.case_resolution_decisions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Shared helpers -----------------------------------------------------------------------

CREATE FUNCTION core.case_intake_json(i core.case_intakes) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'intakeId', i.intake_id, 'source', i.source_kind, 'externalEventId', i.source_key,
    'artifactId', i.artifact_id,
    'artifact', (SELECT jsonb_build_object('sha256', encode(a.content_sha256, 'hex'),
        'byteLength', a.byte_size, 'mediaType', a.media_type, 'classification', a.classification)
      FROM core.artifacts a WHERE a.tenant_id = i.tenant_id AND a.artifact_id = i.artifact_id),
    'sourceType', i.source_type, 'sourceMetadata', i.payload,
    'fingerprint', encode(i.fingerprint, 'hex'),
    'lifecycle', i.lifecycle, 'quarantineStatus', i.quarantine_status,
    'quarantinedAt', i.quarantined_at, 'quarantineReasonCode', i.quarantine_reason_code,
    'triageRunId', i.triage_run_id, 'triageWorkItemId', i.triage_work_item_id,
    'triageDispatchId', i.triage_work_item_id, 'resolvedCaseId', i.resolved_case_id,
    'currentDecisionId', i.current_decision_id, 'version', i.version,
    'receivedAt', i.received_at, 'updatedAt', i.updated_at));
$$;
ALTER FUNCTION core.case_intake_json(core.case_intakes) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.case_intake_json(core.case_intakes) FROM PUBLIC;

CREATE FUNCTION core.lock_case_intake(p_intake uuid) RETURNS core.case_intakes
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE i core.case_intakes;
BEGIN
  SELECT * INTO i FROM core.case_intakes
   WHERE tenant_id = core.current_tenant_id() AND intake_id = p_intake FOR UPDATE;
  IF i.intake_id IS NULL OR i.artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case intake');
  END IF;
  RETURN i;
END $$;
ALTER FUNCTION core.lock_case_intake(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_case_intake(uuid) FROM PUBLIC;

-- A finalized tenant artifact with the committed digest, share-locked for the transaction.
CREATE FUNCTION core.intake_finalized_artifact(t uuid, p_artifact uuid, p_sha256 bytea DEFAULT NULL)
RETURNS core.artifacts LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE a core.artifacts;
BEGIN
  SELECT * INTO a FROM core.artifacts WHERE tenant_id = t AND artifact_id = p_artifact
     AND status = 'finalized' AND (p_sha256 IS NULL OR content_sha256 = p_sha256) FOR SHARE;
  IF a.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'artifact'); END IF;
  RETURN a;
END $$;
ALTER FUNCTION core.intake_finalized_artifact(uuid, uuid, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.intake_finalized_artifact(uuid, uuid, bytea) FROM PUBLIC;

-- Runs carry no attachment table: an admitted artifact is bound to the run's root work
-- item so the claiming worker may fetch it, unless another run already owns it.
CREATE FUNCTION core.bind_admitted_artifact(t uuid, p_artifact uuid, p_run uuid, p_work uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  UPDATE core.artifacts SET run_id = p_run, work_item_id = p_work
   WHERE tenant_id = t AND artifact_id = p_artifact AND status = 'finalized'
     AND run_id IS NULL AND work_item_id IS NULL;
  IF NOT FOUND AND NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = t
      AND artifact_id = p_artifact AND run_id = p_run AND work_item_id = p_work) THEN
    PERFORM core.fail_closed('invalid_transition', 'artifact belongs to another run');
  END IF;
END $$;
ALTER FUNCTION core.bind_admitted_artifact(uuid, uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_admitted_artifact(uuid, uuid, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.processing_input_attachments(p_attachments jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE item jsonb; a core.artifacts; seen uuid[] := '{}'; id uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  IF p_attachments IS NULL OR jsonb_typeof(p_attachments) <> 'array'
     OR jsonb_array_length(p_attachments) > 32 THEN
    PERFORM core.fail_closed('validation_failed', 'input attachments');
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_attachments) LOOP
    IF jsonb_typeof(item) <> 'object'
       OR NOT (item ?& ARRAY['artifactId', 'sha256', 'byteLength', 'mediaType'])
       OR (SELECT count(*) FROM jsonb_object_keys(item)) <> 4
       OR jsonb_typeof(item->'artifactId') <> 'string' OR jsonb_typeof(item->'sha256') <> 'string'
       OR jsonb_typeof(item->'mediaType') <> 'string' OR jsonb_typeof(item->'byteLength') <> 'number'
       OR (item->>'byteLength') !~ '^[0-9]+$' OR (item->>'byteLength')::numeric > 5000000
       OR (item->>'artifactId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      PERFORM core.fail_closed('validation_failed', 'input attachment commitment');
    END IF;
    id := (item->>'artifactId')::uuid;
    IF id = ANY(seen) THEN PERFORM core.fail_closed('validation_failed', 'duplicate input attachment'); END IF;
    seen := array_append(seen, id);
    a := core.intake_finalized_artifact(core.current_tenant_id(), id, core.require_sha256(item->>'sha256'));
    IF a.byte_size IS DISTINCT FROM (item->>'byteLength')::bigint
       OR a.media_type IS DISTINCT FROM item->>'mediaType' THEN
      PERFORM core.fail_closed('validation_failed', 'input attachment commitment');
    END IF;
  END LOOP;
  RETURN (SELECT COALESCE(jsonb_agg(value ORDER BY value->>'artifactId'), '[]'::jsonb)
            FROM jsonb_array_elements(p_attachments));
END $$;
ALTER FUNCTION core.processing_input_attachments(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_input_attachments(jsonb) FROM PUBLIC;

-- Pre-case triage: one run and one root work item on the routed installation's active
-- deployment queue, with the intake artifact as the committed input and the canonical
-- empty context (as core.cmd_accept_query admits a query).
CREATE FUNCTION core.admit_intake_triage(p_intake uuid, p_run uuid, p_work uuid, p_grant uuid,
  p_installation uuid, p_max_attempts integer, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  i core.case_intakes;
  a core.artifacts;
  inst core.agent_installations;
  dep core.agent_deployments;
  routes integer;
  snapshot_id uuid := gen_random_uuid();
  snapshot_artifact uuid := gen_random_uuid();
  snapshot_text text := '{"contextVersion":1,"items":[]}';
  snapshot_bytes bytea := convert_to('{"contextVersion":1,"items":[]}', 'UTF8');
  manifest_id uuid := gen_random_uuid();
  result jsonb;
BEGIN
  PERFORM core.require_active_tenant(t);
  PERFORM core.queue_require_recovery_active();
  PERFORM core.lock_request_key(t, actor, 'intakes.admit_triage', k);
  replay := core.claim_idempotency(t, actor, 'intakes.admit_triage', k, h);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  i := core.lock_case_intake(p_intake);
  IF i.triage_run_id IS NOT NULL THEN
    result := jsonb_build_object('intakeId', i.intake_id, 'runId', i.triage_run_id,
      'workItemId', i.triage_work_item_id, 'dispatchId', i.triage_work_item_id,
      'parentShape', 'run', 'rootWorkItemId', i.triage_work_item_id);
    PERFORM core.finish_idempotency(t, actor, 'intakes.admit_triage', k, 202, result, 'run', i.triage_run_id);
    RETURN result;
  END IF;
  IF i.lifecycle <> 'accepted' OR i.quarantine_status = 'quarantined' THEN
    PERFORM core.fail_closed('invalid_transition', i.lifecycle);
  END IF;
  a := core.intake_finalized_artifact(t, i.artifact_id, i.payload_sha256);
  SELECT count(*) INTO routes FROM core.agent_installations ai
    JOIN core.agent_deployments d USING (tenant_id, installation_id, definition_id)
   WHERE ai.tenant_id = t AND ai.lifecycle = 'active' AND d.lifecycle = 'active'
     AND (p_installation IS NULL OR ai.installation_id = p_installation);
  IF routes = 0 THEN PERFORM core.fail_closed('route_not_found', 'no authorized route'); END IF;
  IF routes > 1 THEN PERFORM core.fail_closed('ambiguous_route', 'multiple authorized routes'); END IF;
  SELECT ai.* INTO inst FROM core.agent_installations ai
    JOIN core.agent_deployments d USING (tenant_id, installation_id, definition_id)
   WHERE ai.tenant_id = t AND ai.lifecycle = 'active' AND d.lifecycle = 'active'
     AND (p_installation IS NULL OR ai.installation_id = p_installation) FOR SHARE OF ai;
  SELECT * INTO dep FROM core.agent_deployments WHERE tenant_id = t
     AND installation_id = inst.installation_id AND lifecycle = 'active' FOR SHARE;

  INSERT INTO core.runs (tenant_id, run_id, installation_id, definition_id, version_id,
                         request_id, config_fingerprint, lifecycle, input)
  VALUES (t, p_run, inst.installation_id, inst.definition_id, inst.version_id, left(k, 128),
          inst.config_fingerprint, 'queued', jsonb_build_object('artifactId', a.artifact_id,
            'sha256', encode(a.content_sha256, 'hex'), 'byteLength', a.byte_size,
            'mediaType', a.media_type));
  PERFORM core.snapshot_run_model_spend(t, p_run, inst.installation_id, NULL);
  INSERT INTO core.run_access_grants (tenant_id, grant_id, run_id, principal_id, permissions)
  VALUES (t, p_grant, p_run, actor, ARRAY['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']);
  INSERT INTO core.work_items (tenant_id, work_item_id, run_id, definition_id, queue_name,
                               root_work_item_id, max_attempts)
  VALUES (t, p_work, p_run, inst.definition_id, dep.queue_name, NULL, COALESCE(p_max_attempts, 5));
  UPDATE core.work_items SET root_work_item_id = p_work WHERE tenant_id = t AND work_item_id = p_work;
  PERFORM core.bind_admitted_artifact(t, a.artifact_id, p_run, p_work);
  INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
    byte_size, media_type, storage_backend, storage_handle, classification, status, metadata,
    created_by_principal_id, finalized_at)
  VALUES (t, snapshot_artifact, p_run, p_work, sha256(snapshot_bytes), octet_length(snapshot_bytes),
    'application/json', 'inline', 'inline:' || snapshot_artifact, 'internal', 'finalized',
    jsonb_build_object('purpose', 'context_snapshot', 'inlineUtf8', snapshot_text,
      'manifestId', manifest_id, 'snapshotId', snapshot_id), actor, clock_timestamp());
  UPDATE core.work_items SET payload = jsonb_build_object(
      'input', jsonb_build_object('artifactId', a.artifact_id, 'sha256', encode(a.content_sha256, 'hex'),
        'byteLength', a.byte_size, 'mediaType', a.media_type, 'classification', a.classification,
        'classificationRegistryVersion', 1,
        'delivery', jsonb_build_object('fetch', jsonb_build_object('artifactId', a.artifact_id,
          'sha256', encode(a.content_sha256, 'hex'), 'byteLength', a.byte_size,
          'mediaType', a.media_type, 'classification', a.classification,
          'classificationRegistryVersion', 1, 'operationId', 'getClaimArtifactContent',
          'authorization', 'attempt',
          'pathTemplate', '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content'))),
      'context', jsonb_build_object(
        'manifest', jsonb_build_object('manifestId', manifest_id, 'maxClassification', 'internal',
          'classificationRegistryVersion', 1, 'itemCount', 0, 'byteLength', 0, 'items', '[]'::jsonb),
        'snapshot', jsonb_build_object('artifactId', snapshot_artifact,
          'sha256', encode(sha256(snapshot_bytes), 'hex'), 'byteLength', octet_length(snapshot_bytes),
          'mediaType', 'application/json', 'classification', 'internal',
          'classificationRegistryVersion', 1, 'snapshotId', snapshot_id, 'manifestId', manifest_id,
          'provenance', jsonb_build_object('compilerVersion', 1,
            'configurationDigest', encode(sha256(convert_to(inst.config_fingerprint::text, 'UTF8')), 'hex'),
            'redactionPolicyVersion', 1),
          'delivery', jsonb_build_object('inlineUtf8', snapshot_text), 'itemVersions', '[]'::jsonb)),
      'release', core.claim_release_compatibility())
   WHERE tenant_id = t AND work_item_id = p_work;
  UPDATE core.case_intakes SET lifecycle = 'normalizing', triage_run_id = p_run,
      triage_work_item_id = p_work, version = version + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND intake_id = p_intake;
  result := jsonb_build_object('intakeId', p_intake, 'runId', p_run, 'workItemId', p_work,
    'dispatchId', p_work, 'parentShape', 'run', 'rootWorkItemId', p_work);
  PERFORM core.record_tenant_event(t, 'intake.triage.admitted', result);
  PERFORM core.finish_idempotency(t, actor, 'intakes.admit_triage', k, 202, result, 'run', p_run);
  RETURN result;
END $$;
ALTER FUNCTION core.admit_intake_triage(uuid, uuid, uuid, uuid, uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.admit_intake_triage(uuid, uuid, uuid, uuid, uuid, integer, text, bytea) FROM PUBLIC;

-- A processing item is visible through its run's access (owner or run access grant).
CREATE FUNCTION core.processing_permitted(p core.processing_items, perm text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT p.processing_id IS NOT NULL
     AND core.run_permitted(p.tenant_id, core.current_principal_id(), p.run_id, perm);
$$;
ALTER FUNCTION core.processing_permitted(core.processing_items, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_permitted(core.processing_items, text) FROM PUBLIC;

CREATE FUNCTION core.processing_item_json(p core.processing_items) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('processingId', p.processing_id,
    'namespace', p.namespace, 'contentSha256', encode(p.content_sha256, 'hex'),
    'configurationSha256', encode(p.configuration_sha256, 'hex'),
    'sourceArtifactId', p.source_artifact_id,
    'inputArtifactId', (SELECT i.artifact_id FROM core.case_intakes i
      WHERE i.tenant_id = p.tenant_id AND i.intake_id = p.intake_id AND i.triage_run_id = p.run_id),
    'intakeId', p.intake_id, 'runId', p.run_id, 'workItemId', p.work_item_id,
    'dispatchId', p.work_item_id, 'state', p.state, 'attempts', p.attempts,
    'maxAttempts', p.max_attempts, 'retryDelaySeconds', p.retry_delay_seconds,
    'retryAt', p.retry_at, 'reasonCode', p.reason_code,
    'resultArtifactId', p.result_artifact_id, 'version', p.version));
$$;
ALTER FUNCTION core.processing_item_json(core.processing_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_item_json(core.processing_items) FROM PUBLIC;

-- Case intake commands -----------------------------------------------------------------

CREATE FUNCTION core.cmd_accept_case_intake(p_intake_id uuid, p_inbox_id uuid, p_source text,
  p_external_event_id text, p_artifact_id uuid, p_artifact_sha256 text, p_artifact_byte_length bigint,
  p_artifact_media_type text, p_artifact_classification text, p_source_type text,
  p_source_metadata jsonb, p_fingerprint text, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  digest bytea;
  print bytea;
  a core.artifacts;
  i core.case_intakes;
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  replay := core.claim_idempotency(t, actor, 'intakes.accept', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  IF coalesce(char_length(btrim(p_source)), 0) NOT BETWEEN 1 AND 128
     OR coalesce(char_length(btrim(p_external_event_id)), 0) NOT BETWEEN 1 AND 256
     OR p_source_type IS NULL OR p_source_type !~ '^[a-z][a-z0-9._]{1,63}$'
     OR p_source_metadata IS NULL OR jsonb_typeof(p_source_metadata) <> 'object'
     OR coalesce(btrim(p_artifact_media_type), '') = ''
     OR p_artifact_classification IS NULL
     OR p_artifact_classification NOT IN ('public', 'internal', 'confidential', 'restricted')
     OR p_artifact_byte_length IS NULL OR p_artifact_byte_length < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'case intake');
  END IF;
  digest := core.require_sha256(p_artifact_sha256);
  IF p_fingerprint IS NOT NULL THEN print := core.require_sha256(p_fingerprint); END IF;
  a := core.intake_finalized_artifact(t, p_artifact_id, digest);
  IF a.byte_size <> p_artifact_byte_length OR a.media_type <> btrim(p_artifact_media_type)
     OR a.classification <> p_artifact_classification THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  -- The baseline keeps no inbox transport receipts.
  IF p_inbox_id IS NOT NULL THEN PERFORM core.fail_closed('not_found', 'inbox'); END IF;
  INSERT INTO core.case_intakes (tenant_id, intake_id, source_kind, source_key, payload,
    payload_sha256, status, accepted_at, artifact_id, source_type, fingerprint)
  VALUES (t, p_intake_id, btrim(p_source), btrim(p_external_event_id), p_source_metadata, digest,
    'accepted', clock_timestamp(), p_artifact_id, p_source_type, print)
  ON CONFLICT (tenant_id, source_kind, source_key) DO NOTHING;
  SELECT * INTO i FROM core.case_intakes WHERE tenant_id = t AND source_kind = btrim(p_source)
     AND source_key = btrim(p_external_event_id) FOR UPDATE;
  IF i.intake_id IS NULL OR i.artifact_id IS DISTINCT FROM p_artifact_id
     OR i.payload_sha256 IS DISTINCT FROM digest OR i.source_type IS DISTINCT FROM p_source_type
     OR i.payload IS DISTINCT FROM p_source_metadata OR i.fingerprint IS DISTINCT FROM print THEN
    PERFORM core.fail_closed('idempotency_conflict', 'intake receipt conflict');
  END IF;
  PERFORM core.record_tenant_event(t, 'intake.accepted', jsonb_build_object('intakeId', i.intake_id,
    'source', i.source_kind, 'externalEventId', i.source_key, 'artifactId', i.artifact_id));
  result := core.case_intake_json(i);
  PERFORM core.finish_idempotency(t, actor, 'intakes.accept', p_idempotency_key, 201, result,
    'case_intake', i.intake_id);
  RETURN result;
END $$;

CREATE FUNCTION core.transition_case_intake(op text, event_type text, p_intake uuid,
  p_version bigint, p_reason text, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  i core.case_intakes;
  result jsonb;
BEGIN
  PERFORM core.require_active_tenant(t);
  replay := core.claim_idempotency(t, actor, op, k, h);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  i := core.lock_case_intake(p_intake);
  IF i.version IS DISTINCT FROM p_version THEN
    PERFORM core.fail_closed('version_conflict', 'case intake version');
  END IF;
  IF op = 'intakes.reject' THEN
    IF i.lifecycle <> 'rejected' THEN
      IF i.lifecycle NOT IN ('accepted', 'normalizing', 'resolving') OR i.quarantine_status = 'quarantined' THEN
        PERFORM core.fail_closed('invalid_transition', i.lifecycle);
      END IF;
      UPDATE core.case_intakes SET lifecycle = 'rejected', status = 'rejected', version = version + 1,
          updated_at = clock_timestamp()
       WHERE tenant_id = t AND intake_id = p_intake RETURNING * INTO i;
    END IF;
  ELSE
    IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 128 THEN
      PERFORM core.fail_closed('validation_failed', 'quarantine reason');
    END IF;
    IF i.quarantine_status = 'quarantined' THEN
      IF i.quarantine_reason_code IS DISTINCT FROM btrim(p_reason) THEN
        PERFORM core.fail_closed('idempotency_conflict', 'quarantine reason');
      END IF;
    ELSE
      IF i.lifecycle NOT IN ('accepted', 'normalizing', 'resolving') THEN
        PERFORM core.fail_closed('invalid_transition', i.lifecycle);
      END IF;
      UPDATE core.case_intakes SET quarantine_status = 'quarantined', quarantined_at = clock_timestamp(),
          quarantine_reason_code = btrim(p_reason), version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = t AND intake_id = p_intake RETURNING * INTO i;
    END IF;
  END IF;
  PERFORM core.record_tenant_event(t, event_type, jsonb_strip_nulls(jsonb_build_object(
    'intakeId', i.intake_id, 'lifecycle', i.lifecycle, 'quarantineStatus', i.quarantine_status,
    'reasonCode', p_reason)));
  result := core.case_intake_json(i);
  PERFORM core.finish_idempotency(t, actor, op, k, 200, result, 'case_intake', i.intake_id);
  RETURN result;
END $$;
ALTER FUNCTION core.transition_case_intake(text, text, uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.transition_case_intake(text, text, uuid, bigint, text, text, bytea) FROM PUBLIC;

CREATE FUNCTION core.cmd_reject_case_intake(p_intake_id uuid, p_expected_version bigint,
  p_reason_code text, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  RETURN core.transition_case_intake('intakes.reject', 'intake.rejected', p_intake_id,
    p_expected_version, p_reason_code, p_idempotency_key, p_request_hash);
END $$;

CREATE FUNCTION core.cmd_quarantine_case_intake(p_intake_id uuid, p_expected_version bigint,
  p_reason_code text, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  RETURN core.transition_case_intake('intakes.quarantine', 'intake.quarantined', p_intake_id,
    p_expected_version, p_reason_code, p_idempotency_key, p_request_hash);
END $$;

-- The dispatch id is accepted for wire compatibility: the dispatch is the work item.
-- Runs take no input attachments.
CREATE FUNCTION core.cmd_admit_case_intake_triage(p_intake_id uuid, p_run_id uuid,
  p_work_item_id uuid, p_dispatch_id uuid, p_grant_id uuid, p_installation_id uuid,
  p_idempotency_key text, p_request_hash bytea, p_input_attachments jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  IF EXISTS (SELECT FROM core.processing_receipts
      WHERE tenant_id = core.current_tenant_id() AND intake_id = p_intake_id) THEN
    PERFORM core.fail_closed('invalid_transition', 'processing admission required');
  END IF;
  IF p_input_attachments IS NOT NULL AND jsonb_typeof(p_input_attachments) = 'array'
     AND jsonb_array_length(p_input_attachments) > 0 THEN
    PERFORM core.fail_closed('validation_failed', 'inputAttachments are not supported yet');
  END IF;
  RETURN core.admit_intake_triage(p_intake_id, p_run_id, p_work_item_id, p_grant_id,
    p_installation_id, NULL, p_idempotency_key, p_request_hash);
END $$;

CREATE FUNCTION core.cmd_record_case_resolution_candidate(p_candidate_id uuid, p_intake_id uuid,
  p_expected_version bigint, p_candidate_case_id uuid, p_disposition text, p_resolver_version text,
  p_confidence double precision, p_evidence_refs jsonb, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  i core.case_intakes;
  c core.case_resolution_candidates;
  seq bigint;
  attention boolean;
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  replay := core.claim_idempotency(t, actor, 'intakes.propose_resolution', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  i := core.lock_case_intake(p_intake_id);
  IF i.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case intake version');
  END IF;
  IF i.lifecycle NOT IN ('accepted', 'normalizing', 'resolving') OR i.quarantine_status = 'quarantined' THEN
    PERFORM core.fail_closed('invalid_transition', i.lifecycle);
  END IF;
  IF p_disposition IS NULL OR p_disposition NOT IN ('attach', 'create', 'reject', 'unresolved')
     OR coalesce(char_length(btrim(p_resolver_version)), 0) NOT BETWEEN 1 AND 128
     OR p_evidence_refs IS NULL OR jsonb_typeof(p_evidence_refs) <> 'array'
     OR jsonb_array_length(p_evidence_refs) > 32
     OR EXISTS (SELECT FROM jsonb_array_elements(p_evidence_refs) e(value)
        WHERE jsonb_typeof(e.value) <> 'string' OR char_length(e.value #>> '{}') NOT BETWEEN 1 AND 256)
     OR (p_confidence IS NOT NULL AND (p_confidence < 0 OR p_confidence > 1)) THEN
    PERFORM core.fail_closed('validation_failed', 'resolution candidate');
  END IF;
  IF (p_disposition = 'attach') IS DISTINCT FROM (p_candidate_case_id IS NOT NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'candidate case');
  END IF;
  -- A candidate case must be one the actor may write (the baseline case owner).
  IF p_candidate_case_id IS NOT NULL THEN
    PERFORM core.require_case_writer(t, actor, p_candidate_case_id);
  END IF;
  SELECT COALESCE(max(sequence_no), 0) + 1 INTO seq FROM core.case_resolution_candidates
   WHERE tenant_id = t AND intake_id = p_intake_id;
  attention := COALESCE(p_confidence < 0.5, false) OR EXISTS (
    SELECT FROM core.case_resolution_candidates WHERE tenant_id = t AND intake_id = p_intake_id
       AND (disposition, candidate_case_id) IS DISTINCT FROM (p_disposition, p_candidate_case_id));
  INSERT INTO core.case_resolution_candidates (tenant_id, candidate_id, intake_id, sequence_no,
    candidate_case_id, disposition, resolver_version, confidence, evidence_refs, requires_attention,
    created_by)
  VALUES (t, p_candidate_id, p_intake_id, seq, p_candidate_case_id, p_disposition,
    btrim(p_resolver_version), p_confidence, p_evidence_refs, attention, actor)
  RETURNING * INTO c;
  IF i.lifecycle <> 'resolving' THEN
    UPDATE core.case_intakes SET lifecycle = 'resolving', version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = t AND intake_id = p_intake_id;
  END IF;
  PERFORM core.record_tenant_event(t, 'intake.resolution.proposed', jsonb_strip_nulls(
    jsonb_build_object('intakeId', p_intake_id, 'candidateId', p_candidate_id,
      'candidateCaseId', p_candidate_case_id, 'disposition', p_disposition,
      'resolverVersion', btrim(p_resolver_version), 'confidence', p_confidence,
      'requiresAttention', attention)));
  result := jsonb_strip_nulls(jsonb_build_object('candidateId', c.candidate_id,
    'intakeId', c.intake_id, 'sequence', c.sequence_no, 'candidateCaseId', c.candidate_case_id,
    'disposition', c.disposition, 'resolverVersion', c.resolver_version,
    'confidence', c.confidence, 'evidenceRefs', c.evidence_refs,
    'requiresAttention', c.requires_attention, 'createdAt', c.created_at));
  PERFORM core.finish_idempotency(t, actor, 'intakes.propose_resolution', p_idempotency_key, 201,
    result, 'case_resolution_candidate', p_candidate_id);
  RETURN result;
END $$;

CREATE FUNCTION core.cmd_resolve_case_intake(p_decision_id uuid, p_intake_id uuid,
  p_expected_version bigint, p_candidate_id uuid, p_disposition text, p_case_id uuid,
  p_case_title text, p_start_template_key text, p_start_template_version integer,
  p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  i core.case_intakes;
  c core.case_resolution_candidates;
  kase core.cases;
  next_lifecycle text;
  event_id uuid;
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  replay := core.claim_idempotency(t, actor, 'intakes.resolve', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  i := core.lock_case_intake(p_intake_id);
  IF i.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case intake version');
  END IF;
  IF i.lifecycle NOT IN ('accepted', 'normalizing', 'resolving') OR i.quarantine_status = 'quarantined'
     OR i.resolved_case_id IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', i.lifecycle);
  END IF;
  SELECT * INTO c FROM core.case_resolution_candidates WHERE tenant_id = t
     AND candidate_id = p_candidate_id AND intake_id = p_intake_id FOR UPDATE;
  IF c.candidate_id IS NULL THEN PERFORM core.fail_closed('not_found', 'resolution candidate'); END IF;
  IF p_disposition IS NULL OR p_disposition NOT IN ('attach', 'create', 'reject', 'unresolved')
     OR c.disposition IS DISTINCT FROM p_disposition THEN
    PERFORM core.fail_closed('validation_failed', 'resolution disposition');
  END IF;
  IF c.requires_attention OR EXISTS (SELECT FROM core.case_resolution_candidates o
      WHERE o.tenant_id = t AND o.intake_id = p_intake_id AND o.candidate_id <> c.candidate_id
        AND (o.disposition, o.candidate_case_id) IS DISTINCT FROM (c.disposition, c.candidate_case_id)) THEN
    PERFORM core.fail_closed('permission_denied', 'resolution requires attention');
  END IF;
  IF p_disposition = 'attach' THEN
    IF p_case_id IS NULL OR c.candidate_case_id IS DISTINCT FROM p_case_id OR p_case_title IS NOT NULL
       OR p_start_template_key IS NOT NULL OR p_start_template_version IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'candidate case');
    END IF;
    PERFORM core.require_case_writer(t, actor, p_case_id);
    SELECT * INTO kase FROM core.cases WHERE tenant_id = t AND case_id = p_case_id FOR UPDATE;
    next_lifecycle := 'attached';
  ELSIF p_disposition = 'create' THEN
    IF p_case_id IS NULL OR p_case_title IS NULL OR c.candidate_case_id IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'create case');
    END IF;
    IF char_length(btrim(p_case_title)) NOT BETWEEN 1 AND 256 THEN
      PERFORM core.fail_closed('validation_failed', 'case title');
    END IF;
    PERFORM core.require_case_writer(t, actor);
    INSERT INTO core.cases (tenant_id, case_id, workspace_id, owner_principal_id, title)
      SELECT t, p_case_id, workspace_id, actor, btrim(p_case_title) FROM core.workspaces
       WHERE tenant_id = t AND is_default AND lifecycle = 'active'
      RETURNING * INTO kase;
    IF kase.case_id IS NULL THEN PERFORM core.fail_closed('invalid_transition', 'default workspace missing'); END IF;
    PERFORM core.record_tenant_event(t, 'case.created', jsonb_build_object('caseId', p_case_id,
      'title', kase.title, 'intakeId', p_intake_id));
    next_lifecycle := 'created_case';
  ELSE
    IF p_case_id IS NOT NULL OR p_case_title IS NOT NULL OR p_start_template_key IS NOT NULL
       OR p_start_template_version IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'non-case resolution');
    END IF;
    next_lifecycle := CASE WHEN p_disposition = 'reject' THEN 'rejected' ELSE 'unresolved' END;
  END IF;
  -- Start templates live in a store the baseline does not have (000094 behaviour).
  IF p_start_template_key IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'case start templates unavailable');
  END IF;
  INSERT INTO core.case_resolution_decisions (tenant_id, decision_id, intake_id, candidate_id,
    disposition, resolved_case_id, created_by)
  VALUES (t, p_decision_id, p_intake_id, p_candidate_id, p_disposition, p_case_id, actor);
  UPDATE core.case_intakes SET lifecycle = next_lifecycle,
      status = CASE WHEN next_lifecycle = 'rejected' THEN 'rejected' ELSE status END,
      resolved_case_id = p_case_id, current_decision_id = p_decision_id, version = version + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND intake_id = p_intake_id RETURNING * INTO i;
  event_id := core.record_tenant_event(t, 'intake.resolved', jsonb_build_object('intakeId', p_intake_id,
    'caseId', p_case_id, 'candidateId', p_candidate_id, 'decisionId', p_decision_id,
    'disposition', p_disposition, 'artifactId', i.artifact_id));
  result := jsonb_strip_nulls(jsonb_build_object('intake', core.case_intake_json(i),
    'case', CASE WHEN p_case_id IS NULL THEN NULL ELSE jsonb_build_object('caseId', kase.case_id,
      'title', kase.title, 'lifecycle', kase.lifecycle, 'version', kase.version) END,
    'decisionId', p_decision_id, 'resolutionEventId', event_id, 'startedWork', '[]'::jsonb));
  PERFORM core.finish_idempotency(t, actor, 'intakes.resolve', p_idempotency_key, 200, result,
    'case_intake', p_intake_id);
  RETURN result;
END $$;

-- Processing reads ---------------------------------------------------------------------

CREATE FUNCTION core.get_processing_item(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = core.current_tenant_id()
     AND namespace IS NOT NULL AND processing_id = (p->>'processingId')::uuid;
  IF NOT core.processing_permitted(v, 'run.read') THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
  RETURN core.processing_item_json(v);
END $$;

CREATE FUNCTION core.lookup_processing_item(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = core.current_tenant_id()
     AND namespace = p->>'namespace' AND content_sha256 = core.require_sha256(p->>'contentSha256');
  IF NOT core.processing_permitted(v, 'run.read') THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
  RETURN core.processing_item_json(v);
END $$;

CREATE FUNCTION core.lookup_intake_receipt(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE i core.case_intakes; v core.processing_items;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO i FROM core.case_intakes WHERE tenant_id = core.current_tenant_id()
     AND source_kind = p->>'source' AND source_key = p->>'externalEventId' AND artifact_id IS NOT NULL;
  IF i.intake_id IS NULL THEN PERFORM core.fail_closed('not_found', 'intake receipt'); END IF;
  SELECT pi.* INTO v FROM core.processing_receipts r JOIN core.processing_items pi
    USING (tenant_id, processing_id) WHERE r.tenant_id = i.tenant_id AND r.intake_id = i.intake_id;
  IF v.processing_id IS NOT NULL AND NOT core.processing_permitted(v, 'run.read') THEN
    PERFORM core.fail_closed('not_found', 'intake receipt');
  END IF;
  RETURN core.case_intake_json(i) || jsonb_strip_nulls(jsonb_build_object('processingId', v.processing_id));
END $$;

-- One authorized, set-based read; unavailable ids do not distinguish absence from denial.
CREATE FUNCTION core.get_processing_batch(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF p->>'tenantId' IS DISTINCT FROM t::text THEN PERFORM core.fail_closed('not_found', 'tenant'); END IF;
  IF jsonb_typeof(p->'processingIds') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p->'processingIds') NOT BETWEEN 1 AND 50
     OR EXISTS (SELECT FROM jsonb_array_elements(p->'processingIds') e
        WHERE jsonb_typeof(e) <> 'string'
           OR e #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    PERFORM core.fail_closed('validation_failed', 'processing batch');
  END IF;
  IF (SELECT count(DISTINCT value) FROM jsonb_array_elements_text(p->'processingIds'))
     <> jsonb_array_length(p->'processingIds') THEN
    PERFORM core.fail_closed('validation_failed', 'processing batch duplicate');
  END IF;
  WITH requested AS (
    SELECT value::uuid AS processing_id, ordinality
      FROM jsonb_array_elements_text(p->'processingIds') WITH ORDINALITY)
  SELECT jsonb_agg(jsonb_build_object('processingId', q.processing_id,
      'status', CASE WHEN pi.processing_id IS NULL THEN 'unavailable' ELSE 'available' END,
      'processing', CASE WHEN pi.processing_id IS NULL THEN NULL ELSE core.processing_item_json(pi) END,
      'run', CASE WHEN pi.processing_id IS NULL THEN NULL ELSE jsonb_build_object('runId', r.run_id,
        'installationId', r.installation_id, 'versionId', r.version_id) END) ORDER BY q.ordinality)
    INTO result
    FROM requested q
    LEFT JOIN core.processing_items pi ON pi.tenant_id = t AND pi.processing_id = q.processing_id
     AND pi.namespace IS NOT NULL
     AND core.run_permitted(t, core.current_principal_id(), pi.run_id, 'run.read')
    LEFT JOIN core.runs r ON r.tenant_id = pi.tenant_id AND r.run_id = pi.run_id;
  RETURN jsonb_build_object('contractVersion', 1, 'items', result, 'generatedAt', clock_timestamp());
END $$;

CREATE FUNCTION core.get_discovery_checkpoint(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.discovery_checkpoints;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO v FROM core.discovery_checkpoints WHERE tenant_id = core.current_tenant_id()
     AND namespace = p->>'namespace' AND checkpoint_key = p->>'key';
  IF v.version IS NULL THEN PERFORM core.fail_closed('not_found', 'discovery checkpoint'); END IF;
  RETURN jsonb_build_object('namespace', v.namespace, 'key', v.checkpoint_key, 'version', v.version,
    'state', v.state);
END $$;

CREATE FUNCTION core.cmd_put_discovery_checkpoint(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  v core.discovery_checkpoints; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  result := core.claim_idempotency(t, actor, 'discovery.put', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF jsonb_typeof(p->'state') IS DISTINCT FROM 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(p->'state')) > 256
     OR jsonb_typeof(p->'expectedVersion') IS DISTINCT FROM 'number'
     OR (p->>'expectedVersion') !~ '^[0-9]{1,9}$' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint properties');
  END IF;
  IF (p->>'expectedVersion')::integer = 0 THEN
    INSERT INTO core.discovery_checkpoints VALUES (t, p->>'namespace', p->>'key', 1, p->'state')
      ON CONFLICT DO NOTHING RETURNING * INTO v;
  ELSE
    UPDATE core.discovery_checkpoints SET version = version + 1, state = p->'state'
     WHERE tenant_id = t AND namespace = p->>'namespace' AND checkpoint_key = p->>'key'
       AND version = (p->>'expectedVersion')::integer RETURNING * INTO v;
  END IF;
  IF v.version IS NULL THEN PERFORM core.fail_closed('version_conflict', 'checkpoint version'); END IF;
  result := jsonb_build_object('namespace', v.namespace, 'key', v.checkpoint_key, 'version', v.version,
    'state', v.state);
  PERFORM core.finish_idempotency(t, actor, 'discovery.put', p_key, 200, result, 'checkpoint', NULL);
  RETURN result;
END $$;

-- Processing commands ------------------------------------------------------------------

-- A registered mailbox source admits only from its live, claimed attachment delivery. The
-- baseline has no mailbox delivery ledger to prove one, so such admissions fail closed.
CREATE FUNCTION core.require_mailbox_processing_admission(p jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM core.mailbox_queue_sources WHERE tenant_id = core.current_tenant_id()
      AND source_key = p->'intake'->>'source') THEN
    PERFORM core.fail_closed('stale_attempt', 'mailbox admission delivery required');
  END IF;
END $$;
ALTER FUNCTION core.require_mailbox_processing_admission(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_mailbox_processing_admission(jsonb) FROM PUBLIC;

CREATE FUNCTION core.cmd_admit_processing_intake(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  intake jsonb := p->'intake';
  accepted jsonb;
  route jsonb;
  v core.processing_items;
  linked uuid;
  receipt uuid;
  attachments jsonb;
  v_source uuid;
  v_digest bytea := core.require_sha256(p->>'contentSha256');
  v_config bytea := core.require_sha256(p->>'configurationSha256');
  v_max integer;
  v_delay integer;
  inst core.agent_installations;
  derived text := encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.require_mailbox_processing_admission(p);
  PERFORM core.lock_request_key(t, actor, 'processing.admit', p_key);
  replay := core.claim_idempotency(t, actor, 'processing.admit', p_key, p_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  IF coalesce(char_length(p->>'namespace'), 0) NOT BETWEEN 1 AND 128
     OR jsonb_typeof(intake) IS DISTINCT FROM 'object'
     OR coalesce(p->>'sourceArtifactId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR coalesce(p->>'maxAttempts', '3') !~ '^[0-9]{1,2}$'
     OR coalesce(p->>'retryDelaySeconds', '60') !~ '^[0-9]{1,5}$' THEN
    PERFORM core.fail_closed('validation_failed', 'processing policy');
  END IF;
  v_source := (p->>'sourceArtifactId')::uuid;
  v_max := COALESCE((p->>'maxAttempts')::integer, 3);
  v_delay := COALESCE((p->>'retryDelaySeconds')::integer, 60);
  IF v_max NOT BETWEEN 1 AND 10 OR v_delay NOT BETWEEN 1 AND 86400 THEN
    PERFORM core.fail_closed('validation_failed', 'processing policy');
  END IF;
  attachments := core.processing_input_attachments(p->'inputAttachments');
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(attachments) e
      WHERE e->>'artifactId' = v_source::text AND e->>'sha256' = p->>'contentSha256') THEN
    PERFORM core.fail_closed('validation_failed', 'processing source commitment');
  END IF;
  accepted := core.cmd_accept_case_intake(gen_random_uuid(), (intake->>'inboxId')::uuid, intake->>'source',
    intake->>'externalEventId', (intake->>'artifactId')::uuid, intake->'artifact'->>'sha256',
    (intake->'artifact'->>'byteLength')::bigint, intake->'artifact'->>'mediaType',
    intake->'artifact'->>'classification', intake->>'sourceType',
    COALESCE(intake->'sourceMetadata', '{}'::jsonb), intake->>'fingerprint',
    'processing-intake:' || derived, p_hash);
  receipt := (accepted->>'intakeId')::uuid;
  -- The transaction lock covers the absent-row race; the unique index is the invariant.
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':' || (p->>'namespace') || ':'
    || encode(v_digest, 'hex'), 113));
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = t AND namespace = p->>'namespace'
     AND content_sha256 = v_digest FOR UPDATE;
  IF v.processing_id IS NULL THEN
    route := core.admit_intake_triage(receipt, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
      (p->>'installationId')::uuid, v_max, 'processing-triage:' || derived, p_hash);
    SELECT ai.* INTO inst FROM core.agent_installations ai JOIN core.runs r USING (tenant_id, installation_id)
      WHERE r.tenant_id = t AND r.run_id = (route->>'runId')::uuid;
    INSERT INTO core.processing_items (tenant_id, definition_id, installation_id, run_id, work_item_id,
      queue_name, external_key, namespace, content_sha256, configuration_sha256, source_artifact_id,
      intake_id, max_attempts, retry_delay_seconds)
    SELECT t, w.definition_id, inst.installation_id, w.run_id, w.work_item_id, w.queue_name,
      (p->>'namespace') || ':' || encode(v_digest, 'hex'), p->>'namespace', v_digest, v_config, v_source,
      receipt, v_max, v_delay
      FROM core.work_items w WHERE w.tenant_id = t AND w.work_item_id = (route->>'workItemId')::uuid
    RETURNING * INTO v;
    PERFORM core.bind_admitted_artifact(t, (e->>'artifactId')::uuid, v.run_id, v.work_item_id)
      FROM jsonb_array_elements(attachments) e;
  ELSE
    IF NOT core.processing_permitted(v, 'run.read') THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
    IF v.configuration_sha256 IS DISTINCT FROM v_config OR v.max_attempts <> v_max
       OR v.retry_delay_seconds <> v_delay
       OR (p->>'installationId' IS NOT NULL AND v.installation_id IS DISTINCT FROM (p->>'installationId')::uuid) THEN
      PERFORM core.fail_closed('idempotency_conflict', 'processing policy is immutable');
    END IF;
  END IF;
  SELECT processing_id INTO linked FROM core.processing_receipts WHERE tenant_id = t AND intake_id = receipt;
  IF linked IS NOT NULL AND linked <> v.processing_id THEN
    PERFORM core.fail_closed('idempotency_conflict', 'receipt processing identity');
  END IF;
  INSERT INTO core.processing_receipts VALUES (t, receipt, v.processing_id) ON CONFLICT DO NOTHING;
  result := core.processing_item_json(v);
  PERFORM core.finish_idempotency(t, actor, 'processing.admit', p_key, 202, result, 'processing',
    v.processing_id);
  RETURN result;
END $$;

-- Governed admission pins a governance snapshot. The baseline keeps no governance snapshot
-- store, so no snapshot identity can match and the admission fails closed (000152).
CREATE FUNCTION core.cmd_admit_governed_processing_intake(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  PERFORM core.fail_closed('validation_failed', 'admission snapshot identity');
  RETURN NULL;
END $$;

-- A claim of a processing work item starts one processing attempt within its budget.
CREATE FUNCTION core.start_processing_attempt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM core.processing_items WHERE tenant_id = NEW.tenant_id
      AND work_item_id = NEW.work_item_id AND namespace IS NOT NULL) THEN
    UPDATE core.processing_items SET attempts = attempts + 1, state = 'processing', retry_at = NULL,
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = NEW.tenant_id AND work_item_id = NEW.work_item_id
       AND state IN ('queued', 'retry') AND attempts < max_attempts
       AND (retry_at IS NULL OR retry_at <= clock_timestamp());
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'processing budget or state'); END IF;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.start_processing_attempt() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.start_processing_attempt() FROM PUBLIC;
CREATE TRIGGER work_attempts_processing_claim BEFORE INSERT ON core.work_attempts
  FOR EACH ROW EXECUTE FUNCTION core.start_processing_attempt();

CREATE FUNCTION core.processing_apply_outcome(a core.work_attempts, p_outcome text, p_reason text,
  p_artifact uuid, p_awaited_action uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v core.processing_items; w core.work_items; next_state text := p_outcome; due timestamptz;
BEGIN
  SELECT * INTO w FROM core.work_items WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id FOR UPDATE;
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id
     AND namespace IS NOT NULL FOR UPDATE;
  IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
  IF w.lifecycle <> 'claimed' OR w.generation <> a.generation OR v.state <> 'processing' THEN
    PERFORM core.fail_closed('stale_attempt', 'processing attempt');
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('completed', 'retry', 'review_required', 'paused')
     OR coalesce(char_length(p_reason), 0) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'processing outcome');
  END IF;
  IF ((p_reason = 'awaiting_action' AND p_outcome = 'paused')
      OR (p_reason = 'action_reconciliation_required' AND p_outcome = 'review_required'))
     AND p_awaited_action IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'awaited action required');
  END IF;
  -- The baseline binds no actions to work items, so no action can be awaited.
  IF p_awaited_action IS NOT NULL THEN PERFORM core.fail_closed('validation_failed', 'invalid awaited action'); END IF;
  IF NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = a.tenant_id AND artifact_id = p_artifact
      AND work_item_id = a.work_item_id AND status = 'finalized') THEN
    PERFORM core.fail_closed('not_found', 'result artifact');
  END IF;
  IF p_outcome = 'retry' AND v.attempts >= v.max_attempts THEN next_state := 'review_required'; END IF;
  UPDATE core.work_attempts SET lifecycle = CASE WHEN p_outcome = 'completed' THEN 'completed' ELSE 'failed' END,
      error_code = CASE WHEN p_outcome = 'completed' THEN NULL ELSE p_reason END, finished_at = clock_timestamp()
   WHERE tenant_id = a.tenant_id AND attempt_id = a.attempt_id;
  UPDATE core.executions SET status = 'cancelled', finished_at = clock_timestamp()
   WHERE tenant_id = a.tenant_id AND attempt_id = a.attempt_id AND status = 'running';
  IF next_state = 'retry' THEN
    due := clock_timestamp() + make_interval(secs => v.retry_delay_seconds);
    UPDATE core.work_items SET lifecycle = 'queued', generation = generation + 1, available_at = due,
        updated_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id;
    UPDATE core.runs SET lifecycle = 'queued', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND run_id = a.run_id;
  ELSE
    UPDATE core.work_items SET lifecycle = 'settled',
        settlement_kind = CASE WHEN next_state = 'completed' THEN 'completed' ELSE 'failed' END,
        updated_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id;
    UPDATE core.runs SET lifecycle = CASE WHEN next_state = 'completed' THEN 'succeeded'
          WHEN next_state = 'paused' THEN 'waiting' ELSE 'failed' END,
        finished_at = CASE WHEN next_state = 'paused' THEN NULL ELSE clock_timestamp() END,
        output = (SELECT jsonb_build_object('sha256', encode(content_sha256, 'hex'), 'artifactId', artifact_id)
                    FROM core.artifacts WHERE tenant_id = a.tenant_id AND artifact_id = p_artifact),
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND run_id = a.run_id;
  END IF;
  UPDATE core.processing_items SET state = next_state,
      attempts = attempts - CASE WHEN next_state = 'paused' THEN 1 ELSE 0 END,
      retry_at = due, reason_code = p_reason, result_artifact_id = p_artifact, version = version + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = v.tenant_id AND processing_id = v.processing_id RETURNING * INTO v;
  PERFORM core.record_tenant_event(v.tenant_id, 'processing.outcome', core.processing_item_json(v)
    || jsonb_build_object('attemptId', a.attempt_id, 'expired', false));
  RETURN core.processing_item_json(v);
END $$;
ALTER FUNCTION core.processing_apply_outcome(core.work_attempts, text, text, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_apply_outcome(core.work_attempts, text, text, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_settle_processing_attempt(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE a core.work_attempts; cp core.checkpoints; result jsonb; actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('worker');
  IF coalesce(p->>'generation', '') !~ '^[0-9]{1,9}$'
     OR coalesce(p->>'resultArtifactId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    PERFORM core.fail_closed('validation_failed', 'processing evidence required');
  END IF;
  a := core.live_worker_attempt((p->>'attemptId')::uuid, (p->>'generation')::integer);
  result := core.claim_idempotency(a.tenant_id, actor, 'processing.outcome', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF EXISTS (SELECT FROM core.processing_items pi JOIN core.human_decision_requests r
      ON r.tenant_id = pi.tenant_id AND r.processing_id = pi.processing_id
      WHERE pi.tenant_id = a.tenant_id AND pi.work_item_id = a.work_item_id AND r.state <> 'continued') THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'managed decision unresolved');
  END IF;
  -- The result must be evidence recorded by an execution of this attempt.
  IF NOT EXISTS (SELECT FROM core.events ev JOIN core.executions e
      ON e.tenant_id = ev.tenant_id AND e.execution_id::text = ev.payload->>'executionId'
      WHERE ev.tenant_id = a.tenant_id AND ev.event_type = 'execution.evidence'
        AND ev.payload->>'artifactId' = p->>'resultArtifactId' AND e.attempt_id = a.attempt_id) THEN
    PERFORM core.fail_closed('not_found', 'attempt result evidence');
  END IF;
  IF p->>'checkpointId' IS NOT NULL THEN
    IF p->>'outcome' IS DISTINCT FROM 'paused' THEN
      PERFORM core.fail_closed('validation_failed', 'checkpoint requires paused outcome');
    END IF;
    SELECT c.* INTO cp FROM core.checkpoints c JOIN core.executions e
      USING (tenant_id, run_id, work_item_id, attempt_id, generation, execution_id)
     WHERE c.tenant_id = a.tenant_id AND c.attempt_id = a.attempt_id AND c.generation = a.generation
       AND c.checkpoint_id = (p->>'checkpointId')::uuid AND c.format_version = 2
       AND c.state->>'format' = 'agentdb.checkpoint.v2';
    IF cp.checkpoint_id IS NULL THEN PERFORM core.fail_closed('not_found', 'checkpoint'); END IF;
    -- The paused outcome pins its checkpoint as the work item's resume point.
    UPDATE core.work_items SET payload = payload || jsonb_build_object('resume', jsonb_build_object(
        'checkpointId', cp.checkpoint_id, 'artifactId', cp.checkpoint_id,
        'priorExecutionId', cp.execution_id, 'checkpointFormat', 'agentdb.checkpoint.v2',
        'sha256', encode(cp.state_sha256, 'hex'), 'byteLength', octet_length(convert_to(cp.state::text, 'UTF8')),
        'mediaType', 'application/json', 'classification', 'internal', 'classificationRegistryVersion', 1,
        'delivery', jsonb_build_object('inlineUtf8', cp.state::text)))
     WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id;
  ELSIF p->>'outcome' = 'paused' THEN
    UPDATE core.work_items SET payload = payload - 'resume'
     WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id AND payload ? 'resume';
  END IF;
  result := core.processing_apply_outcome(a, p->>'outcome', p->>'reasonCode',
    (p->>'resultArtifactId')::uuid, (p->>'awaitedActionId')::uuid);
  PERFORM core.finish_idempotency(a.tenant_id, actor, 'processing.outcome', p_key, 200, result,
    'attempt', a.attempt_id);
  RETURN result;
END $$;

-- An operator requeue starts the item afresh on the same work item (dispatch). The
-- committed-model recovery requeue needs the invoice checkpoint lineage the baseline
-- does not keep and fails closed.
CREATE FUNCTION core.cmd_requeue_processing_item(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  v core.processing_items; previous core.processing_items; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.queue_require_recovery_active();
  result := core.claim_idempotency(t, actor, 'processing.requeue', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = t AND namespace IS NOT NULL
     AND processing_id = (p->>'processingId')::uuid FOR UPDATE;
  IF NOT core.processing_permitted(v, 'run.cancel') THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
  previous := v;
  IF jsonb_typeof(p->'expectedVersion') IS DISTINCT FROM 'number'
     OR v.version::text IS DISTINCT FROM p->>'expectedVersion' THEN
    PERFORM core.fail_closed('version_conflict', 'processing version');
  END IF;
  IF v.state NOT IN ('review_required', 'paused') THEN
    PERFORM core.fail_closed('invalid_transition', 'processing requeue');
  END IF;
  IF EXISTS (SELECT FROM core.human_decision_requests r WHERE r.tenant_id = t
      AND r.processing_id = v.processing_id AND r.state <> 'continued') THEN
    PERFORM core.fail_closed('invalid_transition', 'managed decision requeue');
  END IF;
  IF p->>'reasonCode' IS NULL OR char_length(p->>'reasonCode') NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'reason code');
  END IF;
  IF p->>'reasonCode' = 'resume_committed_model' THEN
    PERFORM core.fail_closed('invalid_transition', 'committed model recovery state');
  END IF;
  UPDATE core.work_items SET lifecycle = 'queued', settlement_kind = NULL, generation = generation + 1,
      job_id = NULL, available_at = clock_timestamp(), payload = payload - 'resume',
      attempt_count = 0, updated_at = clock_timestamp()
   WHERE tenant_id = t AND work_item_id = v.work_item_id;
  UPDATE core.runs SET lifecycle = 'queued', finished_at = NULL, version = version + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND run_id = v.run_id;
  UPDATE core.processing_items SET state = 'queued',
      attempts = CASE WHEN v.state = 'paused' THEN attempts ELSE 0 END, retry_at = NULL,
      reason_code = p->>'reasonCode', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = t AND processing_id = v.processing_id RETURNING * INTO v;
  PERFORM core.record_tenant_event(t, 'processing.requeued', jsonb_build_object('actorPrincipalId', actor,
    'previous', core.processing_item_json(previous), 'current', core.processing_item_json(v)));
  result := core.processing_item_json(v);
  PERFORM core.finish_idempotency(t, actor, 'processing.requeue', p_key, 202, result, 'processing',
    v.processing_id);
  RETURN result;
END $$;

-- A tenant administrator imports a terminal legacy outcome for content not yet processed.
CREATE FUNCTION core.cmd_import_processing_item(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  v core.processing_items; previous core.processing_items; admitted jsonb; result jsonb;
  commitment bytea; outcome core.artifacts;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t AND m.principal_id = actor
      AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant administrator required');
  END IF;
  result := core.claim_idempotency(t, actor, 'processing.import', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF p->>'state' IS NULL OR p->>'state' NOT IN ('completed', 'review_required')
     OR coalesce(char_length(p->>'legacyId'), 0) NOT BETWEEN 1 AND 256
     OR coalesce(char_length(p->>'reasonCode'), 0) NOT BETWEEN 1 AND 128
     OR coalesce(p->>'attempts', '') !~ '^[0-9]{1,2}$' OR (p->>'attempts')::integer > 10
     OR coalesce(p->>'resultArtifactId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    PERFORM core.fail_closed('validation_failed', 'processing import');
  END IF;
  outcome := core.intake_finalized_artifact(t, (p->>'resultArtifactId')::uuid);
  admitted := core.cmd_admit_processing_intake(p->'admission', p_key, p_hash);
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = t
     AND processing_id = (admitted->>'processingId')::uuid FOR UPDATE;
  commitment := sha256(convert_to((p - 'idempotencyKey')::text, 'UTF8'));
  IF v.import_identity IS NOT NULL THEN
    IF v.import_identity <> p->>'legacyId' OR v.import_commitment <> commitment THEN
      PERFORM core.fail_closed('idempotency_conflict', 'processing import commitment');
    END IF;
  ELSIF v.state <> 'queued' OR v.attempts <> 0
     OR EXISTS (SELECT FROM core.work_attempts WHERE tenant_id = t AND work_item_id = v.work_item_id) THEN
    PERFORM core.fail_closed('invalid_transition', 'processing already started');
  ELSE
    previous := v;
    UPDATE core.processing_items SET state = p->>'state', reason_code = p->>'reasonCode',
        attempts = (p->>'attempts')::integer, result_artifact_id = outcome.artifact_id,
        import_identity = p->>'legacyId', import_commitment = commitment, version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = t AND processing_id = v.processing_id RETURNING * INTO v;
    UPDATE core.work_items SET lifecycle = 'settled',
        settlement_kind = CASE WHEN v.state = 'completed' THEN 'completed' ELSE 'failed' END,
        updated_at = clock_timestamp()
     WHERE tenant_id = t AND work_item_id = v.work_item_id;
    UPDATE core.runs SET lifecycle = CASE WHEN v.state = 'completed' THEN 'succeeded' ELSE 'failed' END,
        finished_at = clock_timestamp(), output = jsonb_build_object('sha256',
          encode(outcome.content_sha256, 'hex'), 'artifactId', outcome.artifact_id),
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = t AND run_id = v.run_id;
    PERFORM core.record_tenant_event(t, 'processing.imported', jsonb_build_object('actorPrincipalId', actor,
      'legacyId', v.import_identity, 'importCommitment', encode(v.import_commitment, 'hex'),
      'previous', core.processing_item_json(previous), 'current', core.processing_item_json(v)));
  END IF;
  result := core.processing_item_json(v);
  PERFORM core.finish_idempotency(t, actor, 'processing.import', p_key, 201, result, 'processing',
    v.processing_id);
  RETURN result;
END $$;

-- The queue failure path settles a processing item's retry budget (000116).
CREATE OR REPLACE FUNCTION core.queue_fail_attempt(p_attempt uuid, p_generation integer, p_token text,
  p_reason text, p_artifact uuid, p_retry boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  a core.work_attempts;
  v core.processing_items;
  requeued boolean := false;
  result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt, p_token);
  a := core.live_worker_attempt(p_attempt, p_generation);
  IF p_artifact IS NOT NULL AND NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = a.tenant_id
      AND artifact_id = p_artifact AND work_item_id = a.work_item_id AND status = 'finalized') THEN
    PERFORM core.fail_closed('not_found', 'result artifact');
  END IF;
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = a.tenant_id
     AND work_item_id = a.work_item_id AND namespace IS NOT NULL FOR UPDATE;
  IF v.processing_id IS NOT NULL THEN
    IF coalesce(char_length(p_reason), 0) NOT BETWEEN 1 AND 128 THEN
      PERFORM core.fail_closed('validation_failed', 'queue failure reason');
    END IF;
    IF p_artifact IS NOT NULL AND NOT EXISTS (SELECT FROM core.events ev JOIN core.executions e
        ON e.tenant_id = ev.tenant_id AND e.execution_id::text = ev.payload->>'executionId'
        WHERE ev.tenant_id = a.tenant_id AND ev.event_type = 'execution.evidence'
          AND ev.payload->>'artifactId' = p_artifact::text AND e.attempt_id = a.attempt_id) THEN
      PERFORM core.fail_closed('not_found', 'attempt result evidence');
    END IF;
    IF EXISTS (SELECT FROM core.human_decision_requests r WHERE r.tenant_id = v.tenant_id
        AND r.processing_id = v.processing_id AND r.state <> 'continued') THEN
      PERFORM core.fail_closed('completion_requirements_unmet', 'managed decision unresolved');
    END IF;
  END IF;
  UPDATE core.work_attempts SET error_code = p_reason WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt;
  IF p_retry THEN
    UPDATE core.work_items SET lifecycle = 'queued', generation = generation + 1, updated_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id AND attempt_count < max_attempts
       AND (v.processing_id IS NULL OR v.attempts < v.max_attempts);
    requeued := FOUND;
  END IF;
  IF requeued THEN
    UPDATE core.work_attempts SET lifecycle = 'failed', finished_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt;
    result := jsonb_build_object('attemptId', p_attempt, 'lifecycle', 'failed', 'generation', p_generation);
  ELSE
    result := core.cmd_fail_attempt(p_attempt, p_generation, p_attempt::text, sha256(uuid_send(p_attempt)));
  END IF;
  IF v.processing_id IS NOT NULL THEN
    UPDATE core.processing_items SET state = CASE WHEN requeued THEN 'retry' ELSE 'review_required' END,
        retry_at = NULL, reason_code = p_reason, result_artifact_id = p_artifact, version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = v.tenant_id AND processing_id = v.processing_id RETURNING * INTO v;
    PERFORM core.record_tenant_event(v.tenant_id, 'processing.outcome', core.processing_item_json(v)
      || jsonb_build_object('attemptId', p_attempt, 'expired', false));
    result := result || jsonb_build_object('processing', core.processing_item_json(v));
  END IF;
  RETURN result;
END $$;

-- Human decisions ----------------------------------------------------------------------

CREATE FUNCTION core.human_decider_authorized(t uuid, decider uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT FROM core.principals p
    JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = t
    JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = t
    WHERE p.principal_id = decider AND p.status = 'active' AND m.revoked_at IS NULL
      AND m.valid_from <= clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
      AND g.revoked_at IS NULL AND g.capability = 'human.decide' AND g.scope = '{}'::jsonb);
$$;
ALTER FUNCTION core.human_decider_authorized(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.human_decider_authorized(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.human_decision_json(r core.human_decision_requests) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('requestId', r.request_id,
    'workItemId', r.work_item_id, 'attemptId', r.attempt_id, 'generation', r.generation,
    'runId', r.run_id, 'caseId', r.case_id, 'taskId', r.task_id, 'operationId', r.operation_id,
    'payloadSha256', encode(r.payload_sha256, 'hex'), 'authorizedDeciderId', r.authorized_decider_id,
    'expiresAt', r.expires_at, 'agentVersionId', r.agent_version_id,
    'agentManifestSha256', encode(r.agent_manifest_sha256, 'hex'), 'packagePins', r.package_pins,
    'packagePinsSha256', encode(r.package_pins_sha256, 'hex'), 'waitId', r.wait_id,
    'attentionId', r.attention_id, 'state', r.state,
    'successorWorkItemId', r.successor_work_item_id, 'successorDispatchId', r.successor_work_item_id));
$$;
ALTER FUNCTION core.human_decision_json(core.human_decision_requests) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.human_decision_json(core.human_decision_requests) FROM PUBLIC;

-- The installation's approved module packages, in the form a decision pins them.
CREATE FUNCTION core.human_decision_packages(t uuid, inst uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey', m.module_key, 'version', m.module_version,
    'artifactSha256', m.artifact_sha256) ORDER BY m.module_key), '[]'::jsonb)
    FROM core.agent_installation_modules b JOIN core.tenant_module_installations m USING (tenant_id, module_key)
   WHERE b.tenant_id = t AND b.installation_id = inst;
$$;
ALTER FUNCTION core.human_decision_packages(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.human_decision_packages(uuid, uuid) FROM PUBLIC;

-- Close the owned wait and attention when the decision cannot create a continuation.
CREATE FUNCTION core.close_human_decision(t uuid, p_request uuid, p_reason text)
RETURNS core.human_decision_requests LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE r core.human_decision_requests;
BEGIN
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = t AND request_id = p_request FOR UPDATE;
  IF r.state = 'continued' THEN RETURN r; END IF;
  IF p_reason = 'cancelled' AND r.state IN ('pending', 'approved') THEN
    UPDATE core.human_decision_requests SET state = 'cancelled' WHERE tenant_id = t AND request_id = p_request
      RETURNING * INTO r;
  ELSIF p_reason = 'expired' AND r.state = 'pending' THEN
    UPDATE core.human_decision_requests SET state = 'expired' WHERE tenant_id = t AND request_id = p_request
      RETURNING * INTO r;
  END IF;
  UPDATE core.waits SET status = CASE WHEN r.state = 'expired' THEN 'expired' ELSE 'cancelled' END,
      version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = t AND wait_id = r.wait_id AND status = 'waiting';
  UPDATE core.attention_items SET status = 'resolved', resolved_at = clock_timestamp(),
      version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = t AND attention_id = r.attention_id AND status IN ('open', 'acknowledged');
  RETURN r;
END $$;
ALTER FUNCTION core.close_human_decision(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.close_human_decision(uuid, uuid, text) FROM PUBLIC;

CREATE FUNCTION core.cmd_request_human_decision(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor uuid := core.current_principal_id();
  a core.work_attempts;
  origin core.work_attempts;
  w core.work_items;
  run core.runs;
  v core.processing_items;
  manifest bytea;
  packages jsonb;
  r core.human_decision_requests;
  decider uuid;
  expiry timestamptz;
  payload bytea;
  replay jsonb;
  result jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  IF jsonb_typeof(p) <> 'object' OR coalesce(p->>'operationId', '') !~ '^[a-z][a-z0-9._-]{1,127}$'
     OR coalesce(p->>'payloadSha256', '') !~ '^[0-9a-f]{64}$'
     OR coalesce(p->>'authorizedDeciderId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR p->>'expiresAt' IS NULL OR coalesce(p->>'generation', '') !~ '^[0-9]{1,9}$' THEN
    PERFORM core.fail_closed('validation_failed', 'human decision request');
  END IF;
  decider := (p->>'authorizedDeciderId')::uuid;
  expiry := (p->>'expiresAt')::timestamptz;
  payload := decode(p->>'payloadSha256', 'hex');
  IF expiry > clock_timestamp() + interval '30 days' THEN
    PERFORM core.fail_closed('validation_failed', 'human decision expiry');
  END IF;
  a := core.live_worker_attempt((p->>'attemptId')::uuid, (p->>'generation')::integer);
  SELECT * INTO w FROM core.work_items WHERE tenant_id = a.tenant_id AND work_item_id = a.work_item_id FOR UPDATE;
  IF w.lifecycle <> 'claimed' OR w.generation <> a.generation THEN
    PERFORM core.fail_closed('stale_attempt', 'human decision work');
  END IF;
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = w.tenant_id
     AND work_item_id = w.work_item_id AND namespace IS NOT NULL FOR UPDATE;
  IF v.processing_id IS NOT NULL AND (v.state <> 'processing' OR v.run_id IS DISTINCT FROM w.run_id) THEN
    PERFORM core.fail_closed('stale_attempt', 'managed decision processing');
  END IF;
  IF NOT core.human_decider_authorized(a.tenant_id, decider) OR decider = actor THEN
    PERFORM core.fail_closed('permission_denied', 'human decider');
  END IF;
  SELECT * INTO run FROM core.runs WHERE tenant_id = w.tenant_id AND run_id = w.run_id FOR SHARE NOWAIT;
  IF run.run_id IS NULL OR run.lifecycle NOT IN ('queued', 'running', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', 'terminal run');
  END IF;
  SELECT CASE WHEN config_fingerprint->>'manifestSha256' ~ '^[0-9a-f]{64}$'
      THEN decode(config_fingerprint->>'manifestSha256', 'hex') END INTO manifest
    FROM core.agent_versions WHERE tenant_id = run.tenant_id AND version_id = run.version_id
     AND status = 'published';
  IF manifest IS NULL THEN PERFORM core.fail_closed('version_conflict', 'human decision agent pin'); END IF;
  packages := core.human_decision_packages(run.tenant_id, run.installation_id);
  IF w.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.cases WHERE tenant_id = w.tenant_id AND case_id = w.case_id
       AND lifecycle IN ('open', 'in_progress', 'waiting') FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'terminal case'); END IF;
    IF w.task_id IS NOT NULL THEN
      PERFORM 1 FROM core.tasks WHERE tenant_id = w.tenant_id AND task_id = w.task_id
         AND lifecycle IN ('ready', 'running', 'waiting') FOR UPDATE NOWAIT;
      IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'terminal task'); END IF;
    END IF;
  END IF;
  replay := core.claim_idempotency(a.tenant_id, actor, 'human.decision.request', p_key, p_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = w.tenant_id
     AND work_item_id = w.work_item_id FOR UPDATE;
  IF r.request_id IS NOT NULL THEN
    IF r.operation_id IS DISTINCT FROM p->>'operationId' OR r.payload_sha256 IS DISTINCT FROM payload
       OR r.authorized_decider_id IS DISTINCT FROM decider OR r.expires_at IS DISTINCT FROM expiry
       OR r.installation_id IS DISTINCT FROM run.installation_id
       OR r.agent_version_id IS DISTINCT FROM run.version_id
       OR r.agent_manifest_sha256 IS DISTINCT FROM manifest OR r.package_pins IS DISTINCT FROM packages
       OR r.processing_id IS DISTINCT FROM v.processing_id THEN
      PERFORM core.fail_closed('idempotency_conflict', 'human decision identity');
    END IF;
    IF r.attempt_id = a.attempt_id THEN
      IF r.stable_key IS DISTINCT FROM p_key OR r.request_sha256 IS DISTINCT FROM p_hash THEN
        PERFORM core.fail_closed('idempotency_conflict', 'human decision origin key');
      END IF;
    ELSE
      -- A redelivery of the same broker job may reassert the request after the origin expired.
      IF r.state IN ('continued', 'cancelled') THEN
        PERFORM core.fail_closed('invalid_transition', 'human decision closed');
      END IF;
      SELECT * INTO origin FROM core.work_attempts WHERE tenant_id = r.tenant_id
         AND attempt_id = r.continuation_attempt_id;
      IF origin.lifecycle IS DISTINCT FROM 'expired' OR origin.work_item_id IS DISTINCT FROM a.work_item_id
         OR w.job_id IS NULL OR origin.delivery_generation IS NULL OR a.delivery_generation IS NULL
         OR origin.delivery_generation >= a.delivery_generation THEN
        PERFORM core.fail_closed('stale_attempt', 'human decision replacement');
      END IF;
      UPDATE core.human_decision_requests SET continuation_attempt_id = a.attempt_id,
          continuation_generation = a.generation
       WHERE tenant_id = r.tenant_id AND request_id = r.request_id RETURNING * INTO r;
    END IF;
  ELSE
    IF expiry <= clock_timestamp() THEN PERFORM core.fail_closed('validation_failed', 'human decision expiry'); END IF;
    r.wait_id := gen_random_uuid();
    r.attention_id := gen_random_uuid();
    INSERT INTO core.waits (tenant_id, wait_id, run_id, case_id, task_id, work_item_id, attempt_id,
      wait_kind, predicate, wake_at, status)
    VALUES (w.tenant_id, r.wait_id, w.run_id, w.case_id, w.task_id, w.work_item_id, a.attempt_id,
      'human_decision', jsonb_build_object('operationId', p->>'operationId'), expiry, 'waiting');
    INSERT INTO core.attention_items (tenant_id, attention_id, case_id, task_id, run_id, work_item_id,
      category, summary, assigned_principal_id)
    VALUES (w.tenant_id, r.attention_id, w.case_id, w.task_id, w.run_id, w.work_item_id,
      'human_decision', 'human decision: ' || (p->>'operationId'), decider);
    INSERT INTO core.human_decision_requests (tenant_id, request_id, work_item_id, attempt_id, generation,
      continuation_attempt_id, continuation_generation, run_id, case_id, task_id, processing_id,
      operation_id, stable_key, request_sha256, payload_sha256, authorized_decider_id, expires_at,
      installation_id, agent_version_id, agent_manifest_sha256, package_pins, package_pins_sha256,
      wait_id, attention_id, successor_work_item_id)
    VALUES (w.tenant_id, gen_random_uuid(), w.work_item_id, a.attempt_id, a.generation, a.attempt_id,
      a.generation, w.run_id, w.case_id, w.task_id, v.processing_id, p->>'operationId', p_key, p_hash,
      payload, decider, expiry, run.installation_id, run.version_id, manifest, packages,
      sha256(convert_to(packages::text, 'UTF8')), r.wait_id, r.attention_id, gen_random_uuid())
    RETURNING * INTO r;
    IF w.case_id IS NOT NULL THEN
      UPDATE core.cases SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = w.tenant_id AND case_id = w.case_id AND lifecycle IN ('open', 'in_progress');
      UPDATE core.tasks SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = w.tenant_id AND task_id = w.task_id AND lifecycle = 'running';
    END IF;
    PERFORM core.record_tenant_event(r.tenant_id, 'human.decision.requested', core.human_decision_json(r));
  END IF;
  result := core.human_decision_json(r);
  PERFORM core.finish_idempotency(a.tenant_id, actor, 'human.decision.request', p_key, 201, result,
    'human-decision', r.request_id);
  RETURN result;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict', 'human decision parent changing');
END $$;

-- Both the decider and the park path call this in their own transaction. Work is locked
-- before the request in both paths; parent locks never wait.
CREATE FUNCTION core.wake_human_decision(p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  r core.human_decision_requests;
  w core.work_items;
  run core.runs;
  manifest bytea;
  v core.processing_items;
BEGIN
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
     AND request_id = p_request;
  IF r.request_id IS NULL THEN PERFORM core.fail_closed('not_found', 'human decision'); END IF;
  SELECT * INTO w FROM core.work_items WHERE tenant_id = r.tenant_id AND work_item_id = r.work_item_id
    FOR UPDATE NOWAIT;
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = r.tenant_id
     AND request_id = p_request FOR UPDATE;
  IF w.run_id IS DISTINCT FROM r.run_id OR w.case_id IS DISTINCT FROM r.case_id
     OR w.task_id IS DISTINCT FROM r.task_id THEN
    PERFORM core.fail_closed('version_conflict', 'human decision lineage');
  END IF;
  IF r.state = 'continued' THEN RETURN core.human_decision_json(r); END IF;
  IF w.lifecycle IN ('dead', 'settled', 'cancelled') OR EXISTS (SELECT FROM core.runs
      WHERE tenant_id = r.tenant_id AND run_id = r.run_id AND lifecycle = 'cancelled') THEN
    r := core.close_human_decision(r.tenant_id, r.request_id, 'cancelled');
    RETURN core.human_decision_json(r);
  END IF;
  IF r.state = 'pending' AND r.expires_at <= clock_timestamp() THEN
    UPDATE core.human_decision_requests SET state = 'expired' WHERE tenant_id = r.tenant_id
       AND request_id = p_request RETURNING * INTO r;
  END IF;
  IF w.lifecycle <> 'parked' THEN RETURN core.human_decision_json(r); END IF;
  IF w.generation IS DISTINCT FROM r.continuation_generation THEN
    PERFORM core.fail_closed('version_conflict', 'human decision continuation generation');
  END IF;
  SELECT * INTO v FROM core.processing_items WHERE tenant_id = r.tenant_id AND processing_id = r.processing_id
    FOR UPDATE;
  IF r.state IN ('rejected', 'expired', 'cancelled') THEN
    r := core.close_human_decision(r.tenant_id, r.request_id, r.state);
    UPDATE core.work_items SET lifecycle = 'dead', updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND work_item_id = w.work_item_id AND lifecycle = 'parked';
    UPDATE core.runs SET lifecycle = 'failed', finished_at = clock_timestamp(), version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND run_id = r.run_id AND lifecycle IN ('queued', 'running', 'waiting');
    UPDATE core.tasks SET lifecycle = 'failed', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND task_id = r.task_id AND lifecycle IN ('ready', 'running', 'waiting');
    IF r.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = r.tenant_id
        AND case_id = r.case_id AND status = 'waiting') THEN
      UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = r.tenant_id AND case_id = r.case_id AND lifecycle = 'waiting';
    END IF;
    IF v.processing_id IS NOT NULL AND v.work_item_id = r.work_item_id AND v.state = 'paused' THEN
      UPDATE core.processing_items SET state = 'review_required', reason_code = 'human_decision_' || r.state,
          retry_at = NULL, version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = r.tenant_id AND processing_id = v.processing_id;
    END IF;
    RETURN core.human_decision_json(r);
  END IF;
  IF r.state <> 'approved' THEN RETURN core.human_decision_json(r); END IF;
  IF NOT EXISTS (SELECT FROM core.human_decision_receipts x WHERE x.tenant_id = r.tenant_id
      AND x.request_id = r.request_id AND x.decision = 'approve' AND x.payload_sha256 = r.payload_sha256
      AND x.agent_version_id = r.agent_version_id AND x.package_pins_sha256 = r.package_pins_sha256
      AND x.decider_id = r.authorized_decider_id) THEN
    PERFORM core.fail_closed('permission_denied', 'human decision receipt');
  END IF;
  SELECT * INTO run FROM core.runs WHERE tenant_id = r.tenant_id AND run_id = r.run_id FOR SHARE NOWAIT;
  IF run.lifecycle NOT IN ('queued', 'running', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', 'terminal run');
  END IF;
  SELECT decode(config_fingerprint->>'manifestSha256', 'hex') INTO manifest FROM core.agent_versions
   WHERE tenant_id = run.tenant_id AND version_id = run.version_id;
  IF run.version_id IS DISTINCT FROM r.agent_version_id OR manifest IS DISTINCT FROM r.agent_manifest_sha256
     OR core.human_decision_packages(r.tenant_id, run.installation_id) IS DISTINCT FROM r.package_pins THEN
    PERFORM core.fail_closed('version_conflict', 'human decision pins');
  END IF;
  IF r.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.cases WHERE tenant_id = r.tenant_id AND case_id = r.case_id
       AND lifecycle IN ('open', 'in_progress', 'waiting') FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'terminal case'); END IF;
  END IF;
  -- The parked continuation attempt and its v2 resume point.
  IF NOT EXISTS (SELECT FROM core.work_attempts WHERE tenant_id = r.tenant_id
      AND attempt_id = r.continuation_attempt_id AND work_item_id = r.work_item_id
      AND generation = r.continuation_generation AND lifecycle = 'parked')
     OR w.payload->'resume'->>'checkpointFormat' IS DISTINCT FROM 'agentdb.checkpoint.v2'
     OR NOT EXISTS (SELECT FROM core.checkpoints c WHERE c.tenant_id = r.tenant_id
      AND c.checkpoint_id::text = w.payload->'resume'->>'checkpointId'
      AND c.attempt_id = r.continuation_attempt_id) THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'human decision checkpoint');
  END IF;
  UPDATE core.waits SET status = 'satisfied', satisfied_at = clock_timestamp(), version = version + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = r.tenant_id AND wait_id = r.wait_id AND status = 'waiting';
  IF NOT FOUND AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = r.tenant_id
      AND wait_id = r.wait_id AND status = 'satisfied') THEN
    PERFORM core.fail_closed('version_conflict', 'human wait');
  END IF;
  UPDATE core.attention_items SET status = 'resolved', resolved_at = clock_timestamp(),
      version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = r.tenant_id AND attention_id = r.attention_id AND status IN ('open', 'acknowledged');
  -- The approval and its receipt are durable while another wait holds the parked work;
  -- the decider repeats wake after that wait.
  IF EXISTS (SELECT FROM core.waits x WHERE x.tenant_id = r.tenant_id AND x.status = 'waiting'
      AND x.mandatory AND (x.run_id = r.run_id OR (r.case_id IS NOT NULL AND x.case_id = r.case_id
        AND (x.task_id IS NULL OR x.task_id = r.task_id)))) THEN
    RETURN core.human_decision_json(r);
  END IF;
  IF r.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = r.tenant_id
      AND case_id = r.case_id AND status = 'waiting') THEN
    UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND case_id = r.case_id AND lifecycle = 'waiting';
  END IF;
  -- The baseline claim takes task work only from a running task.
  UPDATE core.tasks SET lifecycle = 'running', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = r.tenant_id AND task_id = r.task_id AND lifecycle = 'waiting';
  INSERT INTO core.work_items (tenant_id, work_item_id, run_id, task_id, case_id, definition_id,
    queue_name, parent_work_item_id, root_work_item_id, generation, priority, max_attempts, payload)
  VALUES (r.tenant_id, r.successor_work_item_id, w.run_id, w.task_id, w.case_id, w.definition_id,
    w.queue_name, w.work_item_id, COALESCE(w.root_work_item_id, w.work_item_id), w.generation + 1,
    w.priority, w.max_attempts,
    w.payload || jsonb_build_object('humanDecisionId', r.request_id));
  UPDATE core.work_items SET lifecycle = 'settled', settlement_kind = 'continued', updated_at = clock_timestamp()
   WHERE tenant_id = r.tenant_id AND work_item_id = w.work_item_id;
  UPDATE core.runs SET lifecycle = 'queued', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = r.tenant_id AND run_id = r.run_id AND lifecycle = 'waiting';
  IF v.processing_id IS NOT NULL AND v.work_item_id = r.work_item_id THEN
    IF v.state <> 'paused' THEN PERFORM core.fail_closed('invalid_transition', 'managed decision continuation'); END IF;
    UPDATE core.processing_items SET work_item_id = r.successor_work_item_id, state = 'queued',
        reason_code = 'human_decision_approved', retry_at = NULL, version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND processing_id = v.processing_id;
  END IF;
  UPDATE core.human_decision_requests SET state = 'continued', continued_at = clock_timestamp()
   WHERE tenant_id = r.tenant_id AND request_id = r.request_id RETURNING * INTO r;
  PERFORM core.record_tenant_event(r.tenant_id, 'work.resumed', jsonb_build_object(
    'workItemId', r.successor_work_item_id, 'dispatchId', r.successor_work_item_id,
    'supersedesWorkItemId', w.work_item_id, 'checkpointId', w.payload->'resume'->>'checkpointId',
    'priorExecutionId', w.payload->'resume'->>'priorExecutionId', 'humanDecisionId', r.request_id,
    'runId', r.run_id));
  RETURN core.human_decision_json(r);
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict', 'human decision changing');
END $$;
ALTER FUNCTION core.wake_human_decision(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.wake_human_decision(uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_decide_human(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  r core.human_decision_requests;
  w core.work_items;
  x core.human_decision_receipts;
  replay jsonb;
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  replay := core.claim_idempotency(t, actor, 'human.decision.record', p_key, p_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  IF jsonb_typeof(p) <> 'object' OR p->>'decision' IS NULL OR p->>'decision' NOT IN ('approve', 'reject')
     OR p->>'operationId' IS NULL OR coalesce(p->>'payloadSha256', '') !~ '^[0-9a-f]{64}$'
     OR coalesce(p->>'agentVersionId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR coalesce(p->>'packagePinsSha256', '') !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('validation_failed', 'human decision');
  END IF;
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = t AND request_id = (p->>'requestId')::uuid;
  IF r.request_id IS NULL THEN PERFORM core.fail_closed('not_found', 'human decision'); END IF;
  SELECT * INTO w FROM core.work_items WHERE tenant_id = t AND work_item_id = r.work_item_id FOR UPDATE NOWAIT;
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = t AND request_id = r.request_id FOR UPDATE;
  IF actor IS DISTINCT FROM r.authorized_decider_id OR NOT core.human_decider_authorized(t, actor) THEN
    PERFORM core.fail_closed('permission_denied', 'human decider');
  END IF;
  IF p->>'operationId' IS DISTINCT FROM r.operation_id
     OR decode(p->>'payloadSha256', 'hex') IS DISTINCT FROM r.payload_sha256
     OR (p->>'agentVersionId')::uuid IS DISTINCT FROM r.agent_version_id
     OR decode(p->>'packagePinsSha256', 'hex') IS DISTINCT FROM r.package_pins_sha256 THEN
    PERFORM core.fail_closed('version_conflict', 'human decision pins or payload');
  END IF;
  SELECT * INTO x FROM core.human_decision_receipts WHERE tenant_id = t AND request_id = r.request_id;
  IF x.request_id IS NOT NULL THEN
    IF x.decision IS DISTINCT FROM p->>'decision' OR x.decision_key IS DISTINCT FROM p_key
       OR x.decision_sha256 IS DISTINCT FROM p_hash OR x.decider_id IS DISTINCT FROM actor THEN
      PERFORM core.fail_closed('idempotency_conflict', 'human decision receipt');
    END IF;
    result := core.human_decision_json(r) || jsonb_build_object('decision', x.decision);
    PERFORM core.finish_idempotency(t, actor, 'human.decision.record', p_key, 200, result,
      'human-decision', r.request_id);
    RETURN result;
  END IF;
  IF r.state <> 'pending' OR r.expires_at <= clock_timestamp() THEN
    PERFORM core.fail_closed('invalid_transition', 'human decision closed or expired');
  END IF;
  IF w.lifecycle NOT IN ('claimed', 'parked') THEN
    PERFORM core.fail_closed('invalid_transition', 'human decision work terminal');
  END IF;
  IF NOT EXISTS (SELECT FROM core.runs WHERE tenant_id = t AND run_id = r.run_id
      AND lifecycle IN ('queued', 'running', 'waiting')) THEN
    PERFORM core.fail_closed('invalid_transition', 'human decision run terminal');
  END IF;
  IF r.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.cases WHERE tenant_id = t AND case_id = r.case_id
      AND lifecycle IN ('open', 'in_progress', 'waiting')) THEN
    PERFORM core.fail_closed('invalid_transition', 'human decision case terminal');
  END IF;
  IF r.task_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.tasks WHERE tenant_id = t AND task_id = r.task_id
      AND lifecycle IN ('ready', 'running', 'waiting')) THEN
    PERFORM core.fail_closed('invalid_transition', 'human decision task terminal');
  END IF;
  INSERT INTO core.human_decision_receipts (tenant_id, request_id, decision, decision_key, decision_sha256,
    payload_sha256, decider_id, agent_version_id, package_pins_sha256)
  VALUES (t, r.request_id, p->>'decision', p_key, p_hash, r.payload_sha256, actor, r.agent_version_id,
    r.package_pins_sha256);
  UPDATE core.human_decision_requests SET state = CASE WHEN p->>'decision' = 'approve' THEN 'approved'
      ELSE 'rejected' END, decided_at = clock_timestamp()
   WHERE tenant_id = t AND request_id = r.request_id;
  PERFORM core.record_tenant_event(t, 'human.decision.recorded', jsonb_build_object('requestId', r.request_id,
    'decision', p->>'decision', 'runId', r.run_id));
  result := core.wake_human_decision(r.request_id) || jsonb_build_object('decision', p->>'decision');
  PERFORM core.finish_idempotency(t, actor, 'human.decision.record', p_key, 200, result,
    'human-decision', r.request_id);
  RETURN result;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict', 'human decision changing');
END $$;

CREATE FUNCTION core.cmd_wake_human_decision(p_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE r core.human_decision_requests; actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
     AND request_id = p_request_id;
  IF r.request_id IS NULL THEN PERFORM core.fail_closed('not_found', 'human decision'); END IF;
  -- Match decide/wake's work-then-request lock order; authorize on the locked state.
  PERFORM 1 FROM core.work_items WHERE tenant_id = r.tenant_id AND work_item_id = r.work_item_id
    FOR UPDATE NOWAIT;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'human decision work'); END IF;
  SELECT * INTO r FROM core.human_decision_requests WHERE tenant_id = r.tenant_id
     AND request_id = p_request_id FOR UPDATE;
  IF NOT ((actor = r.authorized_decider_id AND core.human_decider_authorized(r.tenant_id, actor))
      OR (r.state IN ('pending', 'expired') AND r.expires_at <= clock_timestamp()
        AND EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = r.tenant_id
          AND m.principal_id = actor AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL
          AND m.valid_from <= clock_timestamp()
          AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())))) THEN
    PERFORM core.fail_closed('permission_denied', 'human decider');
  END IF;
  RETURN core.wake_human_decision(p_request_id);
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict', 'human decision changing');
END $$;

-- An attempt that requested a decision cannot complete until its continuation exists.
CREATE FUNCTION core.guard_human_decision_attempt_success() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.lifecycle = 'completed' AND OLD.lifecycle IS DISTINCT FROM 'completed'
     AND EXISTS (SELECT FROM core.human_decision_requests r WHERE r.tenant_id = OLD.tenant_id
       AND r.work_item_id = OLD.work_item_id AND r.state <> 'continued') THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'human decision pending continuation');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_human_decision_attempt_success() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_human_decision_attempt_success() FROM PUBLIC;
CREATE TRIGGER work_attempt_human_decision_success_guard BEFORE UPDATE OF lifecycle ON core.work_attempts
  FOR EACH ROW EXECUTE FUNCTION core.guard_human_decision_attempt_success();

-- Parking an attempt that requested a decision pauses its processing item and wakes an
-- earlier approval in the same transaction (000189, 000194). A continuation created here
-- is returned as the park successor, so the broker job commits with it.
CREATE OR REPLACE FUNCTION core.queue_park_attempt(p_attempt uuid, p_generation integer, p_token text,
  p_checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE r core.human_decision_requests; result jsonb; decision jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt, p_token);
  -- Read without a lock: the park locks the work item first, as decide and wake do.
  SELECT x.* INTO r FROM core.work_attempts a JOIN core.human_decision_requests x
      ON x.tenant_id = a.tenant_id AND x.work_item_id = a.work_item_id
   WHERE a.tenant_id = core.current_tenant_id() AND a.attempt_id = p_attempt;
  IF r.request_id IS NOT NULL AND r.continuation_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt', 'human decision reassertion required');
  END IF;
  result := core.cmd_park_attempt(p_attempt, p_generation, p_checkpoint);
  IF r.request_id IS NULL THEN RETURN result; END IF;
  IF r.processing_id IS NOT NULL THEN
    UPDATE core.processing_items SET state = 'paused', attempts = attempts - 1,
        reason_code = 'human_decision_pending', retry_at = NULL, version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND processing_id = r.processing_id AND work_item_id = r.work_item_id
       AND state = 'processing' AND attempts > 0;
    IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'managed decision park'); END IF;
  END IF;
  decision := core.wake_human_decision(r.request_id);
  result := result || jsonb_build_object('humanDecision', decision);
  IF decision->>'state' = 'continued' AND NOT result ? 'successorDispatchId' THEN
    result := result || jsonb_build_object('successorDispatchId', decision->>'successorWorkItemId');
  END IF;
  RETURN result;
END $$;

-- The generic wait, attention and resume commands cannot satisfy a decision-bound wait,
-- resolve its attention or resume its parked predecessor without a receipt; run
-- cancellation closes the decision's wait and attention in the same transaction (000189).
ALTER FUNCTION core.cmd_finish_wait(uuid, text, text, bytea) RENAME TO cmd_finish_wait_before_human_decision;
ALTER FUNCTION core.cmd_resolve_attention(uuid, text, bytea)
  RENAME TO cmd_resolve_attention_before_human_decision;
ALTER FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea) RENAME TO cmd_resume_task_before_human_decision;
ALTER FUNCTION core.queue_finalize_run_cancel(uuid) RENAME TO queue_finalize_run_cancel_before_human_decision;
REVOKE ALL ON FUNCTION core.cmd_finish_wait_before_human_decision(uuid, text, text, bytea),
  core.cmd_resolve_attention_before_human_decision(uuid, text, bytea),
  core.cmd_resume_task_before_human_decision(uuid, uuid, uuid, text, bytea),
  core.queue_finalize_run_cancel_before_human_decision(uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

CREATE FUNCTION core.cmd_finish_wait(p_wait uuid, p_lifecycle text, k text, h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
      AND wait_id = p_wait) THEN
    PERFORM core.fail_closed('permission_denied', 'decision-bound wait');
  END IF;
  RETURN core.cmd_finish_wait_before_human_decision(p_wait, p_lifecycle, k, h);
END $$;

CREATE FUNCTION core.cmd_resolve_attention(p_id uuid, k text, h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
      AND attention_id = p_id) THEN
    PERFORM core.fail_closed('permission_denied', 'decision-bound attention');
  END IF;
  RETURN core.cmd_resolve_attention_before_human_decision(p_id, k, h);
END $$;

CREATE FUNCTION core.cmd_resume_task(p_work uuid, p_dispatch uuid, p_task uuid, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM core.human_decision_requests WHERE tenant_id = core.current_tenant_id()
      AND task_id = p_task AND state <> 'continued') THEN
    PERFORM core.fail_closed('permission_denied', 'decision-bound continuation');
  END IF;
  RETURN core.cmd_resume_task_before_human_decision(p_work, p_dispatch, p_task, k, h);
END $$;

CREATE FUNCTION core.queue_finalize_run_cancel(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE r record;
BEGIN
  PERFORM core.queue_finalize_run_cancel_before_human_decision(p_run);
  FOR r IN SELECT tenant_id, request_id FROM core.human_decision_requests
      WHERE tenant_id = core.current_tenant_id() AND run_id = p_run AND state <> 'continued'
      ORDER BY request_id LOOP
    PERFORM core.close_human_decision(r.tenant_id, r.request_id, 'cancelled');
  END LOOP;
END $$;

-- Ownership and grants -----------------------------------------------------------------

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
      'cmd_accept_case_intake(uuid, uuid, text, text, uuid, text, bigint, text, text, text, jsonb, text, text, bytea)',
      'cmd_reject_case_intake(uuid, bigint, text, text, bytea)',
      'cmd_quarantine_case_intake(uuid, bigint, text, text, bytea)',
      'cmd_admit_case_intake_triage(uuid, uuid, uuid, uuid, uuid, uuid, text, bytea, jsonb)',
      'cmd_record_case_resolution_candidate(uuid, uuid, bigint, uuid, text, text, double precision, jsonb, text, bytea)',
      'cmd_resolve_case_intake(uuid, uuid, bigint, uuid, text, uuid, text, text, integer, text, bytea)'] LOOP
    EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_api, agentdb_coordinator', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['lookup_intake_receipt(jsonb)', 'lookup_processing_item(jsonb)',
      'get_processing_batch(jsonb)', 'get_discovery_checkpoint(jsonb)',
      'cmd_put_discovery_checkpoint(jsonb, text, bytea)', 'cmd_requeue_processing_item(jsonb, text, bytea)',
      'cmd_import_processing_item(jsonb, text, bytea)', 'cmd_request_human_decision(jsonb, text, bytea)',
      'cmd_decide_human(jsonb, text, bytea)', 'cmd_wake_human_decision(uuid)',
      'cmd_finish_wait(uuid, text, text, bytea)', 'cmd_resolve_attention(uuid, text, bytea)',
      'cmd_resume_task(uuid, uuid, uuid, text, bytea)'] LOOP
    EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_api', f);
  END LOOP;
  -- Admission and settlement also run on the queue role's transaction; the messaging
  -- projection reads processing items there.
  FOREACH f IN ARRAY ARRAY['get_processing_item(jsonb)', 'cmd_admit_processing_intake(jsonb, text, bytea)',
      'cmd_admit_governed_processing_intake(jsonb, text, bytea)',
      'cmd_settle_processing_attempt(jsonb, text, bytea)'] LOOP
    EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_api, agentdb_queue_api', f);
  END LOOP;
  ALTER FUNCTION core.queue_finalize_run_cancel(uuid) OWNER TO agentdb_owner;
  REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION core.queue_finalize_run_cancel(uuid) TO agentdb_queue_api;
END $$;
