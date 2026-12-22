SET LOCAL check_function_bodies = off;

-- Baseline 5: intake on the single queue. A processing item is the root `kind = 'intake'`
-- row of core.queue (000400); admission is idempotent on (tenant_id, source_id,
-- external_key). Case intakes keep a minimal accept and lookup. Hold and release set
-- state = 'held' and hold_reason; a handoff is an installation_id update on an unclaimed
-- row. Managed intake rows change only through the managed commands below (the #480 rule,
-- enforced by a trigger for every caller that is not a command running as the owner).
--
-- Processing fields that the frozen core.queue contract has no column for live in
-- core.queue.payload: namespace, contentSha256, configurationSha256, sourceArtifactId,
-- input, intakeId, admittedBy, retryDelaySeconds, reasonCode, resultArtifactId, hold and
-- import. The item version is its generation.

-- Mailbox sources ----------------------------------------------------------------------

CREATE TABLE core.mailbox_queue_sources (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  source_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  source_key text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_by_principal_id uuid REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, source_id),
  UNIQUE (tenant_id, source_key),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  CONSTRAINT mailbox_queue_sources_key_check
    CHECK (char_length(btrim(source_key)) BETWEEN 1 AND 256),
  CONSTRAINT mailbox_queue_sources_status_check CHECK (status IN ('active', 'paused', 'disabled'))
);
ALTER TABLE core.mailbox_queue_sources OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.mailbox_queue_sources FROM PUBLIC;
GRANT SELECT ON TABLE core.mailbox_queue_sources TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.mailbox_queue_sources');
CREATE POLICY mailbox_queue_sources_isolation ON core.mailbox_queue_sources
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Intake rows on core.queue --------------------------------------------------------------

CREATE INDEX queue_intake_receipt_idx ON core.queue (tenant_id, ((payload->>'intakeId')))
  WHERE kind = 'intake' AND payload ? 'intakeId';

-- #480: an intake row is written only by a managed command (SECURITY DEFINER, owner) or
-- a superuser; direct DML by the runtime roles fails closed.
CREATE FUNCTION core.guard_managed_intake_rows() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (TG_OP <> 'INSERT' AND OLD.kind = 'intake') OR (TG_OP <> 'DELETE' AND NEW.kind = 'intake') THEN
    IF current_user <> 'agentdb_owner'
       AND NOT coalesce((SELECT r.rolsuper FROM pg_catalog.pg_roles r WHERE r.rolname = current_user), false) THEN
      PERFORM core.fail_closed('permission_denied', 'managed queue row');
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
ALTER FUNCTION core.guard_managed_intake_rows() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_managed_intake_rows() FROM PUBLIC;
CREATE TRIGGER queue_managed_intake_guard BEFORE INSERT OR UPDATE OR DELETE ON core.queue
  FOR EACH ROW EXECUTE FUNCTION core.guard_managed_intake_rows();

-- The claim of an intake row creates its run (run_id is set when an intake is claimed).
CREATE FUNCTION core.start_processing_attempt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE inst core.agent_installations;
BEGIN
  IF NEW.run_id IS NULL THEN
    SELECT * INTO inst FROM core.agent_installations
     WHERE tenant_id = NEW.tenant_id AND installation_id = NEW.installation_id;
    IF inst.installation_id IS NULL THEN PERFORM core.fail_closed('not_found', 'installation'); END IF;
    NEW.run_id := gen_random_uuid();
    INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id,
                           version_id, config_fingerprint, lifecycle, input)
    VALUES (NEW.tenant_id, NEW.run_id, NEW.case_id, NEW.task_id, inst.installation_id,
            NEW.definition_id, inst.version_id, inst.config_fingerprint, 'queued',
            COALESCE(NEW.payload->'input', '{}'::jsonb));
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.start_processing_attempt() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.start_processing_attempt() FROM PUBLIC;
CREATE TRIGGER queue_intake_claim_run BEFORE UPDATE OF state ON core.queue
  FOR EACH ROW WHEN (NEW.kind = 'intake' AND OLD.state = 'ready' AND NEW.state = 'claimed')
  EXECUTE FUNCTION core.start_processing_attempt();

-- Shared helpers -----------------------------------------------------------------------

CREATE FUNCTION core.processing_tenant_admin(t uuid, actor uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t AND m.principal_id = actor
     AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
     AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp()));
