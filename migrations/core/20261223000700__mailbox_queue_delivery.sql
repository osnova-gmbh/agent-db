-- Restores the mailbox queue commands the API still calls (POST /v1/mailbox-sources answered
-- 500: function core.register_mailbox_queue_source does not exist). Ported from the final
-- pre-baseline definitions (000135, 000136, 000138, 000142, 000143, 000154, 000165, 000176)
-- onto the timestamp baseline:
--   * a scanner-registered source is a core.mailbox_queue_sources row: source -> source_key,
--     active -> status 'active', queue_name holds its scan queue; it names no agent
--     installation, so definition and installation are optional for such rows only;
--   * the scan cursor stays a discovery checkpoint (namespace, checkpoint key) and a mailbox
--     intake is a case intake whose source_kind is the source and whose source_key is the
--     external event id, as the processing intake commands store them;
--   * the recovery fence of the renamed wrappers (000142, 000143) is checked inline;
--   * audit events are flat core.events rows written by core.record_tenant_event;
--   * the baseline keeps no mailbox settings (agent settings hold only model spend), so no
--     source is settings-managed: a scan is always due and no next scan is scheduled.

-- Sources ------------------------------------------------------------------------------

ALTER TABLE core.mailbox_queue_sources
  ADD COLUMN namespace text CHECK (char_length(namespace) BETWEEN 1 AND 128),
  ADD COLUMN checkpoint_key text CHECK (char_length(checkpoint_key) BETWEEN 1 AND 256),
  ADD COLUMN scanner_principal_id uuid REFERENCES core.principals (principal_id),
  ALTER COLUMN definition_id DROP NOT NULL,
  ALTER COLUMN installation_id DROP NOT NULL,
  ADD CONSTRAINT mailbox_queue_sources_scanner_check CHECK (
    (scanner_principal_id IS NULL) = (namespace IS NULL)
    AND (namespace IS NULL) = (checkpoint_key IS NULL)),
  ADD CONSTRAINT mailbox_queue_sources_owner_check CHECK (
    scanner_principal_id IS NOT NULL OR (definition_id IS NOT NULL AND installation_id IS NOT NULL));

-- Exact scan/attachment deliveries are selected only after a tenant-bound scanner has
-- resolved its registered source. Job data is a selector, never authority by itself.
CREATE TABLE core.mailbox_attachment_jobs (
  tenant_id uuid NOT NULL,
  source_id uuid NOT NULL,
  event_id text NOT NULL CHECK (event_id ~ '^[0-9a-f]{64}$'),
  message_id text NOT NULL CHECK (char_length(message_id) BETWEEN 1 AND 512),
  attachment_ref text NOT NULL CHECK (char_length(attachment_ref) BETWEEN 1 AND 512),
  job_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, source_id, event_id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES core.mailbox_queue_sources (tenant_id, source_id)
);
CREATE TABLE core.mailbox_delivery_claims (
  tenant_id uuid NOT NULL,
  source_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('scan', 'attachment')),
  request_key text NOT NULL,
  job_id uuid NOT NULL,
  retry_count integer NOT NULL,
  claim jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, source_id, principal_id, kind, request_key),
  UNIQUE (job_id, retry_count),
  FOREIGN KEY (tenant_id, source_id) REFERENCES core.mailbox_queue_sources (tenant_id, source_id)
);
CREATE TABLE core.mailbox_delivery_results (
  tenant_id uuid NOT NULL,
  source_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('scan', 'attachment')),
  request_key text NOT NULL,
  request_hash bytea NOT NULL CHECK (octet_length(request_hash) = 32),
  job_id uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, source_id, principal_id, kind, request_key),
  FOREIGN KEY (tenant_id, source_id) REFERENCES core.mailbox_queue_sources (tenant_id, source_id)
);

-- Only the SECURITY DEFINER commands below read or write the delivery ledger.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mailbox_attachment_jobs', 'mailbox_delivery_claims',
      'mailbox_delivery_results'] LOOP
    EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner', t);
    EXECUTE format('REVOKE ALL ON TABLE core.%I FROM PUBLIC', t);
    PERFORM core.apply_forced_rls('core.' || t);
    EXECUTE format('CREATE POLICY %I ON core.%I USING (core.tenant_visible(tenant_id))'
      ' WITH CHECK (core.tenant_visible(tenant_id))', t || '_isolation', t);
    EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR SELECT TO agentdb_owner'
      ' USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(t, 'read'), t);
    EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR DELETE TO agentdb_owner'
      ' USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(t, 'delete'), t);
  END LOOP;
