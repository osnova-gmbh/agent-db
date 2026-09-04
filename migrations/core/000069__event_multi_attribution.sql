-- Multi-object and multi-stream atomic event append with stable stream lock order.

ALTER TABLE core.event_objects DROP CONSTRAINT IF EXISTS event_objects_role_check;
ALTER TABLE core.event_objects
  ADD CONSTRAINT event_objects_role_check
  CHECK (role_name ~ '^[a-z][a-z0-9_]{0,63}$');

ALTER TABLE core.events
  ADD COLUMN IF NOT EXISTS classification text NOT NULL DEFAULT 'internal',
  ADD COLUMN IF NOT EXISTS classification_registry_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS retention_registry_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS retention_profile_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS payload_artifact_id uuid,
  ADD COLUMN IF NOT EXISTS payload_artifact_sha256 bytea,
  ADD COLUMN IF NOT EXISTS payload_artifact_byte_length bigint,
  ADD COLUMN IF NOT EXISTS payload_artifact_media_type text,
  ADD COLUMN IF NOT EXISTS append_fingerprint bytea;

ALTER TABLE core.events DROP CONSTRAINT IF EXISTS events_classification_check;
ALTER TABLE core.events
  ADD CONSTRAINT events_classification_check
  CHECK (classification IN ('public', 'internal', 'confidential', 'restricted'));
ALTER TABLE core.events DROP CONSTRAINT IF EXISTS events_registry_version_check;
ALTER TABLE core.events
  ADD CONSTRAINT events_registry_version_check
  CHECK (
    classification_registry_version >= 1
    AND retention_registry_version >= 1
    AND retention_profile_version >= 1
  );
ALTER TABLE core.events DROP CONSTRAINT IF EXISTS events_payload_artifact_check;
ALTER TABLE core.events
  ADD CONSTRAINT events_payload_artifact_check
  CHECK (
    (payload_artifact_id IS NULL
     AND payload_artifact_sha256 IS NULL
     AND payload_artifact_byte_length IS NULL
     AND payload_artifact_media_type IS NULL)
    OR (
      payload_artifact_id IS NOT NULL
      AND payload_artifact_sha256 IS NOT NULL
      AND payload_artifact_byte_length IS NOT NULL
      AND payload_artifact_media_type IS NOT NULL
      AND octet_length(payload_artifact_sha256) = 32
      AND payload_artifact_byte_length >= 0
      AND char_length(payload_artifact_media_type) BETWEEN 1 AND 128
    )
  );
ALTER TABLE core.events DROP CONSTRAINT IF EXISTS events_fingerprint_check;
ALTER TABLE core.events
  ADD CONSTRAINT events_fingerprint_check
  CHECK (append_fingerprint IS NULL OR octet_length(append_fingerprint) = 32);

ALTER TABLE core.events DROP CONSTRAINT IF EXISTS events_payload_artifact_fkey;
ALTER TABLE core.events
  ADD CONSTRAINT events_payload_artifact_fkey
  FOREIGN KEY (payload_artifact_id) REFERENCES core.artifacts (artifact_id);
CREATE INDEX events_payload_artifact_id_idx ON core.events (payload_artifact_id);

CREATE FUNCTION core.is_forbidden_event_payload_key(p_key text)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
AS $$
  SELECT lower(regexp_replace(p_key, '[^a-zA-Z0-9]', '', 'g')) IN (
    'token', 'bearertoken', 'attempttoken', 'accesstoken', 'refreshtoken',
    'password', 'secret', 'apikey', 'credential', 'credentials', 'authorization',
    'privatekey', 'sessionsecret', 'body', 'rawbody', 'content', 'rawcontent',
    'bytes', 'rawbytes'
  );