$$;
ALTER FUNCTION core.processing_tenant_admin(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_tenant_admin(uuid, uuid) FROM PUBLIC;

-- An intake row is visible to its admitting principal and to tenant administrators.
CREATE FUNCTION core.processing_permitted(q core.queue) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT q.item_id IS NOT NULL AND q.kind = 'intake' AND q.tenant_id = core.current_tenant_id()
     AND (q.payload->>'admittedBy' = core.current_principal_id()::text
          OR core.processing_tenant_admin(q.tenant_id, core.current_principal_id()));
$$;
ALTER FUNCTION core.processing_permitted(core.queue) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_permitted(core.queue) FROM PUBLIC;

CREATE FUNCTION core.processing_item_json(q core.queue) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('processingId', q.item_id, 'itemId', q.item_id,
    'kind', q.kind, 'sourceId', q.source_id, 'externalKey', q.external_key,
    'namespace', q.payload->>'namespace', 'contentSha256', q.payload->>'contentSha256',
    'configurationSha256', q.payload->>'configurationSha256',
    'sourceArtifactId', q.payload->>'sourceArtifactId', 'intakeId', q.payload->>'intakeId',
    'definitionId', q.definition_id, 'installationId', q.installation_id, 'caseId', q.case_id,
    'runId', q.run_id, 'state', q.state, 'holdReason', q.hold_reason,
    'heldByPrincipalId', q.payload->'hold'->>'by', 'heldAt', q.payload->'hold'->>'at',
    'deadReason', q.dead_reason, 'deadAt', q.dead_at, 'priority', q.priority,
    'availableAt', q.available_at, 'attempts', q.attempt_count, 'maxAttempts', q.max_attempts,
    'retryDelaySeconds', (q.payload->>'retryDelaySeconds')::integer,
    'reasonCode', q.payload->>'reasonCode', 'resultArtifactId', q.payload->>'resultArtifactId',
    'generation', q.generation, 'version', q.generation));
$$;
ALTER FUNCTION core.processing_item_json(core.queue) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_item_json(core.queue) FROM PUBLIC;