END $$;

-- Authority ----------------------------------------------------------------------------

-- The registered scanner of an active source, an active member holding discovery.scan.
CREATE FUNCTION core.require_mailbox_scanner(p_source uuid) RETURNS core.mailbox_queue_sources
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  s core.mailbox_queue_sources;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  SELECT * INTO s FROM core.mailbox_queue_sources
   WHERE tenant_id = t AND source_id = p_source AND status = 'active' FOR UPDATE;
  IF s.source_id IS NULL OR s.scanner_principal_id IS DISTINCT FROM actor THEN
    PERFORM core.fail_closed('permission_denied', 'mailbox scanner');
  END IF;
  IF NOT EXISTS (SELECT FROM core.principals p
      JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = t
      JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = t
     WHERE p.principal_id = actor AND p.status = 'active'
       AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
       AND g.revoked_at IS NULL AND g.capability = 'discovery.scan') THEN
    PERFORM core.fail_closed('permission_denied', 'mailbox scanner');
  END IF;
  RETURN s;
END $$;
ALTER FUNCTION core.require_mailbox_scanner(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_mailbox_scanner(uuid) FROM PUBLIC;

CREATE FUNCTION core.mailbox_queue(p_kind text, p_tenant uuid, p_source uuid) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT 'agentdb.discovery.' || p_kind || '.' || p_tenant::text || '.' || p_source::text;
$$;
ALTER FUNCTION core.mailbox_queue(text, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_queue(text, uuid, uuid) FROM PUBLIC;

-- A source cannot be registered over a discovery checkpoint that still drains an upload.
CREATE FUNCTION core.reject_uploaded_mailbox_checkpoint() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE state jsonb;
BEGIN
  SELECT c.state INTO state FROM core.discovery_checkpoints c
   WHERE c.tenant_id = NEW.tenant_id AND c.namespace = NEW.namespace
     AND c.checkpoint_key = NEW.checkpoint_key FOR UPDATE;
  IF state ? 'source_artifact' AND state->'source_artifact' IS DISTINCT FROM 'null'::jsonb THEN
    PERFORM core.fail_closed('invalid_transition',
      'drain uploaded discovery checkpoint before registration');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.reject_uploaded_mailbox_checkpoint() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_uploaded_mailbox_checkpoint() FROM PUBLIC;
CREATE TRIGGER reject_uploaded_mailbox_checkpoint BEFORE INSERT ON core.mailbox_queue_sources
  FOR EACH ROW WHEN (NEW.namespace IS NOT NULL)
  EXECUTE FUNCTION core.reject_uploaded_mailbox_checkpoint();

-- Registration -------------------------------------------------------------------------

CREATE FUNCTION core.register_mailbox_queue_source(p_source_id uuid, p_source text,
  p_namespace text, p_checkpoint_key text, p_scanner uuid, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  s core.mailbox_queue_sources;
  created boolean;
  replay jsonb;
  result jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = t AND m.principal_id = actor
      AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant administrator');
  END IF;
  replay := core.claim_idempotency(t, actor, 'mailbox.register', p_key, p_hash);
  IF replay IS NOT NULL THEN RETURN replay || jsonb_build_object('created', false); END IF;
  IF p_source IS NULL OR p_source !~ '^gmail:[0-9a-f]{64}$'
     OR coalesce(char_length(p_namespace), 0) NOT BETWEEN 1 AND 128
     OR coalesce(char_length(p_checkpoint_key), 0) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed', 'mailbox source identity');
  END IF;
  IF NOT EXISTS (SELECT FROM core.principals p
      JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = t
      JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = t
     WHERE p.principal_id = p_scanner AND p.status = 'active'
       AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
       AND g.revoked_at IS NULL AND g.capability = 'discovery.scan') THEN
    PERFORM core.fail_closed('permission_denied', 'scanner registration');
  END IF;
  INSERT INTO core.mailbox_queue_sources (tenant_id, source_id, source_key, queue_name, namespace,
    checkpoint_key, scanner_principal_id)
  VALUES (t, p_source_id, p_source, core.mailbox_queue('scan', t, p_source_id), p_namespace,
    p_checkpoint_key, p_scanner)
  ON CONFLICT (tenant_id, source_key) DO NOTHING;
  created := FOUND;
  SELECT * INTO s FROM core.mailbox_queue_sources
   WHERE tenant_id = t AND source_key = p_source FOR UPDATE;
  IF s.source_id IS DISTINCT FROM p_source_id OR s.namespace IS DISTINCT FROM p_namespace
     OR s.checkpoint_key IS DISTINCT FROM p_checkpoint_key
     OR s.scanner_principal_id IS DISTINCT FROM p_scanner OR s.status <> 'active' THEN
    PERFORM core.fail_closed('idempotency_conflict', 'mailbox source immutable');
  END IF;
  result := jsonb_build_object('sourceId', s.source_id, 'source', s.source_key,
    'namespace', s.namespace, 'checkpointKey', s.checkpoint_key,
    'scanQueue', core.mailbox_queue('scan', t, p_source_id),
    'attachmentQueue', core.mailbox_queue('attachment', t, p_source_id), 'created', created);
  PERFORM core.finish_idempotency(t, actor, 'mailbox.register', p_key, 201, result,
    'mailbox_source', p_source_id);
  RETURN result;
END $$;

-- Deliveries ---------------------------------------------------------------------------

CREATE FUNCTION core.mailbox_queue_name(p_source uuid, p_kind text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('scan', 'attachment') THEN
    PERFORM core.fail_closed('validation_failed', 'mailbox kind');
  END IF;
  s := core.require_mailbox_scanner(p_source);
  RETURN core.mailbox_queue(p_kind, s.tenant_id, p_source);
END $$;

-- Admission, heartbeat, scan completion and attachment completion all validate this
-- live-delivery bridge before changing their business rows.
CREATE FUNCTION core.mailbox_live_delivery(p_source uuid, p_kind text, p_job uuid, p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  s core.mailbox_queue_sources;
  job record;
  a core.mailbox_attachment_jobs;
BEGIN
  PERFORM core.queue_require_recovery_active();
  s := core.require_mailbox_scanner(p_source);
  IF p_kind IS NULL OR p_kind NOT IN ('scan', 'attachment') THEN
    PERFORM core.fail_closed('validation_failed', 'mailbox kind');
  END IF;
  SELECT * INTO job FROM pgboss.job
   WHERE id = p_job AND name = core.mailbox_queue(p_kind, s.tenant_id, p_source) FOR UPDATE;
  IF job.id IS NULL OR job.state <> 'active' OR job.retry_count IS DISTINCT FROM p_retry
     OR job.data->>'tenantId' IS DISTINCT FROM s.tenant_id::text
     OR job.data->>'sourceId' IS DISTINCT FROM p_source::text
     OR job.data->>'kind' IS DISTINCT FROM p_kind
     OR clock_timestamp() >= job.started_on + job.expire_seconds * interval '1 second'
     OR (job.heartbeat_seconds IS NOT NULL AND
       clock_timestamp() >= job.heartbeat_on + job.heartbeat_seconds * interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt', 'mailbox delivery');
  END IF;
  IF p_kind = 'attachment' THEN
    SELECT * INTO a FROM core.mailbox_attachment_jobs
     WHERE tenant_id = s.tenant_id AND source_id = p_source AND job_id = p_job FOR UPDATE;
    IF a.job_id IS NULL OR job.data->>'eventId' IS DISTINCT FROM a.event_id
       OR job.data->>'messageId' IS DISTINCT FROM a.message_id
       OR job.data->>'attachmentRef' IS DISTINCT FROM a.attachment_ref THEN
      PERFORM core.fail_closed('stale_attempt', 'attachment target');
    END IF;
  END IF;
  RETURN jsonb_build_object('tenantId', s.tenant_id, 'sourceId', p_source, 'source', s.source_key,
    'namespace', s.namespace, 'checkpointKey', s.checkpoint_key, 'kind', p_kind, 'jobId', p_job,
    'deliveryGeneration', p_retry, 'eventId', a.event_id, 'messageId', a.message_id,
    'attachmentRef', a.attachment_ref);
END $$;

CREATE FUNCTION core.mailbox_claim_owner(p_source uuid, p_kind text, p_job uuid, p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE target jsonb; s core.mailbox_queue_sources;
BEGIN
  target := core.mailbox_live_delivery(p_source, p_kind, p_job, p_retry);
  s := core.require_mailbox_scanner(p_source);
  IF NOT EXISTS (SELECT FROM core.mailbox_delivery_claims WHERE tenant_id = s.tenant_id
      AND source_id = p_source AND principal_id = core.current_principal_id()
      AND kind = p_kind AND job_id = p_job AND retry_count = p_retry) THEN
    PERFORM core.fail_closed('permission_denied', 'mailbox claim owner');
  END IF;
  RETURN target;
END $$;

CREATE FUNCTION core.mailbox_replay_claim(p_source uuid, p_kind text, p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; c core.mailbox_delivery_claims;
BEGIN
  PERFORM core.queue_require_recovery_active();
  s := core.require_mailbox_scanner(p_source);
  SELECT * INTO c FROM core.mailbox_delivery_claims
   WHERE tenant_id = s.tenant_id AND source_id = p_source
     AND principal_id = core.current_principal_id() AND kind = p_kind AND request_key = p_key
   FOR UPDATE;
  IF c.job_id IS NULL THEN RETURN NULL; END IF;
  PERFORM core.mailbox_live_delivery(p_source, p_kind, c.job_id, c.retry_count);
  RETURN c.claim;
END $$;

CREATE FUNCTION core.mailbox_claim_delivery(p_source uuid, p_kind text, p_job uuid,
  p_retry integer, p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE target jsonb; s core.mailbox_queue_sources; cp core.discovery_checkpoints;
BEGIN
  PERFORM core.queue_require_recovery_active();
  target := core.mailbox_live_delivery(p_source, p_kind, p_job, p_retry);
  s := core.require_mailbox_scanner(p_source);
  IF p_kind = 'scan' THEN
    SELECT * INTO cp FROM core.discovery_checkpoints
     WHERE tenant_id = s.tenant_id AND namespace = s.namespace AND checkpoint_key = s.checkpoint_key;
    target := target || jsonb_build_object('checkpointVersion', COALESCE(cp.version, 0),
      'checkpointState', COALESCE(cp.state, '{}'::jsonb));
  END IF;
  INSERT INTO core.mailbox_delivery_claims (tenant_id, source_id, principal_id, kind, request_key,
    job_id, retry_count, claim)
  VALUES (s.tenant_id, p_source, core.current_principal_id(), p_kind, p_key, p_job, p_retry, target);
  RETURN target;
END $$;

-- Scan settings: no settings store maps a mailbox on the baseline, so every source is
-- unmanaged and a scan is always due.
CREATE FUNCTION core.mailbox_scan_cadence(p_source uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources;
BEGIN
  s := core.require_mailbox_scanner(p_source);
  RETURN jsonb_build_object('managed', false, 'pollIntervalSeconds', s.poll_interval_seconds,
    'due', true, 'notBefore', NULL);
END $$;

CREATE FUNCTION core.mailbox_schedule_next_scan(p_source uuid, p_job uuid, p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.mailbox_claim_owner(p_source, 'scan', p_job, p_retry);
  -- An unmanaged source schedules no next scan; pg-boss keeps its registered cron.
  RETURN NULL;
END $$;

-- Results ------------------------------------------------------------------------------

CREATE FUNCTION core.mailbox_replay_result(p_source uuid, p_kind text, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; r core.mailbox_delivery_results;
BEGIN
  PERFORM core.queue_require_recovery_active();
  s := core.require_mailbox_scanner(p_source);
  SELECT * INTO r FROM core.mailbox_delivery_results
   WHERE tenant_id = s.tenant_id AND source_id = p_source
     AND principal_id = core.current_principal_id() AND kind = p_kind AND request_key = p_key
   FOR UPDATE;
  IF r.job_id IS NULL THEN RETURN NULL; END IF;
  IF r.request_hash IS DISTINCT FROM p_hash THEN
    PERFORM core.fail_closed('idempotency_conflict', 'mailbox result key');
  END IF;
  RETURN r.result;
END $$;

CREATE FUNCTION core.mailbox_record_result(p_source uuid, p_kind text, p_job uuid,
  p_retry integer, p_key text, p_hash bytea, p_result jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources;
BEGIN
  PERFORM core.queue_require_recovery_active();
  s := core.require_mailbox_scanner(p_source);
  IF NOT EXISTS (SELECT FROM core.mailbox_delivery_claims WHERE tenant_id = s.tenant_id
      AND source_id = p_source AND principal_id = core.current_principal_id()
      AND kind = p_kind AND job_id = p_job AND retry_count = p_retry) THEN
    PERFORM core.fail_closed('permission_denied', 'mailbox claim owner');
  END IF;
  INSERT INTO core.mailbox_delivery_results (tenant_id, source_id, principal_id, kind, request_key,
    request_hash, job_id, result)
  VALUES (s.tenant_id, p_source, core.current_principal_id(), p_kind, p_key, p_hash, p_job, p_result);
END $$;

CREATE FUNCTION core.mailbox_advance_scan_checkpoint(p_source uuid, p_job uuid, p_retry integer,
  p_expected integer, p_state jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; cp core.discovery_checkpoints;
BEGIN
  PERFORM core.mailbox_live_delivery(p_source, 'scan', p_job, p_retry);
  s := core.require_mailbox_scanner(p_source);
  IF NOT EXISTS (SELECT FROM core.mailbox_delivery_claims WHERE tenant_id = s.tenant_id
      AND source_id = p_source AND principal_id = core.current_principal_id()
      AND kind = 'scan' AND job_id = p_job AND retry_count = p_retry) THEN
    PERFORM core.fail_closed('permission_denied', 'scan claim owner');
  END IF;
  IF p_expected IS NULL OR p_expected < 0 OR p_state IS NULL OR jsonb_typeof(p_state) <> 'object'
     OR octet_length(p_state::text) > 65536
     OR (SELECT count(*) FROM jsonb_object_keys(p_state)) > 256 THEN
    PERFORM core.fail_closed('validation_failed', 'scan checkpoint');
  END IF;
  IF p_expected = 0 THEN
    INSERT INTO core.discovery_checkpoints (tenant_id, namespace, checkpoint_key, version, state)
    VALUES (s.tenant_id, s.namespace, s.checkpoint_key, 1, p_state)
    ON CONFLICT DO NOTHING RETURNING * INTO cp;
  ELSE
    UPDATE core.discovery_checkpoints SET version = version + 1, state = p_state
     WHERE tenant_id = s.tenant_id AND namespace = s.namespace
       AND checkpoint_key = s.checkpoint_key AND version = p_expected
    RETURNING * INTO cp;
  END IF;
  IF cp.version IS NULL THEN PERFORM core.fail_closed('version_conflict', 'scan checkpoint'); END IF;
  RETURN jsonb_build_object('namespace', s.namespace, 'checkpointKey', s.checkpoint_key,
    'version', cp.version, 'state', cp.state);
END $$;

-- Attachments --------------------------------------------------------------------------

CREATE FUNCTION core.mailbox_existing_attachment(p_source uuid, p_event text, p_message text,
  p_ref text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; a core.mailbox_attachment_jobs;
BEGIN
  s := core.require_mailbox_scanner(p_source);
  IF p_event IS NULL OR p_event !~ '^[0-9a-f]{64}$'
     OR coalesce(char_length(p_message), 0) NOT BETWEEN 1 AND 512
     OR coalesce(char_length(p_ref), 0) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed', 'attachment identity');
  END IF;
  SELECT * INTO a FROM core.mailbox_attachment_jobs
   WHERE tenant_id = s.tenant_id AND source_id = p_source AND event_id = p_event FOR UPDATE;
  IF a.job_id IS NOT NULL THEN
    IF a.message_id IS DISTINCT FROM p_message OR a.attachment_ref IS DISTINCT FROM p_ref THEN
      PERFORM core.fail_closed('idempotency_conflict', 'attachment identity');
    END IF;
    RETURN jsonb_build_object('jobId', a.job_id, 'alreadyQueued', true);
  END IF;
  IF EXISTS (SELECT FROM core.case_intakes i JOIN core.processing_receipts r
       ON r.tenant_id = i.tenant_id AND r.intake_id = i.intake_id
     WHERE i.tenant_id = s.tenant_id AND i.source_kind = s.source_key AND i.source_key = p_event) THEN
    RETURN jsonb_build_object('alreadyAdmitted', true);
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION core.mailbox_bind_attachment(p_source uuid, p_event text, p_message text,
  p_ref text, p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; job record;
BEGIN
  PERFORM core.queue_require_recovery_active();
  s := core.require_mailbox_scanner(p_source);
  SELECT * INTO job FROM pgboss.job
   WHERE id = p_job AND name = core.mailbox_queue('attachment', s.tenant_id, p_source) FOR UPDATE;
  IF job.id IS NULL OR job.data->>'tenantId' IS DISTINCT FROM s.tenant_id::text
     OR job.data->>'sourceId' IS DISTINCT FROM p_source::text
     OR job.data->>'kind' IS DISTINCT FROM 'attachment'
     OR job.data->>'eventId' IS DISTINCT FROM p_event
     OR job.data->>'messageId' IS DISTINCT FROM p_message
     OR job.data->>'attachmentRef' IS DISTINCT FROM p_ref THEN
    PERFORM core.fail_closed('invalid_transition', 'attachment job binding');
  END IF;
  INSERT INTO core.mailbox_attachment_jobs (tenant_id, source_id, event_id, message_id,
    attachment_ref, job_id)
  VALUES (s.tenant_id, p_source, p_event, p_message, p_ref, p_job);
END $$;

CREATE FUNCTION core.mailbox_confirm_attachment(p_source uuid, p_job uuid, p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE target jsonb; s core.mailbox_queue_sources; intake uuid; processing uuid;
BEGIN
  target := core.mailbox_live_delivery(p_source, 'attachment', p_job, p_retry);
  s := core.require_mailbox_scanner(p_source);
  IF NOT EXISTS (SELECT FROM core.mailbox_delivery_claims WHERE tenant_id = s.tenant_id
      AND source_id = p_source AND principal_id = core.current_principal_id()
      AND kind = 'attachment' AND job_id = p_job AND retry_count = p_retry) THEN
    PERFORM core.fail_closed('permission_denied', 'attachment claim owner');
  END IF;
  SELECT i.intake_id, r.processing_id INTO intake, processing
    FROM core.case_intakes i JOIN core.processing_receipts r
      ON r.tenant_id = i.tenant_id AND r.intake_id = i.intake_id
   WHERE i.tenant_id = s.tenant_id AND i.source_kind = s.source_key
     AND i.source_key = target->>'eventId';
  IF intake IS NULL OR processing IS NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'attachment admission receipt required');
  END IF;
  RETURN jsonb_build_object('sourceId', p_source, 'eventId', target->>'eventId',
    'intakeId', intake, 'processingId', processing);
END $$;

-- A registered mailbox source admits only from its live, claimed attachment delivery in the
-- same transaction. The transaction settings are selectors; the ledger and pg-boss decide.
CREATE OR REPLACE FUNCTION core.require_mailbox_processing_admission(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; target jsonb; job text; retry text;
BEGIN
  SELECT * INTO s FROM core.mailbox_queue_sources
   WHERE tenant_id = core.current_tenant_id() AND source_key = p->'intake'->>'source';
  IF s.source_id IS NULL THEN RETURN; END IF;
  job := NULLIF(current_setting('agentdb.mailbox_job_id', true), '');
  retry := NULLIF(current_setting('agentdb.mailbox_retry_count', true), '');
  IF job IS NULL OR retry IS NULL
     OR job !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR retry !~ '^[0-9]{1,9}$' THEN
    PERFORM core.fail_closed('stale_attempt', 'mailbox admission delivery required');
  END IF;
  target := core.mailbox_live_delivery(s.source_id, 'attachment', job::uuid, retry::integer);
  PERFORM core.mailbox_claim_owner(s.source_id, 'attachment', job::uuid, retry::integer);
  IF target->>'source' IS DISTINCT FROM p->'intake'->>'source'
     OR target->>'eventId' IS DISTINCT FROM p->'intake'->>'externalEventId'
     OR s.namespace IS DISTINCT FROM p->>'namespace' THEN
    PERFORM core.fail_closed('idempotency_conflict', 'mailbox admission identity');
  END IF;
END $$;
ALTER FUNCTION core.require_mailbox_processing_admission(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_mailbox_processing_admission(jsonb) FROM PUBLIC;

-- Audit events -------------------------------------------------------------------------

CREATE FUNCTION core.capture_mailbox_source_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.record_tenant_event(NEW.tenant_id, 'mailbox.registered',
    jsonb_build_object('sourceId', NEW.source_id, 'scannerPrincipalId', NEW.scanner_principal_id));
  RETURN NEW;
END $$;
CREATE TRIGGER mailbox_source_event_capture AFTER INSERT ON core.mailbox_queue_sources
  FOR EACH ROW EXECUTE FUNCTION core.capture_mailbox_source_event();

CREATE FUNCTION core.capture_mailbox_claim_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.record_tenant_event(NEW.tenant_id, 'mailbox.' || NEW.kind || '_claimed',
    jsonb_build_object('sourceId', NEW.source_id, 'jobId', NEW.job_id, 'retryCount', NEW.retry_count));
  RETURN NEW;
END $$;
CREATE TRIGGER mailbox_claim_event_capture AFTER INSERT ON core.mailbox_delivery_claims
  FOR EACH ROW EXECUTE FUNCTION core.capture_mailbox_claim_event();

-- Results vary by scanner version; keep safe scalar status and a full commitment.
CREATE FUNCTION core.capture_mailbox_result_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE payload jsonb; outcome text; code text; field text;
BEGIN
  payload := jsonb_build_object('sourceId', NEW.source_id, 'jobId', NEW.job_id,
    'resultSha256', encode(sha256(convert_to(NEW.result::text, 'UTF8')), 'hex'));
  outcome := COALESCE(NEW.result->>'outcome', NEW.result->>'status');
  IF outcome ~ '^[a-z][a-z0-9._]{0,127}$' THEN
    payload := payload || jsonb_build_object('outcome', outcome);
  END IF;
  code := COALESCE(NEW.result->>'reasonCode', NEW.result->>'reason_code', NEW.result->>'errorCode');
  IF code ~ '^[a-z][a-z0-9._]{0,127}$' THEN
    payload := payload || jsonb_build_object('reasonCode', code);
  END IF;
  FOREACH field IN ARRAY ARRAY['checkpointVersion', 'attachmentJobsQueued'] LOOP
    IF jsonb_typeof(NEW.result->field) = 'number' AND NEW.result->>field ~ '^[0-9]{1,7}$'
       AND (NEW.result->>field)::numeric <= 1000000 THEN
      payload := payload || jsonb_build_object(field, NEW.result->field);
    END IF;
  END LOOP;
  PERFORM core.record_tenant_event(NEW.tenant_id, 'mailbox.' || NEW.kind || '_settled', payload);
  RETURN NEW;
END $$;
CREATE TRIGGER mailbox_result_event_capture AFTER INSERT ON core.mailbox_delivery_results
  FOR EACH ROW EXECUTE FUNCTION core.capture_mailbox_result_event();

-- Ownership and grants: only the queue API role calls the mailbox commands.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['capture_mailbox_source_event()', 'capture_mailbox_claim_event()',
      'capture_mailbox_result_event()'] LOOP
    EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
      'register_mailbox_queue_source(uuid, text, text, text, uuid, text, bytea)',
      'mailbox_queue_name(uuid, text)', 'mailbox_live_delivery(uuid, text, uuid, integer)',
      'mailbox_claim_owner(uuid, text, uuid, integer)', 'mailbox_replay_claim(uuid, text, text)',
      'mailbox_claim_delivery(uuid, text, uuid, integer, text)', 'mailbox_scan_cadence(uuid)',
      'mailbox_schedule_next_scan(uuid, uuid, integer)',
      'mailbox_replay_result(uuid, text, text, bytea)',
      'mailbox_record_result(uuid, text, uuid, integer, text, bytea, jsonb)',
      'mailbox_advance_scan_checkpoint(uuid, uuid, integer, integer, jsonb)',
      'mailbox_existing_attachment(uuid, text, text, text)',
      'mailbox_bind_attachment(uuid, text, text, text, uuid)',
      'mailbox_confirm_attachment(uuid, uuid, integer)'] LOOP
    EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_queue_api', f);
  END LOOP;
END $$;
