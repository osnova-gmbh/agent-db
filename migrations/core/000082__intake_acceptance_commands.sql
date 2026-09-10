-- WS2-T03: authorized intake acceptance, rejection, and quarantine.

INSERT INTO core.object_types (type_key, display_name)
VALUES ('case_intake', 'Case intake')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.object_type_versions (type_key, type_version, contract)
VALUES ('case_intake', 1, '{"version":1,"typeKey":"case_intake"}'::jsonb)
ON CONFLICT (type_key, type_version) DO NOTHING;

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('intake.accepted', 'Case intake accepted'),
  ('intake.rejected', 'Case intake rejected'),
  ('intake.quarantined', 'Case intake quarantined')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key IN ('intake.accepted', 'intake.rejected', 'intake.quarantined')
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE FUNCTION core.ensure_case_intake_event_subject(
  p_tenant_id uuid,
  p_intake_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_workspace uuid;
BEGIN
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = p_tenant_id AND is_default AND lifecycle = 'active';
  IF v_workspace IS NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  PERFORM core.register_resource_object(
    p_tenant_id, p_intake_id, 'case_intake', 1, v_workspace
  );
  INSERT INTO core.event_streams (
    tenant_id, stream_id, stream_key, current_position, current_hash
  ) VALUES (
    p_tenant_id, p_intake_id, 'intake:' || p_intake_id::text,
    0, decode(repeat('00', 32), 'hex')
  )
  ON CONFLICT (stream_id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM core.event_streams
     WHERE tenant_id = p_tenant_id
       AND stream_id = p_intake_id
       AND stream_key = 'intake:' || p_intake_id::text
  ) THEN
    PERFORM core.fail_closed('validation_failed', 'intake stream conflict');
  END IF;
END;
$$;
ALTER FUNCTION core.ensure_case_intake_event_subject(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.ensure_case_intake_event_subject(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.ensure_case_intake_event_subject(uuid, uuid)
  FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.case_intake_json(p_row core.case_intakes)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'intakeId', p_row.intake_id,
    'inboxId', p_row.inbox_id,
    'source', p_row.source,
    'externalEventId', p_row.external_event_id,
    'artifactId', p_row.artifact_id,
    'artifact', jsonb_build_object(
      'sha256', encode(p_row.artifact_sha256, 'hex'),
      'byteLength', p_row.artifact_byte_length,
      'mediaType', p_row.artifact_media_type,
      'classification', p_row.artifact_classification
    ),
    'sourceType', p_row.source_type,
    'sourceMetadata', p_row.source_metadata,
    'fingerprint', CASE
      WHEN p_row.fingerprint IS NULL THEN NULL
      ELSE encode(p_row.fingerprint, 'hex')
    END,
    'lifecycle', p_row.lifecycle,
    'quarantineStatus', p_row.quarantine_status,
    'quarantinedAt', p_row.quarantined_at,
    'quarantineReasonCode', p_row.quarantine_reason_code,
    'version', p_row.version,
    'receivedAt', p_row.received_at,
    'updatedAt', p_row.updated_at
  ));
$$;
ALTER FUNCTION core.case_intake_json(core.case_intakes) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.case_intake_json(core.case_intakes) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.case_intake_json(core.case_intakes)
  FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.lock_case_intake(p_intake_id uuid)
RETURNS core.case_intakes
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.case_intakes%ROWTYPE;
BEGIN
  SELECT * INTO v_row
    FROM core.case_intakes
   WHERE tenant_id = core.current_tenant_id() AND intake_id = p_intake_id
   FOR UPDATE;
  IF v_row.intake_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case intake');
  END IF;
  RETURN v_row;
END;
$$;
ALTER FUNCTION core.lock_case_intake(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_case_intake(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.lock_case_intake(uuid) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_case_intake_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_intake_id uuid,
  p_artifact_id uuid,
  p_classification text,
  p_idempotency_key text,
  p_source_identity text
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_audit uuid;
BEGIN
  PERFORM core.ensure_case_intake_event_subject(p_tenant_id, p_intake_id);
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  RETURN core.append_event_attributed(
    p_tenant_id,
    p_event_id,
    p_type_key,
    1,
    p_payload,
    jsonb_build_array(
      jsonb_build_object('objectId', p_intake_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_artifact_id, 'roleName', 'evidence')
    ),
    jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object(
        'streamId', p_intake_id, 'streamKey', 'intake:' || p_intake_id::text
      )
    ),
    p_classification,
    1, 1, 1,
    NULL,
    p_idempotency_key,
    p_source_identity,
    NULL,
    NULL
  );
END;
$$;
ALTER FUNCTION core.append_case_intake_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_case_intake_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_case_intake_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text, text
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_accept_case_intake(
  p_intake_id uuid,
  p_inbox_id uuid,
  p_source text,
  p_external_event_id text,
  p_artifact_id uuid,
  p_artifact_sha256 text,
  p_artifact_byte_length bigint,
  p_artifact_media_type text,
  p_artifact_classification text,
  p_source_type text,
  p_source_metadata jsonb,
  p_fingerprint text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_replay jsonb;
  v_digest bytea;
  v_fingerprint bytea;
  v_row core.case_intakes%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'intakes.accept', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;

  IF p_source IS NULL OR btrim(p_source) = ''
     OR p_external_event_id IS NULL OR btrim(p_external_event_id) = ''
     OR p_source_type IS NULL
     OR p_source_type !~ '^[a-z][a-z0-9._]{1,63}$'
     OR p_source_metadata IS NULL
     OR jsonb_typeof(p_source_metadata) <> 'object'
     OR p_artifact_media_type IS NULL
     OR btrim(p_artifact_media_type) = ''
     OR p_artifact_classification NOT IN ('public', 'internal', 'confidential', 'restricted')
     OR p_artifact_byte_length < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'case intake');
  END IF;
  v_digest := core.require_sha256(p_artifact_sha256);
  IF p_fingerprint IS NOT NULL THEN
    v_fingerprint := core.require_sha256(p_fingerprint);
  END IF;
  PERFORM core.lock_finalized_artifact(v_tenant, p_artifact_id, v_digest);
  IF NOT EXISTS (
    SELECT 1 FROM core.artifacts
     WHERE tenant_id = v_tenant
       AND artifact_id = p_artifact_id
       AND sha256 = v_digest
       AND byte_length = p_artifact_byte_length
       AND media_type = btrim(p_artifact_media_type)
       AND classification = p_artifact_classification
  ) THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  IF p_inbox_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM core.inbox_messages
     WHERE tenant_id = v_tenant
       AND inbox_id = p_inbox_id
       AND source = btrim(p_source)
       AND message_key = btrim(p_external_event_id)
  ) THEN
    PERFORM core.fail_closed('not_found', 'inbox');
  END IF;

  INSERT INTO core.case_intakes (
    tenant_id, intake_id, inbox_id, source, external_event_id,
    artifact_id, artifact_sha256, artifact_byte_length, artifact_media_type,
    artifact_classification, source_type, source_metadata, fingerprint
  ) VALUES (
    v_tenant, p_intake_id, p_inbox_id, btrim(p_source), btrim(p_external_event_id),
    p_artifact_id, v_digest, p_artifact_byte_length, btrim(p_artifact_media_type),
    p_artifact_classification, p_source_type, p_source_metadata, v_fingerprint
  )
  ON CONFLICT (tenant_id, source, external_event_id) DO NOTHING;

  SELECT * INTO v_row
    FROM core.case_intakes
   WHERE tenant_id = v_tenant
     AND source = btrim(p_source)
     AND external_event_id = btrim(p_external_event_id)
   FOR UPDATE;
  IF v_row.intake_id IS NULL
     OR v_row.inbox_id IS DISTINCT FROM p_inbox_id
     OR v_row.artifact_id IS DISTINCT FROM p_artifact_id
     OR v_row.artifact_sha256 IS DISTINCT FROM v_digest
     OR v_row.artifact_byte_length IS DISTINCT FROM p_artifact_byte_length
     OR v_row.artifact_media_type IS DISTINCT FROM btrim(p_artifact_media_type)
     OR v_row.artifact_classification IS DISTINCT FROM p_artifact_classification
     OR v_row.source_type IS DISTINCT FROM p_source_type
     OR v_row.source_metadata IS DISTINCT FROM p_source_metadata
     OR v_row.fingerprint IS DISTINCT FROM v_fingerprint THEN
    PERFORM core.fail_closed('idempotency_conflict', 'intake receipt conflict');
  END IF;

  PERFORM core.append_case_intake_event(
    v_tenant,
    gen_random_uuid(),
    'intake.accepted',
    jsonb_build_object(
      'intakeId', v_row.intake_id,
      'source', v_row.source,
      'externalEventId', v_row.external_event_id,
      'artifactId', v_row.artifact_id
    ),
    v_row.intake_id,
    v_row.artifact_id,
    v_row.artifact_classification,
    p_idempotency_key || ':event',
    'intake:' || v_row.intake_id::text || ':accepted'
  );
  PERFORM core.maybe_failpoint('after_intake_accept_event');
  v_result := core.case_intake_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'intakes.accept', p_idempotency_key,
    201, v_result, 'case_intake', v_row.intake_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_accept_case_intake(
  uuid, uuid, text, text, uuid, text, bigint, text, text, text, jsonb, text, text, bytea
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_case_intake(
  uuid, uuid, text, text, uuid, text, bigint, text, text, text, jsonb, text, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_case_intake(
  uuid, uuid, text, text, uuid, text, bigint, text, text, text, jsonb, text, text, bytea
) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.transition_case_intake(
  p_operation text,
  p_event_type text,
  p_intake_id uuid,
  p_expected_version bigint,
  p_reason_code text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_replay jsonb;
  v_row core.case_intakes%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, p_operation, p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_row := core.lock_case_intake(p_intake_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case intake version');
  END IF;
  IF p_operation = 'intakes.reject' THEN
    IF v_row.lifecycle <> 'rejected' THEN
      IF v_row.lifecycle NOT IN ('accepted', 'normalizing', 'resolving')
         OR v_row.quarantine_status = 'quarantined' THEN
        PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
      END IF;
      UPDATE core.case_intakes
         SET lifecycle = 'rejected',
             version = version + 1,
             updated_at = clock_timestamp()
       WHERE tenant_id = v_tenant AND intake_id = p_intake_id
       RETURNING * INTO v_row;
    END IF;
  ELSIF p_operation = 'intakes.quarantine' THEN
    IF p_reason_code IS NULL
       OR char_length(btrim(p_reason_code)) NOT BETWEEN 1 AND 128 THEN
      PERFORM core.fail_closed('validation_failed', 'quarantine reason');
    END IF;
    IF v_row.quarantine_status = 'quarantined' THEN
      IF v_row.quarantine_reason_code IS DISTINCT FROM btrim(p_reason_code) THEN
        PERFORM core.fail_closed('idempotency_conflict', 'quarantine reason');
      END IF;
    ELSE
      IF v_row.lifecycle NOT IN ('accepted', 'normalizing', 'resolving') THEN
        PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
      END IF;
      UPDATE core.case_intakes
         SET quarantine_status = 'quarantined',
             quarantined_at = clock_timestamp(),
             quarantine_reason_code = btrim(p_reason_code),
             version = version + 1,
             updated_at = clock_timestamp()
       WHERE tenant_id = v_tenant AND intake_id = p_intake_id
       RETURNING * INTO v_row;
    END IF;
  ELSE
    PERFORM core.fail_closed('validation_failed', 'intake transition');
  END IF;
  PERFORM core.append_case_intake_event(
    v_tenant,
    gen_random_uuid(),
    p_event_type,
    jsonb_strip_nulls(jsonb_build_object(
      'intakeId', v_row.intake_id,
      'lifecycle', v_row.lifecycle,
      'quarantineStatus', v_row.quarantine_status,
      'reasonCode', p_reason_code
    )),
    v_row.intake_id,
    v_row.artifact_id,
    v_row.artifact_classification,
    p_idempotency_key || ':event',
    'intake:' || v_row.intake_id::text || ':' || p_event_type
  );
  v_result := core.case_intake_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, p_operation, p_idempotency_key,
    200, v_result, 'case_intake', v_row.intake_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.transition_case_intake(text, text, uuid, bigint, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.transition_case_intake(
  text, text, uuid, bigint, text, text, bytea
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.transition_case_intake(
  text, text, uuid, bigint, text, text, bytea
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_reject_case_intake(
  p_intake_id uuid,
  p_expected_version bigint,
  p_reason_code text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  RETURN core.transition_case_intake(
    'intakes.reject', 'intake.rejected', p_intake_id, p_expected_version,
    p_reason_code, p_idempotency_key, p_request_hash
  );
END;
$$;
ALTER FUNCTION core.cmd_reject_case_intake(uuid, bigint, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_reject_case_intake(uuid, bigint, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_reject_case_intake(uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_quarantine_case_intake(
  p_intake_id uuid,
  p_expected_version bigint,
  p_reason_code text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  RETURN core.transition_case_intake(
    'intakes.quarantine', 'intake.quarantined', p_intake_id, p_expected_version,
    p_reason_code, p_idempotency_key, p_request_hash
  );
END;
$$;
ALTER FUNCTION core.cmd_quarantine_case_intake(uuid, bigint, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_quarantine_case_intake(uuid, bigint, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_quarantine_case_intake(uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000082__intake_acceptance_commands',
       recorded_at = now()
 WHERE component = 'schema';