-- The intake source of an admission without a mailbox source: one stable id per namespace.
CREATE FUNCTION core.processing_namespace_source(p_namespace text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT md5('agentdb.intake-namespace:' || p_namespace)::uuid;
$$;
ALTER FUNCTION core.processing_namespace_source(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_namespace_source(text) FROM PUBLIC;

-- The one active installation and deployment serving a definition (or an installation).
CREATE FUNCTION core.processing_route(t uuid, p_definition uuid, p_installation uuid)
RETURNS core.agent_installations LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE routes integer; inst core.agent_installations;
BEGIN
  SELECT count(*) INTO routes FROM core.agent_installations ai
    JOIN core.agent_deployments d USING (tenant_id, installation_id, definition_id)
   WHERE ai.tenant_id = t AND ai.lifecycle = 'active' AND d.lifecycle = 'active'
     AND (p_definition IS NULL OR ai.definition_id = p_definition)
     AND (p_installation IS NULL OR ai.installation_id = p_installation);
  IF routes = 0 THEN PERFORM core.fail_closed('route_not_found', 'no authorized route'); END IF;
  IF routes > 1 THEN PERFORM core.fail_closed('ambiguous_route', 'multiple authorized routes'); END IF;
  SELECT ai.* INTO inst FROM core.agent_installations ai
    JOIN core.agent_deployments d USING (tenant_id, installation_id, definition_id)
   WHERE ai.tenant_id = t AND ai.lifecycle = 'active' AND d.lifecycle = 'active'
     AND (p_definition IS NULL OR ai.definition_id = p_definition)
     AND (p_installation IS NULL OR ai.installation_id = p_installation);
  RETURN inst;
END $$;
ALTER FUNCTION core.processing_route(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_route(uuid, uuid, uuid) FROM PUBLIC;

-- Locks a permitted intake row of the current tenant; anything else is not found.
CREATE FUNCTION core.lock_processing_item(p_item uuid) RETURNS core.queue
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE q core.queue;
BEGIN
  SELECT * INTO q FROM core.queue WHERE tenant_id = core.current_tenant_id() AND item_id = p_item
     AND kind = 'intake' FOR UPDATE;
  IF NOT coalesce(core.processing_permitted(q), false) THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;
  RETURN q;
END $$;
ALTER FUNCTION core.lock_processing_item(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_processing_item(uuid) FROM PUBLIC;

-- Case intakes -------------------------------------------------------------------------

-- A receipt keeps the artifact commitment in payload_sha256 and its descriptors in payload.
CREATE FUNCTION core.case_intake_json(i core.case_intakes) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'intakeId', i.intake_id, 'source', i.source_kind, 'externalEventId', i.source_key,
    'artifactId', i.payload->>'artifactId',
    'artifact', jsonb_build_object('sha256', encode(i.payload_sha256, 'hex'),
      'byteLength', (i.payload->>'byteLength')::bigint, 'mediaType', i.payload->>'mediaType',
      'classification', i.payload->>'classification'),
    'sourceType', i.payload->>'sourceType', 'sourceMetadata', i.payload->'sourceMetadata',
    'fingerprint', i.payload->>'fingerprint', 'status', i.status,
    'receivedAt', i.received_at, 'acceptedAt', i.accepted_at));
$$;
ALTER FUNCTION core.case_intake_json(core.case_intakes) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.case_intake_json(core.case_intakes) FROM PUBLIC;

CREATE FUNCTION core.cmd_accept_case_intake(p_intake_id uuid, p_source text,
  p_external_event_id text, p_artifact_id uuid, p_artifact_sha256 text, p_artifact_byte_length bigint,
  p_artifact_media_type text, p_artifact_classification text, p_source_type text,
  p_source_metadata jsonb, p_fingerprint text, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  digest bytea;
  a core.artifacts;
  i core.case_intakes;
  body jsonb;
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
  IF p_fingerprint IS NOT NULL THEN PERFORM core.require_sha256(p_fingerprint); END IF;
  SELECT * INTO a FROM core.artifacts WHERE tenant_id = t AND artifact_id = p_artifact_id
     AND status = 'finalized' AND content_sha256 = digest;
  IF a.artifact_id IS NULL OR a.byte_size <> p_artifact_byte_length OR a.media_type <> btrim(p_artifact_media_type)
     OR a.classification <> p_artifact_classification THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  body := jsonb_strip_nulls(jsonb_build_object('artifactId', a.artifact_id,
    'byteLength', a.byte_size, 'mediaType', a.media_type, 'classification', a.classification,
    'sourceType', p_source_type, 'sourceMetadata', p_source_metadata,
    'fingerprint', lower(p_fingerprint)));
  INSERT INTO core.case_intakes (tenant_id, intake_id, source_kind, source_key, payload,
    payload_sha256, status, accepted_at)
  VALUES (t, COALESCE(p_intake_id, gen_random_uuid()), btrim(p_source), btrim(p_external_event_id),
    body, digest, 'accepted', clock_timestamp())
  ON CONFLICT (tenant_id, source_kind, source_key) DO NOTHING;
  SELECT * INTO i FROM core.case_intakes WHERE tenant_id = t AND source_kind = btrim(p_source)
     AND source_key = btrim(p_external_event_id) FOR UPDATE;
  IF i.intake_id IS NULL OR i.payload IS DISTINCT FROM body OR i.payload_sha256 IS DISTINCT FROM digest THEN
    PERFORM core.fail_closed('idempotency_conflict', 'intake receipt conflict');
  END IF;
  PERFORM core.record_tenant_event(t, 'intake.accepted', jsonb_build_object('intakeId', i.intake_id,
    'source', i.source_kind, 'externalEventId', i.source_key, 'artifactId', a.artifact_id));
  result := core.case_intake_json(i);
  PERFORM core.finish_idempotency(t, actor, 'intakes.accept', p_idempotency_key, 201, result,
    'case_intake', i.intake_id);
  RETURN result;
END $$;

CREATE FUNCTION core.lookup_intake_receipt(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE i core.case_intakes; q core.queue;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO i FROM core.case_intakes WHERE tenant_id = core.current_tenant_id()
     AND source_kind = p->>'source' AND source_key = p->>'externalEventId';
  IF i.intake_id IS NULL THEN PERFORM core.fail_closed('not_found', 'intake receipt'); END IF;
  SELECT * INTO q FROM core.queue WHERE tenant_id = i.tenant_id AND kind = 'intake'
     AND payload ? 'intakeId' AND payload->>'intakeId' = i.intake_id::text;
  IF q.item_id IS NOT NULL AND NOT core.processing_permitted(q) THEN
    PERFORM core.fail_closed('not_found', 'intake receipt');
  END IF;
  RETURN core.case_intake_json(i) || jsonb_strip_nulls(jsonb_build_object('processingId', q.item_id));
END $$;

-- Mailbox sources ----------------------------------------------------------------------

-- A tenant administrator maps a mailbox source to the definition whose agent takes its mail.
CREATE FUNCTION core.cmd_register_mailbox_source(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  s core.mailbox_queue_sources; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT core.processing_tenant_admin(t, actor) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant administrator required');
  END IF;
  result := core.claim_idempotency(t, actor, 'mailbox_sources.register', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF coalesce(char_length(btrim(p->>'source')), 0) NOT BETWEEN 1 AND 256
     OR coalesce(p->>'definitionId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR coalesce(p->>'status', 'active') NOT IN ('active', 'paused', 'disabled') THEN
    PERFORM core.fail_closed('validation_failed', 'mailbox source');
  END IF;
  IF NOT EXISTS (SELECT FROM core.agent_definitions WHERE tenant_id = t
      AND definition_id = (p->>'definitionId')::uuid) THEN
    PERFORM core.fail_closed('not_found', 'definition');
  END IF;
  INSERT INTO core.mailbox_queue_sources (tenant_id, definition_id, source_key, status, created_by_principal_id)
  VALUES (t, (p->>'definitionId')::uuid, btrim(p->>'source'), COALESCE(p->>'status', 'active'), actor)
  ON CONFLICT (tenant_id, source_key) DO UPDATE
    SET definition_id = EXCLUDED.definition_id, status = EXCLUDED.status, updated_at = clock_timestamp()
  RETURNING * INTO s;
  result := jsonb_build_object('sourceId', s.source_id, 'source', s.source_key,
    'definitionId', s.definition_id, 'status', s.status);
  PERFORM core.record_tenant_event(t, 'mailbox_source.registered', result);
  PERFORM core.finish_idempotency(t, actor, 'mailbox_sources.register', p_key, 200, result,
    'mailbox_source', s.source_id);
  RETURN result;
END $$;

-- Processing reads ---------------------------------------------------------------------

CREATE FUNCTION core.get_processing_item(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE q core.queue;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  IF coalesce(p->>'processingId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;
  SELECT * INTO q FROM core.queue WHERE tenant_id = core.current_tenant_id()
     AND item_id = (p->>'processingId')::uuid AND kind = 'intake';
  IF NOT coalesce(core.processing_permitted(q), false) THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;
  RETURN core.processing_item_json(q);
END $$;

-- Lookup by intake identity: (sourceId | namespace, contentSha256 | externalKey).
CREATE FUNCTION core.lookup_processing_item(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE q core.queue; v_source uuid; v_key text;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  IF p->>'sourceId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_source := (p->>'sourceId')::uuid;
  ELSIF coalesce(char_length(p->>'namespace'), 0) BETWEEN 1 AND 128 THEN
    v_source := core.processing_namespace_source(p->>'namespace');
  ELSE
    PERFORM core.fail_closed('validation_failed', 'processing lookup');
  END IF;
  v_key := COALESCE(p->>'externalKey', encode(core.require_sha256(p->>'contentSha256'), 'hex'));
  SELECT * INTO q FROM core.queue WHERE tenant_id = core.current_tenant_id()
     AND source_id = v_source AND external_key = v_key AND kind = 'intake';
  IF NOT coalesce(core.processing_permitted(q), false) THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;
  RETURN core.processing_item_json(q);
END $$;

-- One authorized, set-based read; unavailable ids do not distinguish absence from denial.
CREATE FUNCTION core.get_processing_batch(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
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
    SELECT value::uuid AS item_id, ordinality
      FROM jsonb_array_elements_text(p->'processingIds') WITH ORDINALITY)
  SELECT jsonb_agg(jsonb_build_object('processingId', r.item_id,
      'status', CASE WHEN q.item_id IS NULL THEN 'unavailable' ELSE 'available' END,
      'processing', CASE WHEN q.item_id IS NULL THEN NULL ELSE core.processing_item_json(q) END,
      'run', CASE WHEN run.run_id IS NULL THEN NULL ELSE jsonb_build_object('runId', run.run_id,
        'installationId', run.installation_id, 'versionId', run.version_id) END) ORDER BY r.ordinality)
    INTO result
    FROM requested r
    LEFT JOIN core.queue q ON q.tenant_id = t AND q.item_id = r.item_id AND q.kind = 'intake'
     AND core.processing_permitted(q)
    LEFT JOIN core.runs run ON run.tenant_id = q.tenant_id AND run.run_id = q.run_id;
  RETURN jsonb_build_object('contractVersion', 1, 'items', result, 'generatedAt', clock_timestamp());
END $$;

-- Processing commands ------------------------------------------------------------------

CREATE FUNCTION core.cmd_admit_processing_intake(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  intake jsonb := p->'intake';
  accepted jsonb;
  q core.queue;
  src core.mailbox_queue_sources;
  inst core.agent_installations;
  a core.artifacts;
  v_source uuid;
  v_key text;
  v_digest bytea := core.require_sha256(p->>'contentSha256');
  v_config bytea := core.require_sha256(p->>'configurationSha256');
  v_max integer;
  v_delay integer;
  v_priority integer;
  v_item uuid := gen_random_uuid();
  result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':processing.admit:' || coalesce(p_key, ''), 113));
  replay := core.claim_idempotency(t, actor, 'processing.admit', p_key, p_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  IF coalesce(char_length(p->>'namespace'), 0) NOT BETWEEN 1 AND 128
     OR (intake IS NOT NULL AND jsonb_typeof(intake) <> 'object')
     OR coalesce(p->>'sourceArtifactId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR (p->>'sourceId' IS NOT NULL
         AND p->>'sourceId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (p->>'definitionId' IS NOT NULL
         AND p->>'definitionId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (p->>'installationId' IS NOT NULL
         AND p->>'installationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR coalesce(p->>'maxAttempts', '3') !~ '^[0-9]{1,2}$'
     OR coalesce(p->>'retryDelaySeconds', '60') !~ '^[0-9]{1,5}$'
     OR coalesce(p->>'priority', '100') !~ '^-?[0-9]{1,4}$' THEN
    PERFORM core.fail_closed('validation_failed', 'processing policy');
  END IF;
  v_max := COALESCE((p->>'maxAttempts')::integer, 3);
  v_delay := COALESCE((p->>'retryDelaySeconds')::integer, 60);
  v_priority := COALESCE((p->>'priority')::integer, 100);
  IF v_max NOT BETWEEN 1 AND 10 OR v_delay NOT BETWEEN 1 AND 86400 THEN
    PERFORM core.fail_closed('validation_failed', 'processing policy');
  END IF;
  SELECT * INTO a FROM core.artifacts WHERE tenant_id = t AND artifact_id = (p->>'sourceArtifactId')::uuid
     AND status = 'finalized' AND content_sha256 = v_digest;
  IF a.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'artifact'); END IF;

  -- Intake identity: a registered mailbox source, or the namespace's own source.
  IF p->>'sourceId' IS NOT NULL THEN
    SELECT * INTO src FROM core.mailbox_queue_sources WHERE tenant_id = t
       AND source_id = (p->>'sourceId')::uuid;
    IF src.source_id IS NULL THEN PERFORM core.fail_closed('not_found', 'mailbox source'); END IF;
    IF src.status <> 'active' THEN PERFORM core.fail_closed('invalid_transition', 'mailbox source ' || src.status); END IF;
    v_source := src.source_id;
  ELSE
    v_source := core.processing_namespace_source(p->>'namespace');
  END IF;
  v_key := encode(v_digest, 'hex');

  -- The transaction lock covers the absent-row race; the unique index is the invariant.
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':' || v_source::text || ':' || v_key, 113));
  SELECT * INTO q FROM core.queue WHERE tenant_id = t AND source_id = v_source
     AND external_key = v_key FOR UPDATE;
  IF q.item_id IS NOT NULL THEN
    IF NOT coalesce(core.processing_permitted(q), false) THEN
      PERFORM core.fail_closed('not_found', 'processing item');
    END IF;
    IF q.payload->>'configurationSha256' IS DISTINCT FROM encode(v_config, 'hex')
       OR q.max_attempts <> v_max OR (q.payload->>'retryDelaySeconds')::integer <> v_delay
       OR q.payload->>'namespace' IS DISTINCT FROM p->>'namespace'
       OR (p->>'installationId' IS NOT NULL AND q.installation_id IS DISTINCT FROM (p->>'installationId')::uuid) THEN
      PERFORM core.fail_closed('idempotency_conflict', 'processing policy is immutable');
    END IF;
  ELSE
    IF src.source_id IS NOT NULL AND p->>'definitionId' IS NOT NULL
       AND src.definition_id IS DISTINCT FROM (p->>'definitionId')::uuid THEN
      PERFORM core.fail_closed('validation_failed', 'mailbox source definition');
    END IF;
    inst := core.processing_route(t, COALESCE(src.definition_id, (p->>'definitionId')::uuid),
      (p->>'installationId')::uuid);
    IF intake IS NOT NULL THEN
      accepted := core.cmd_accept_case_intake(NULL, intake->>'source', intake->>'externalEventId',
        (intake->>'artifactId')::uuid, intake->'artifact'->>'sha256',
        (intake->'artifact'->>'byteLength')::bigint, intake->'artifact'->>'mediaType',
        intake->'artifact'->>'classification', intake->>'sourceType',
        COALESCE(intake->'sourceMetadata', '{}'::jsonb), intake->>'fingerprint',
        'processing-intake:' || encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex'), p_hash);
      IF EXISTS (SELECT FROM core.queue WHERE tenant_id = t AND kind = 'intake' AND payload ? 'intakeId'
          AND payload->>'intakeId' = accepted->>'intakeId') THEN
        PERFORM core.fail_closed('idempotency_conflict', 'receipt processing identity');
      END IF;
    END IF;
    INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, source_id,
      external_key, root_item_id, generation, state, priority, available_at, max_attempts,
      attempt_count, payload)
    VALUES (t, v_item, inst.definition_id, inst.installation_id, 'intake', v_source, v_key, v_item, 1,
      'ready', v_priority, clock_timestamp(), v_max, 0, jsonb_strip_nulls(jsonb_build_object(
        'namespace', p->>'namespace', 'contentSha256', v_key,
        'configurationSha256', encode(v_config, 'hex'), 'sourceArtifactId', a.artifact_id,
        'input', jsonb_build_object('artifactId', a.artifact_id, 'sha256', v_key,
          'byteLength', a.byte_size, 'mediaType', a.media_type, 'classification', a.classification),
        'intakeId', accepted->>'intakeId', 'admittedBy', actor, 'retryDelaySeconds', v_delay)))
    RETURNING * INTO q;
    PERFORM core.record_tenant_event(t, 'processing.admitted', core.processing_item_json(q));
  END IF;
  result := core.processing_item_json(q);
  PERFORM core.finish_idempotency(t, actor, 'processing.admit', p_key, 202, result, 'processing', q.item_id);
  RETURN result;
END $$;

-- Applies a worker outcome to its claimed intake row: completed -> done; retry -> ready with
-- backoff, or dead at max_attempts; review_required -> held; paused -> parked.
CREATE FUNCTION core.processing_apply_outcome(a core.work_attempts, p_outcome text, p_reason text,
  p_artifact uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE q core.queue; art core.artifacts; next_state text; exhausted boolean;
BEGIN
  SELECT * INTO q FROM core.queue WHERE tenant_id = a.tenant_id AND item_id = a.item_id FOR UPDATE;
  IF q.item_id IS NULL OR q.kind <> 'intake' THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
  IF q.state <> 'claimed' OR q.generation <> a.generation THEN
    PERFORM core.fail_closed('stale_attempt', 'processing attempt');
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('completed', 'retry', 'review_required', 'paused')
     OR coalesce(char_length(p_reason), 0) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'processing outcome');
  END IF;
  SELECT * INTO art FROM core.artifacts WHERE tenant_id = a.tenant_id AND artifact_id = p_artifact
     AND status = 'finalized';
  IF art.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'result artifact'); END IF;
  exhausted := p_outcome = 'retry' AND q.attempt_count >= q.max_attempts;
  next_state := CASE p_outcome WHEN 'completed' THEN 'done' WHEN 'paused' THEN 'parked'
    WHEN 'review_required' THEN 'held' ELSE CASE WHEN exhausted THEN 'dead' ELSE 'ready' END END;
  UPDATE core.work_attempts SET lifecycle = CASE WHEN p_outcome = 'completed' THEN 'completed'
        WHEN p_outcome = 'paused' THEN 'parked' ELSE 'failed' END,
      error_code = CASE WHEN p_outcome = 'completed' THEN NULL ELSE p_reason END,
      finished_at = clock_timestamp()
   WHERE tenant_id = a.tenant_id AND attempt_id = a.attempt_id;
  UPDATE core.queue SET state = next_state,
      generation = generation + CASE WHEN next_state = 'ready' THEN 1 ELSE 0 END,
      available_at = CASE WHEN next_state = 'ready'
        THEN clock_timestamp() + make_interval(secs => (payload->>'retryDelaySeconds')::integer)
        ELSE available_at END,
      attempt_count = attempt_count - CASE WHEN next_state = 'parked' AND attempt_count > 0 THEN 1 ELSE 0 END,
      hold_reason = CASE WHEN next_state = 'held' THEN p_reason END,
      dead_reason = CASE WHEN next_state = 'dead' THEN 'attempts_exhausted' END,
      dead_at = CASE WHEN next_state = 'dead' THEN clock_timestamp() END,
      payload = (payload - 'hold') || jsonb_build_object('reasonCode', p_reason,
        'resultArtifactId', art.artifact_id)
        || CASE WHEN next_state = 'held' THEN jsonb_build_object('hold',
             jsonb_build_object('at', clock_timestamp())) ELSE '{}'::jsonb END,
      updated_at = clock_timestamp()
   WHERE tenant_id = q.tenant_id AND item_id = q.item_id RETURNING * INTO q;
  UPDATE core.runs SET lifecycle = CASE next_state WHEN 'done' THEN 'succeeded' WHEN 'ready' THEN 'queued'
        WHEN 'parked' THEN 'waiting' ELSE 'failed' END,
      finished_at = CASE WHEN next_state IN ('done', 'dead', 'held') THEN clock_timestamp() END,
      output = CASE WHEN next_state = 'done' THEN jsonb_build_object('artifactId', art.artifact_id,
        'sha256', encode(art.content_sha256, 'hex')) ELSE output END,
      version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = a.tenant_id AND run_id = a.run_id;
  PERFORM core.record_tenant_event(q.tenant_id, 'processing.outcome', core.processing_item_json(q)
    || jsonb_build_object('attemptId', a.attempt_id, 'outcome', p_outcome));
  IF next_state = 'dead' THEN
    PERFORM core.record_tenant_event(q.tenant_id, 'queue.dead_lettered', jsonb_build_object(
      'itemId', q.item_id, 'definitionId', q.definition_id, 'deadReason', q.dead_reason));
  END IF;
  RETURN core.processing_item_json(q);
END $$;
ALTER FUNCTION core.processing_apply_outcome(core.work_attempts, text, text, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_apply_outcome(core.work_attempts, text, text, uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_settle_processing_attempt(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE a core.work_attempts; result jsonb; actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('worker');
  IF coalesce(p->>'generation', '') !~ '^[0-9]{1,9}$'
     OR coalesce(p->>'attemptId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR coalesce(p->>'resultArtifactId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    PERFORM core.fail_closed('validation_failed', 'processing evidence required');
  END IF;
  a := core.live_worker_attempt((p->>'attemptId')::uuid, (p->>'generation')::integer);
  result := core.claim_idempotency(a.tenant_id, actor, 'processing.outcome', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  result := core.processing_apply_outcome(a, p->>'outcome', p->>'reasonCode', (p->>'resultArtifactId')::uuid);
  PERFORM core.finish_idempotency(a.tenant_id, actor, 'processing.outcome', p_key, 200, result,
    'attempt', a.attempt_id);
  RETURN result;
END $$;

-- An admitter or tenant administrator requeues a held (review) or parked item afresh.
CREATE FUNCTION core.cmd_requeue_processing_item(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  q core.queue; previous core.queue; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  result := core.claim_idempotency(t, actor, 'processing.requeue', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF coalesce(p->>'processingId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;
  q := core.lock_processing_item((p->>'processingId')::uuid);
  previous := q;
  IF jsonb_typeof(p->'expectedVersion') IS DISTINCT FROM 'number'
     OR q.generation::text IS DISTINCT FROM p->>'expectedVersion' THEN
    PERFORM core.fail_closed('version_conflict', 'processing version');
  END IF;
  IF q.state NOT IN ('held', 'parked') THEN
    PERFORM core.fail_closed('invalid_transition', 'processing requeue');
  END IF;
  IF coalesce(char_length(p->>'reasonCode'), 0) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'reason code');
  END IF;
  UPDATE core.queue SET state = 'ready', generation = generation + 1, available_at = clock_timestamp(),
      attempt_count = CASE WHEN state = 'parked' THEN attempt_count ELSE 0 END,
      hold_reason = NULL, dead_reason = NULL, dead_at = NULL,
      payload = (payload - 'hold') || jsonb_build_object('reasonCode', p->>'reasonCode'),
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND item_id = q.item_id RETURNING * INTO q;
  UPDATE core.runs SET lifecycle = 'queued', finished_at = NULL, version = version + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND run_id = q.run_id;
  PERFORM core.record_tenant_event(t, 'processing.requeued', jsonb_build_object('actorPrincipalId', actor,
    'previous', core.processing_item_json(previous), 'current', core.processing_item_json(q)));
  result := core.processing_item_json(q);
  PERFORM core.finish_idempotency(t, actor, 'processing.requeue', p_key, 202, result, 'processing', q.item_id);
  RETURN result;
END $$;

-- A tenant administrator imports a terminal legacy outcome for content not yet processed.
CREATE FUNCTION core.cmd_import_processing_item(p jsonb, p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  q core.queue; previous core.queue; admitted jsonb; result jsonb; commitment text; outcome core.artifacts;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT core.processing_tenant_admin(t, actor) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant administrator required');
  END IF;
  result := core.claim_idempotency(t, actor, 'processing.import', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF p->>'state' IS NULL OR p->>'state' NOT IN ('completed', 'review_required')
     OR coalesce(char_length(p->>'legacyId'), 0) NOT BETWEEN 1 AND 256
     OR coalesce(char_length(p->>'reasonCode'), 0) NOT BETWEEN 1 AND 128
     OR coalesce(p->>'attempts', '') !~ '^[0-9]{1,2}$' OR (p->>'attempts')::integer > 10
     OR coalesce(p->>'resultArtifactId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(p->'admission') IS DISTINCT FROM 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'processing import');
  END IF;
  SELECT * INTO outcome FROM core.artifacts WHERE tenant_id = t
     AND artifact_id = (p->>'resultArtifactId')::uuid AND status = 'finalized';
  IF outcome.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'artifact'); END IF;
  admitted := core.cmd_admit_processing_intake(p->'admission', 'processing-import:' || coalesce(p_key, ''), p_hash);
  q := core.lock_processing_item((admitted->>'processingId')::uuid);
  commitment := encode(sha256(convert_to((p - 'idempotencyKey')::text, 'UTF8')), 'hex');
  IF q.payload ? 'import' THEN
    IF q.payload->'import'->>'legacyId' <> p->>'legacyId' OR q.payload->'import'->>'commitment' <> commitment THEN
      PERFORM core.fail_closed('idempotency_conflict', 'processing import commitment');
    END IF;
  ELSIF q.state <> 'ready' OR q.attempt_count <> 0 OR q.run_id IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'processing already started');
  ELSE
    previous := q;
    UPDATE core.queue SET state = CASE WHEN p->>'state' = 'completed' THEN 'done' ELSE 'held' END,
        hold_reason = CASE WHEN p->>'state' = 'completed' THEN NULL ELSE p->>'reasonCode' END,
        attempt_count = (p->>'attempts')::integer,
        max_attempts = greatest(max_attempts, (p->>'attempts')::integer),
        payload = payload || jsonb_build_object('reasonCode', p->>'reasonCode',
          'resultArtifactId', outcome.artifact_id,
          'import', jsonb_build_object('legacyId', p->>'legacyId', 'commitment', commitment))
          || CASE WHEN p->>'state' = 'completed' THEN '{}'::jsonb
             ELSE jsonb_build_object('hold', jsonb_build_object('by', actor, 'at', clock_timestamp())) END,
        updated_at = clock_timestamp()
     WHERE tenant_id = t AND item_id = q.item_id RETURNING * INTO q;
    PERFORM core.record_tenant_event(t, 'processing.imported', jsonb_build_object('actorPrincipalId', actor,
      'legacyId', p->>'legacyId', 'importCommitment', commitment,
      'previous', core.processing_item_json(previous), 'current', core.processing_item_json(q)));
  END IF;
  result := core.processing_item_json(q);
  PERFORM core.finish_idempotency(t, actor, 'processing.import', p_key, 201, result, 'processing', q.item_id);
  RETURN result;
END $$;

-- Holds, release and handoff -----------------------------------------------------------

-- Per-item hold: pauses one unclaimed intake row without freezing the queue.
CREATE FUNCTION core.cmd_hold_processing_item(p_tenant_id uuid, p_processing_id uuid, p_reason text,
  p_actor_principal_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE q core.queue; v_reason text := NULLIF(btrim(p_reason), '');
  v_actor uuid := COALESCE(core.current_principal_id(), p_actor_principal_id);
BEGIN
  IF p_tenant_id IS DISTINCT FROM core.current_tenant_id() OR NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;
  IF v_reason IS NULL OR char_length(v_reason) > 512 THEN
    PERFORM core.fail_closed('validation_failed', 'hold reason required');
  END IF;
  q := core.lock_processing_item(p_processing_id);
  IF q.state NOT IN ('ready', 'parked') THEN
    PERFORM core.fail_closed('invalid_transition', 'processing item cannot be held in state ' || q.state);
  END IF;
  UPDATE core.queue SET state = 'held', hold_reason = v_reason,
      payload = payload || jsonb_build_object('hold', jsonb_build_object('by', v_actor,
        'at', clock_timestamp(), 'from', q.state)),
      updated_at = clock_timestamp()
   WHERE tenant_id = q.tenant_id AND item_id = q.item_id RETURNING * INTO q;
  PERFORM core.record_tenant_event(q.tenant_id, 'processing.held', core.processing_item_json(q));
  RETURN core.processing_item_json(q);
END $$;

-- Per-item release: a held row returns to `ready` on the definition's active installation.
CREATE FUNCTION core.cmd_release_processing_item(p_tenant_id uuid, p_processing_id uuid,
  p_actor_principal_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE q core.queue; v_installation uuid;
  v_actor uuid := COALESCE(core.current_principal_id(), p_actor_principal_id);
BEGIN
  IF p_tenant_id IS DISTINCT FROM core.current_tenant_id() OR NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;
  q := core.lock_processing_item(p_processing_id);
  IF q.state <> 'held' THEN
    PERFORM core.fail_closed('invalid_transition', 'processing item is not held');
  END IF;
  SELECT installation_id INTO v_installation FROM core.agent_deployments
   WHERE tenant_id = q.tenant_id AND definition_id = q.definition_id AND lifecycle = 'active';
  UPDATE core.queue SET state = CASE WHEN q.payload->'hold'->>'from' = 'parked' THEN 'parked' ELSE 'ready' END,
      installation_id = COALESCE(v_installation, installation_id),
      hold_reason = NULL, available_at = clock_timestamp(), payload = payload - 'hold',
      updated_at = clock_timestamp()
   WHERE tenant_id = q.tenant_id AND item_id = q.item_id RETURNING * INTO q;
  PERFORM core.record_tenant_event(q.tenant_id, 'processing.released', core.processing_item_json(q)
    || jsonb_build_object('releasedByPrincipalId', v_actor));
  RETURN core.processing_item_json(q) || jsonb_build_object('releasedByPrincipalId', v_actor);
END $$;

-- Handoff: an installation_id update of an unclaimed row to the target definition's active
-- deployment. No queue is renamed.
CREATE FUNCTION core.cmd_handoff_processing_item(p_tenant_id uuid, p_processing_id uuid,
  p_target_definition_id uuid DEFAULT NULL, p_expected_version bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE q core.queue; dep core.agent_deployments;
BEGIN
  IF p_tenant_id IS DISTINCT FROM core.current_tenant_id() OR NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;
  q := core.lock_processing_item(p_processing_id);
  IF p_expected_version IS NOT NULL AND q.generation <> p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'processing item version');
  END IF;
  IF q.state NOT IN ('ready', 'held', 'parked') THEN
    PERFORM core.fail_closed('invalid_transition', 'processing item cannot be handed off in state ' || q.state);
  END IF;
  SELECT * INTO dep FROM core.agent_deployments WHERE tenant_id = q.tenant_id
     AND definition_id = COALESCE(p_target_definition_id, q.definition_id) AND lifecycle = 'active';
  IF dep.deployment_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'active deployment for definition');
  END IF;
  UPDATE core.queue SET definition_id = dep.definition_id, installation_id = dep.installation_id,
      updated_at = clock_timestamp()
   WHERE tenant_id = q.tenant_id AND item_id = q.item_id RETURNING * INTO q;
  PERFORM core.record_tenant_event(q.tenant_id, 'processing.handed_off', core.processing_item_json(q));
  RETURN core.processing_item_json(q);
END $$;

-- Grants -------------------------------------------------------------------------------

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
      'cmd_accept_case_intake(uuid, text, text, uuid, text, bigint, text, text, text, jsonb, text, text, bytea)',
      'lookup_intake_receipt(jsonb)', 'cmd_register_mailbox_source(jsonb, text, bytea)',
      'get_processing_item(jsonb)', 'lookup_processing_item(jsonb)', 'get_processing_batch(jsonb)',
      'cmd_admit_processing_intake(jsonb, text, bytea)', 'cmd_settle_processing_attempt(jsonb, text, bytea)',
      'cmd_requeue_processing_item(jsonb, text, bytea)', 'cmd_import_processing_item(jsonb, text, bytea)',
      'cmd_hold_processing_item(uuid, uuid, text, uuid)', 'cmd_release_processing_item(uuid, uuid, uuid)',
      'cmd_handoff_processing_item(uuid, uuid, uuid, bigint)'] LOOP
    EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_api, agentdb_coordinator', f);
  END LOOP;
END $$;