$$;
ALTER FUNCTION core.is_forbidden_event_payload_key(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.is_forbidden_event_payload_key(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.is_forbidden_event_payload_key(text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.assert_event_payload_safe(p_value jsonb, p_depth integer DEFAULT 0)
RETURNS void
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog
AS $$
DECLARE v_kind text; v_key text; v_elem jsonb;
BEGIN
  IF p_depth > 8 THEN
    RAISE EXCEPTION 'validation_failed' USING ERRCODE = 'P0001', DETAIL = 'payload depth';
  END IF;
  v_kind := jsonb_typeof(p_value);
  IF v_kind = 'object' THEN
    IF (SELECT count(*) FROM jsonb_object_keys(p_value)) > 64 THEN
      RAISE EXCEPTION 'validation_failed' USING ERRCODE = 'P0001', DETAIL = 'payload properties';
    END IF;
    FOR v_key IN SELECT k FROM jsonb_object_keys(p_value) AS k LOOP
      IF v_key !~ '^[a-z][a-zA-Z0-9]*$' OR core.is_forbidden_event_payload_key(v_key) THEN
        RAISE EXCEPTION 'validation_failed' USING ERRCODE = 'P0001', DETAIL = 'payload key';
      END IF;
      PERFORM core.assert_event_payload_safe(p_value -> v_key, p_depth + 1);
    END LOOP;
  ELSIF v_kind = 'array' THEN
    IF jsonb_array_length(p_value) > 64 THEN
      RAISE EXCEPTION 'validation_failed' USING ERRCODE = 'P0001', DETAIL = 'payload array';
    END IF;
    FOR v_elem IN SELECT jsonb_array_elements(p_value) LOOP
      PERFORM core.assert_event_payload_safe(v_elem, p_depth + 1);
    END LOOP;
  ELSIF v_kind = 'string' AND length(p_value #>> '{}') > 4096 THEN
    RAISE EXCEPTION 'validation_failed' USING ERRCODE = 'P0001', DETAIL = 'payload string';
  ELSIF v_kind = 'number'
        AND p_value::text IN ('null', 'Infinity', '-Infinity', 'NaN') THEN
    RAISE EXCEPTION 'validation_failed' USING ERRCODE = 'P0001', DETAIL = 'payload number';
  END IF;
END;
$$;
ALTER FUNCTION core.assert_event_payload_safe(jsonb, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_event_payload_safe(jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.assert_event_payload_safe(jsonb, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.lock_event_identity(p_tenant_id uuid, p_kind text, p_key text)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
  IF p_key IS NULL OR btrim(p_key) = '' THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(
    CASE WHEN p_kind = 'idempotency' THEN 8742001 ELSE 8742002 END,
    hashtext(COALESCE(p_tenant_id::text, '00000000-0000-0000-0000-000000000000') || chr(31) || p_key)
  );
END;
$$;
ALTER FUNCTION core.lock_event_identity(uuid, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_event_identity(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lock_event_identity(uuid, text, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.event_append_fingerprint(
  p_tenant_id uuid,
  p_type_key text,
  p_type_version integer,
  p_payload jsonb,
  p_object_links jsonb,
  p_stream_memberships jsonb,
  p_classification text,
  p_classification_registry_version integer,
  p_retention_registry_version integer,
  p_retention_profile_version integer,
  p_payload_artifact jsonb,
  p_causation_id uuid,
  p_occurred_at timestamptz
)
RETURNS bytea
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
AS $$
  SELECT sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object(
    'tenantId', p_tenant_id,
    'typeKey', p_type_key,
    'typeVersion', p_type_version,
    'payload', COALESCE(p_payload, '{}'::jsonb),
    'objectLinks', COALESCE((
      SELECT jsonb_agg(link ORDER BY link ->> 'objectId', link ->> 'roleName')
        FROM jsonb_array_elements(p_object_links) AS link
    ), '[]'::jsonb),
    'streamMemberships', COALESCE((
      SELECT jsonb_agg(m ORDER BY m ->> 'streamId')
        FROM jsonb_array_elements(p_stream_memberships) AS m
    ), '[]'::jsonb),
    'classification', p_classification,
    'classificationRegistryVersion', p_classification_registry_version,
    'retentionRegistryVersion', p_retention_registry_version,
    'retentionProfileVersion', p_retention_profile_version,
    'payloadArtifact', p_payload_artifact,
    'causationId', p_causation_id,
    'occurredAt', CASE
      WHEN p_occurred_at IS NULL THEN NULL
      ELSE to_jsonb(core.rfc3339_millis(p_occurred_at))
    END
  )), 'UTF8'));
$$;
ALTER FUNCTION core.event_append_fingerprint(
  uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer, jsonb, uuid, timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.event_append_fingerprint(
  uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer, jsonb, uuid, timestamptz
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.event_append_fingerprint(
  uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer, jsonb, uuid, timestamptz
) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_event_attributed(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_type_version integer,
  p_payload jsonb,
  p_object_links jsonb,
  p_stream_memberships jsonb,
  p_classification text,
  p_classification_registry_version integer,
  p_retention_registry_version integer,
  p_retention_profile_version integer,
  p_payload_artifact jsonb DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_accepted timestamptz := clock_timestamp();
  v_occurred timestamptz := COALESCE(p_occurred_at, v_accepted);
  v_actor uuid := core.current_principal_id();
  v_scope text := core.current_scope();
  v_context_tenant uuid := core.current_tenant_id();
  v_correlation uuid;
  v_record jsonb;
  v_hash bytea;
  v_fingerprint bytea;
  v_link jsonb;
  v_membership jsonb;
  v_link_keys text[];
  v_membership_keys text[];
  v_object_id uuid;
  v_role text;
  v_stream_id uuid;
  v_stream_key text;
  v_link_count integer;
  v_stream_count integer;
  v_seen_links text[] := ARRAY[]::text[];
  v_seen_stream_ids text[] := ARRAY[]::text[];
  v_seen_stream_keys text[] := ARRAY[]::text[];
  v_link_key text;
  v_stream record;
  v_replay_event_id uuid;
  v_replay_hash bytea;
  v_replay_fingerprint bytea;
  v_idem_event_id uuid;
  v_idem_hash bytea;
  v_idem_fingerprint bytea;
  v_source_event_id uuid;
  v_source_hash bytea;
  v_source_fingerprint bytea;
  v_artifact_id uuid;
  v_artifact_sha256 bytea;
  v_artifact_bytes bigint;
  v_artifact_media text;
  v_fingerprint_artifact jsonb;
  v_distinct_object_count integer;
  v_locked_objects integer;
  v_locked_streams integer;
  v_db_sha bytea;
  v_db_bytes bigint;
  v_db_media text;
  v_storage_uri text;
BEGIN
  PERFORM core.require_recovery_active();
  IF v_actor IS NULL OR v_scope IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF v_scope = 'tenant' AND p_tenant_id IS DISTINCT FROM v_context_tenant THEN
    PERFORM core.fail_closed('tenant_scope_violation', 'event tenant');
  END IF;
  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'idempotency key');
  END IF;
  IF p_source_identity IS NOT NULL AND btrim(p_source_identity) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'source identity');
  END IF;
  IF jsonb_typeof(p_object_links) <> 'array' OR jsonb_typeof(p_stream_memberships) <> 'array' THEN
    PERFORM core.fail_closed('validation_failed', 'attribution arrays');
  END IF;
  v_link_count := jsonb_array_length(p_object_links);
  v_stream_count := jsonb_array_length(p_stream_memberships);
  IF v_link_count < 1 OR v_link_count > 32 OR v_stream_count < 1 OR v_stream_count > 16 THEN
    PERFORM core.fail_closed('validation_failed', 'attribution bounds');
  END IF;
  IF p_idempotency_key IS NOT NULL AND char_length(p_idempotency_key) > 256 THEN
    PERFORM core.fail_closed('validation_failed', 'idempotency key');
  END IF;
  IF p_source_identity IS NOT NULL AND char_length(p_source_identity) > 256 THEN
    PERFORM core.fail_closed('validation_failed', 'source identity');
  END IF;
  IF p_type_key IS NULL OR char_length(p_type_key) > 128
     OR p_type_key !~ '^[a-z][a-z0-9._]{0,127}$' THEN
    PERFORM core.fail_closed('validation_failed', 'type key');
  END IF;
  IF p_type_version IS NULL OR p_type_version < 1 THEN
    PERFORM core.fail_closed('validation_failed', 'type version');
  END IF;
  IF p_classification IS NULL
     OR p_classification NOT IN ('public', 'internal', 'confidential', 'restricted')
     OR p_classification_registry_version IS NULL OR p_classification_registry_version < 1
     OR p_retention_registry_version IS NULL OR p_retention_registry_version < 1
     OR p_retention_profile_version IS NULL OR p_retention_profile_version < 1 THEN
    PERFORM core.fail_closed('validation_failed', 'commitment');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.event_type_versions
     WHERE type_key = p_type_key AND type_version = p_type_version
  ) THEN
    PERFORM core.fail_closed('validation_failed', 'unknown event type');
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'payload');
  END IF;
  PERFORM core.assert_event_payload_safe(p_payload);
  IF octet_length(convert_to(core.rfc8785_jsonb(p_payload), 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'payload size');
  END IF;

  v_fingerprint_artifact := NULL;
  IF p_payload_artifact IS NOT NULL THEN
    IF jsonb_typeof(p_payload_artifact) <> 'object' THEN
      PERFORM core.fail_closed('validation_failed', 'payload artifact');
    END IF;
    v_membership_keys := ARRAY(SELECT jsonb_object_keys(p_payload_artifact));
    IF v_membership_keys IS NULL
       OR NOT (v_membership_keys @> ARRAY['artifactId', 'sha256', 'byteLength']
               AND v_membership_keys <@ ARRAY['artifactId', 'sha256', 'byteLength', 'mediaType']) THEN
      PERFORM core.fail_closed('validation_failed', 'payload artifact shape');
    END IF;
    IF (p_payload_artifact ->> 'sha256') !~ '^[0-9a-f]{64}$' THEN
      PERFORM core.fail_closed('validation_failed', 'payload artifact');
    END IF;
    BEGIN
      v_artifact_id := (p_payload_artifact ->> 'artifactId')::uuid;
      v_artifact_sha256 := decode(p_payload_artifact ->> 'sha256', 'hex');
      v_artifact_bytes := (p_payload_artifact ->> 'byteLength')::bigint;
    EXCEPTION WHEN OTHERS THEN
      PERFORM core.fail_closed('validation_failed', 'payload artifact');
    END;
    IF octet_length(v_artifact_sha256) <> 32 OR v_artifact_bytes < 0 THEN
      PERFORM core.fail_closed('validation_failed', 'payload artifact');
    END IF;
    SELECT a.sha256, a.byte_length, a.media_type, a.storage_uri
      INTO v_db_sha, v_db_bytes, v_db_media, v_storage_uri
      FROM core.artifacts a
     WHERE a.artifact_id = v_artifact_id
       AND a.tenant_id IS NOT DISTINCT FROM p_tenant_id;
    IF NOT FOUND OR v_storage_uri IS NULL OR btrim(v_storage_uri) = '' THEN
      PERFORM core.fail_closed('not_found', 'artifact');
    END IF;
    IF v_db_sha <> v_artifact_sha256 OR v_db_bytes <> v_artifact_bytes THEN
      PERFORM core.fail_closed('not_found', 'artifact');
    END IF;
    IF p_payload_artifact ? 'mediaType' THEN
      IF p_payload_artifact ->> 'mediaType' IS NULL
         OR btrim(p_payload_artifact ->> 'mediaType') = ''
         OR char_length(p_payload_artifact ->> 'mediaType') > 128
         OR p_payload_artifact ->> 'mediaType' <> v_db_media THEN
        PERFORM core.fail_closed('validation_failed', 'payload artifact');
      END IF;
    END IF;
    v_artifact_media := v_db_media;
    v_fingerprint_artifact := jsonb_build_object(
      'artifactId', v_artifact_id,
      'sha256', p_payload_artifact ->> 'sha256',
      'byteLength', v_artifact_bytes,
      'mediaType', v_artifact_media
    );
  END IF;

  FOR v_link IN SELECT value FROM jsonb_array_elements(p_object_links) LOOP
    IF jsonb_typeof(v_link) <> 'object' THEN
      PERFORM core.fail_closed('validation_failed', 'object link shape');
    END IF;
    v_link_keys := ARRAY(SELECT jsonb_object_keys(v_link));
    IF v_link_keys IS NULL OR array_length(v_link_keys, 1) <> 2
       OR NOT (v_link_keys @> ARRAY['objectId', 'roleName']
               AND v_link_keys <@ ARRAY['objectId', 'roleName']) THEN
      PERFORM core.fail_closed('validation_failed', 'object link shape');
    END IF;
    BEGIN
      v_object_id := (v_link ->> 'objectId')::uuid;
    EXCEPTION WHEN OTHERS THEN
      PERFORM core.fail_closed('validation_failed', 'objectId');
    END;
    v_role := v_link ->> 'roleName';
    IF v_role IS NULL OR v_role !~ '^[a-z][a-z0-9_]{0,62}$' THEN
      PERFORM core.fail_closed('validation_failed', 'roleName');
    END IF;
    v_link_key := v_object_id::text || ':' || v_role;
    IF v_link_key = ANY(v_seen_links) THEN
      PERFORM core.fail_closed('validation_failed', 'duplicate object link');
    END IF;
    v_seen_links := array_append(v_seen_links, v_link_key);
  END LOOP;

  FOR v_membership IN SELECT value FROM jsonb_array_elements(p_stream_memberships) LOOP
    IF jsonb_typeof(v_membership) <> 'object' THEN
      PERFORM core.fail_closed('validation_failed', 'stream membership shape');
    END IF;
    v_membership_keys := ARRAY(SELECT jsonb_object_keys(v_membership));
    IF v_membership_keys IS NULL OR array_length(v_membership_keys, 1) <> 2
       OR NOT (v_membership_keys @> ARRAY['streamId', 'streamKey']
               AND v_membership_keys <@ ARRAY['streamId', 'streamKey']) THEN
      PERFORM core.fail_closed('validation_failed', 'stream membership shape');
    END IF;
    BEGIN
      v_stream_id := (v_membership ->> 'streamId')::uuid;
    EXCEPTION WHEN OTHERS THEN
      PERFORM core.fail_closed('validation_failed', 'streamId');
    END;
    v_stream_key := v_membership ->> 'streamKey';
    IF v_stream_key IS NULL OR char_length(v_stream_key) > 256 OR btrim(v_stream_key) = '' THEN
      PERFORM core.fail_closed('validation_failed', 'streamKey');
    END IF;
    IF v_stream_id::text = ANY(v_seen_stream_ids) OR v_stream_key = ANY(v_seen_stream_keys) THEN
      PERFORM core.fail_closed('validation_failed', 'duplicate stream');
    END IF;
    v_seen_stream_ids := array_append(v_seen_stream_ids, v_stream_id::text);
    v_seen_stream_keys := array_append(v_seen_stream_keys, v_stream_key);
  END LOOP;

  v_fingerprint := core.event_append_fingerprint(
    p_tenant_id, p_type_key, p_type_version, p_payload, p_object_links, p_stream_memberships,
    p_classification, p_classification_registry_version, p_retention_registry_version,
    p_retention_profile_version, v_fingerprint_artifact, p_causation_id, p_occurred_at
  );

  PERFORM core.lock_event_identity(p_tenant_id, 'idempotency', p_idempotency_key);
  PERFORM core.lock_event_identity(p_tenant_id, 'source', p_source_identity);

  IF p_idempotency_key IS NOT NULL THEN
    SELECT event_id, record_hash, append_fingerprint
      INTO v_idem_event_id, v_idem_hash, v_idem_fingerprint
      FROM core.events
     WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
           = COALESCE(p_tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
       AND idempotency_key = p_idempotency_key;
  END IF;
  IF p_source_identity IS NOT NULL THEN
    SELECT event_id, record_hash, append_fingerprint
      INTO v_source_event_id, v_source_hash, v_source_fingerprint
      FROM core.events
     WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
           = COALESCE(p_tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
       AND source_identity = p_source_identity;
  END IF;
  IF v_idem_event_id IS NOT NULL AND v_source_event_id IS NOT NULL
     AND v_idem_event_id <> v_source_event_id THEN
    PERFORM core.fail_closed('idempotency_conflict', 'identity keys disagree');
  END IF;
  v_replay_event_id := COALESCE(v_idem_event_id, v_source_event_id);
  v_replay_hash := COALESCE(v_idem_hash, v_source_hash);
  v_replay_fingerprint := COALESCE(v_idem_fingerprint, v_source_fingerprint);
  IF v_replay_event_id IS NOT NULL THEN
    IF v_replay_fingerprint IS NULL THEN
      PERFORM core.fail_closed('idempotency_conflict', 'legacy event fingerprint missing');
    END IF;
    IF v_replay_fingerprint <> v_fingerprint THEN
      PERFORM core.fail_closed('idempotency_conflict', 'semantic fingerprint mismatch');
    END IF;
    RETURN jsonb_build_object(
      'eventId', v_replay_event_id,
      'recordHash', encode(v_replay_hash, 'hex'),
      'replayed', true
    );
  END IF;

  SELECT count(*) INTO v_distinct_object_count
    FROM (
      SELECT DISTINCT (link.value ->> 'objectId')::uuid AS object_id
        FROM jsonb_array_elements(p_object_links) AS link(value)
    ) wanted;
  WITH wanted AS (
    SELECT DISTINCT (link.value ->> 'objectId')::uuid AS object_id
      FROM jsonb_array_elements(p_object_links) AS link(value)
  ),
  locked AS (
    SELECT o.object_id
      FROM core.objects o
      JOIN wanted w ON w.object_id = o.object_id
     WHERE o.tenant_id IS NOT DISTINCT FROM p_tenant_id
     ORDER BY o.object_id
     FOR UPDATE
  )
  SELECT count(*) INTO v_locked_objects FROM locked;
  IF v_locked_objects <> v_distinct_object_count THEN
    PERFORM core.fail_closed('not_found', 'object');
  END IF;

  WITH wanted AS (
    SELECT (m.value ->> 'streamId')::uuid AS stream_id,
           m.value ->> 'streamKey' AS stream_key
      FROM jsonb_array_elements(p_stream_memberships) AS m(value)
  ),
  locked AS (
    SELECT es.stream_id
      FROM core.event_streams es
      JOIN wanted w
        ON es.stream_id = w.stream_id
       AND es.stream_key = w.stream_key
     WHERE es.tenant_id IS NOT DISTINCT FROM p_tenant_id
     ORDER BY es.stream_id
     FOR UPDATE
  )
  SELECT count(*) INTO v_locked_streams FROM locked;
  IF v_locked_streams <> v_stream_count THEN
    PERFORM core.fail_closed('not_found', 'stream');
  END IF;

  SELECT correlation_id INTO v_correlation
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  IF v_correlation IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;

  v_record := core.event_record_json(
    p_event_id, p_type_key, p_type_version, p_tenant_id, v_actor, v_actor,
    v_occurred, v_accepted, v_correlation, p_causation_id, p_payload,
    p_idempotency_key, p_source_identity
  );
  v_hash := core.event_record_hash(v_record);

  INSERT INTO core.events (
    tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
    occurred_at, accepted_at, correlation_id, causation_id, payload, record_hash,
    idempotency_key, source_identity, classification, classification_registry_version,
    retention_registry_version, retention_profile_version,
    payload_artifact_id, payload_artifact_sha256, payload_artifact_byte_length,
    payload_artifact_media_type, append_fingerprint
  ) VALUES (
    p_tenant_id, p_event_id, p_type_key, p_type_version, v_actor, v_actor,
    v_occurred, v_accepted, v_correlation, p_causation_id, p_payload,
    v_hash, p_idempotency_key, p_source_identity, p_classification, p_classification_registry_version,
    p_retention_registry_version, p_retention_profile_version,
    v_artifact_id, v_artifact_sha256, v_artifact_bytes, v_artifact_media, v_fingerprint
  );

  PERFORM core.maybe_failpoint('after_attributed_event_insert');

  FOR v_link IN SELECT value FROM jsonb_array_elements(p_object_links) LOOP
    INSERT INTO core.event_objects (tenant_id, event_id, object_id, role_name)
    VALUES (p_tenant_id, p_event_id, (v_link ->> 'objectId')::uuid, v_link ->> 'roleName');
  END LOOP;

  FOR v_stream IN
    SELECT es.stream_id, es.current_hash, es.current_position
      FROM core.event_streams es
      JOIN LATERAL jsonb_array_elements(p_stream_memberships) AS m(value) ON TRUE
     WHERE es.stream_id = (m.value ->> 'streamId')::uuid
       AND es.tenant_id IS NOT DISTINCT FROM p_tenant_id
       AND es.stream_key = m.value ->> 'streamKey'
     ORDER BY es.stream_id
  LOOP
    INSERT INTO core.event_stream_entries (
      tenant_id, stream_id, event_id, position, stream_hash
    ) VALUES (
      p_tenant_id, v_stream.stream_id, p_event_id, v_stream.current_position + 1,
      core.event_stream_hash(v_stream.current_hash, v_hash, v_stream.stream_id, v_stream.current_position + 1)
    );
    UPDATE core.event_streams
       SET current_position = v_stream.current_position + 1,
           current_hash = core.event_stream_hash(
             v_stream.current_hash, v_hash, v_stream.stream_id, v_stream.current_position + 1
           ),
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE stream_id = v_stream.stream_id;
  END LOOP;

  RETURN jsonb_build_object(
    'eventId', p_event_id,
    'recordHash', encode(v_hash, 'hex'),
    'replayed', false
  );
END;
$$;
ALTER FUNCTION core.append_event_attributed(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer,
  jsonb, text, text, uuid, timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_event_attributed(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer,
  jsonb, text, text, uuid, timestamptz
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.append_event_attributed(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer,
  jsonb, text, text, uuid, timestamptz
) TO agentdb_api, agentdb_coordinator;

CREATE UNIQUE INDEX IF NOT EXISTS events_source_identity_attributed_uidx
  ON core.events (
    COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid),
    source_identity
  )
  WHERE source_identity IS NOT NULL
    AND append_fingerprint IS NOT NULL;

UPDATE core.component_versions
   SET version = '000069__event_multi_attribution',
       recorded_at = now()
 WHERE component = 'schema';
