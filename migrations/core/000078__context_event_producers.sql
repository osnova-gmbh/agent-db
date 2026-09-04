-- WS1-T05: migrate artifact, context, and action event producers to append_event_attributed.

INSERT INTO core.object_types (type_key, display_name) VALUES
  ('artifact_upload', 'Artifact upload'),
  ('compiled_context_snapshot', 'Compiled context snapshot')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.object_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.object_types
 WHERE type_key IN ('artifact_upload', 'compiled_context_snapshot')
   AND NOT EXISTS (
     SELECT 1 FROM core.object_type_versions v
      WHERE v.type_key = core.object_types.type_key AND v.type_version = 1
   );

CREATE FUNCTION core.register_resource_object(
  p_tenant_id uuid,
  p_object_id uuid,
  p_type_key text,
  p_type_version integer DEFAULT 1,
  p_workspace_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE v_existing core.objects%ROWTYPE;
BEGIN
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES (p_tenant_id, p_object_id, p_type_key, p_type_version, p_workspace_id)
  ON CONFLICT (tenant_id, object_id) DO NOTHING;
  SELECT * INTO v_existing FROM core.objects
   WHERE tenant_id = p_tenant_id AND object_id = p_object_id;
  IF v_existing.object_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'object');
  END IF;
  IF v_existing.type_key <> p_type_key OR v_existing.type_version <> p_type_version THEN
    PERFORM core.fail_closed('validation_failed', 'object type conflict');
  END IF;
  IF v_existing.workspace_id IS DISTINCT FROM p_workspace_id THEN
    PERFORM core.fail_closed('validation_failed', 'object workspace conflict');
  END IF;
END;
$$;
ALTER FUNCTION core.register_resource_object(uuid, uuid, text, integer, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.register_resource_object(uuid, uuid, text, integer, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.register_resource_object(uuid, uuid, text, integer, uuid)
  FROM agentdb_api, agentdb_coordinator;

DO $$
DECLARE v_row record;
BEGIN
  FOR v_row IN SELECT tenant_id, upload_id FROM core.artifact_uploads LOOP
    IF EXISTS (
      SELECT 1 FROM core.objects o
       WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.upload_id
         AND (o.type_key <> 'artifact_upload' OR o.type_version <> 1)
    ) THEN
      RAISE EXCEPTION 'backfill conflict: artifact_upload %', v_row.upload_id;
    END IF;
    INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
    SELECT v_row.tenant_id, v_row.upload_id, 'artifact_upload', 1, NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM core.objects o
        WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.upload_id
     );
  END LOOP;
  FOR v_row IN SELECT tenant_id, artifact_id FROM core.artifacts LOOP
    IF EXISTS (
      SELECT 1 FROM core.objects o
       WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.artifact_id
         AND (o.type_key <> 'artifact' OR o.type_version <> 1)
    ) THEN
      RAISE EXCEPTION 'backfill conflict: artifact %', v_row.artifact_id;
    END IF;
    INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
    SELECT v_row.tenant_id, v_row.artifact_id, 'artifact', 1, NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM core.objects o
        WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.artifact_id
     );
  END LOOP;
  FOR v_row IN SELECT DISTINCT tenant_id, item_id FROM core.context_items LOOP
    IF EXISTS (
      SELECT 1 FROM core.objects o
       WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.item_id
         AND (o.type_key <> 'context_item' OR o.type_version <> 1)
    ) THEN
      RAISE EXCEPTION 'backfill conflict: context_item %', v_row.item_id;
    END IF;
    INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
    SELECT v_row.tenant_id, v_row.item_id, 'context_item', 1, NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM core.objects o
        WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.item_id
     );
  END LOOP;
  FOR v_row IN SELECT tenant_id, manifest_id FROM core.context_manifests LOOP
    IF EXISTS (
      SELECT 1 FROM core.objects o
       WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.manifest_id
         AND (o.type_key <> 'context_manifest' OR o.type_version <> 1)
    ) THEN
      RAISE EXCEPTION 'backfill conflict: context_manifest %', v_row.manifest_id;
    END IF;
    INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
    SELECT v_row.tenant_id, v_row.manifest_id, 'context_manifest', 1, NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM core.objects o
        WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.manifest_id
     );
  END LOOP;
  FOR v_row IN SELECT tenant_id, snapshot_id FROM core.compiled_context_snapshots LOOP
    IF EXISTS (
      SELECT 1 FROM core.objects o
       WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.snapshot_id
         AND (o.type_key <> 'compiled_context_snapshot' OR o.type_version <> 1)
    ) THEN
      RAISE EXCEPTION 'backfill conflict: compiled_context_snapshot %', v_row.snapshot_id;
    END IF;
    INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
    SELECT v_row.tenant_id, v_row.snapshot_id, 'compiled_context_snapshot', 1, NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM core.objects o
        WHERE o.tenant_id = v_row.tenant_id AND o.object_id = v_row.snapshot_id
     );
  END LOOP;
END $$;

CREATE FUNCTION core.append_tenant_audit_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_object_links jsonb,
  p_classification text DEFAULT 'internal',
  p_classification_registry_version integer DEFAULT 1,
  p_payload_artifact jsonb DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE v_audit uuid;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  PERFORM core.append_event_attributed_internal(
    p_tenant_id, p_event_id, p_type_key, 1, p_payload, p_object_links,
    jsonb_build_array(jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit')),
    p_classification, p_classification_registry_version, 1, 1,
    p_payload_artifact, p_idempotency_key, p_source_identity, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_tenant_audit_attributed_event(
  uuid, uuid, text, jsonb, jsonb, text, integer, jsonb, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_tenant_audit_attributed_event(
  uuid, uuid, text, jsonb, jsonb, text, integer, jsonb, text, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_tenant_audit_attributed_event(
  uuid, uuid, text, jsonb, jsonb, text, integer, jsonb, text, text, uuid
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_action_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_action_id uuid,
  p_extra_links jsonb DEFAULT '[]'::jsonb,
  p_classification text DEFAULT 'internal',
  p_classification_registry_version integer DEFAULT 1,
  p_payload_artifact jsonb DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_audit uuid;
  v_links jsonb;
  v_streams jsonb;
  v_payload jsonb;
  v_case_id uuid;
BEGIN
  SELECT * INTO v_action FROM core.actions
   WHERE tenant_id = p_tenant_id AND action_id = p_action_id;
  IF v_action.action_id IS NULL THEN PERFORM core.fail_closed('not_found', 'action'); END IF;
  v_payload := p_payload;
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  v_links := jsonb_build_array(jsonb_build_object('objectId', p_action_id, 'roleName', 'subject'));
  IF p_extra_links IS NOT NULL AND jsonb_typeof(p_extra_links) = 'array' THEN
    v_links := v_links || p_extra_links;
  END IF;
  v_streams := jsonb_build_array(
    jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit')
  );
  v_case_id := v_action.case_id;
  IF v_action.execution_id IS NOT NULL THEN
    SELECT w.* INTO v_work
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = e.tenant_id AND w.work_item_id = e.work_item_id
     WHERE e.tenant_id = p_tenant_id AND e.execution_id = v_action.execution_id;
    IF v_work.work_item_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'execution');
    END IF;
    IF v_action.case_id IS NOT NULL THEN
      IF v_work.case_id IS NULL OR v_work.case_id IS DISTINCT FROM v_action.case_id THEN
        PERFORM core.fail_closed('validation_failed', 'case mismatch');
      END IF;
    ELSIF v_work.case_id IS NOT NULL THEN
      v_case_id := v_work.case_id;
    END IF;
    v_payload := v_payload || jsonb_build_object(
      'executionId', v_action.execution_id,
      'workItemId', v_work.work_item_id
    );
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object(
        'streamId', v_action.execution_id,
        'streamKey', 'execution:' || v_action.execution_id::text
      )
    );
    IF v_work.parent_shape IN ('run', 'run_plus_task') AND v_work.run_id IS NOT NULL THEN
      v_links := v_links || jsonb_build_array(
        jsonb_build_object('objectId', v_work.run_id, 'roleName', 'run')
      );
      v_streams := v_streams || jsonb_build_array(
        jsonb_build_object('streamId', v_work.run_id, 'streamKey', 'run:' || v_work.run_id::text)
      );
    END IF;
    IF v_work.parent_shape IN ('task', 'run_plus_task') AND v_work.task_id IS NOT NULL THEN
      v_links := v_links || jsonb_build_array(
        jsonb_build_object('objectId', v_work.task_id, 'roleName', 'task')
      );
      v_streams := v_streams || jsonb_build_array(
        jsonb_build_object('streamId', v_work.task_id, 'streamKey', 'task:' || v_work.task_id::text)
      );
    END IF;
  END IF;
  IF v_case_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_links) l
       WHERE (l.value ->> 'objectId')::uuid = v_case_id
    ) THEN
      v_links := v_links || jsonb_build_array(
        jsonb_build_object('objectId', v_case_id, 'roleName', 'context')
      );
    END IF;
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object('streamId', v_case_id, 'streamKey', 'case:' || v_case_id::text)
    );
  END IF;
  PERFORM core.append_event_attributed_internal(
    p_tenant_id, p_event_id, p_type_key, 1, v_payload, v_links, v_streams,
    p_classification, p_classification_registry_version, 1, 1,
    p_payload_artifact, p_idempotency_key, p_source_identity, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_action_attributed_event(
  uuid, uuid, text, jsonb, uuid, jsonb, text, integer, jsonb, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_action_attributed_event(
  uuid, uuid, text, jsonb, uuid, jsonb, text, integer, jsonb, text, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_action_attributed_event(
  uuid, uuid, text, jsonb, uuid, jsonb, text, integer, jsonb, text, text, uuid
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_compiled_snapshot_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_payload jsonb,
  p_snapshot_id uuid,
  p_manifest_id uuid,
  p_case_id uuid,
  p_execution_id uuid,
  p_payload_artifact jsonb,
  p_classification text,
  p_classification_registry_version integer,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_work core.work_items%ROWTYPE;
  v_audit uuid;
  v_links jsonb;
  v_streams jsonb;
  v_payload jsonb;
  v_case_id uuid;
BEGIN
  v_payload := p_payload;
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  v_links := jsonb_build_array(
    jsonb_build_object('objectId', p_snapshot_id, 'roleName', 'subject'),
    jsonb_build_object('objectId', p_manifest_id, 'roleName', 'context')
  );
  v_streams := jsonb_build_array(
    jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit')
  );
  v_case_id := p_case_id;
  IF p_execution_id IS NOT NULL THEN
    SELECT w.* INTO v_work
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = e.tenant_id AND w.work_item_id = e.work_item_id
     WHERE e.tenant_id = p_tenant_id AND e.execution_id = p_execution_id;
    IF v_work.work_item_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'execution');
    END IF;
    v_payload := v_payload || jsonb_build_object(
      'executionId', p_execution_id,
      'workItemId', v_work.work_item_id
    );
    IF v_case_id IS NULL AND v_work.case_id IS NOT NULL THEN
      v_case_id := v_work.case_id;
    END IF;
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object('streamId', p_execution_id, 'streamKey', 'execution:' || p_execution_id::text)
    );
    IF v_work.parent_shape IN ('run', 'run_plus_task') AND v_work.run_id IS NOT NULL THEN
      v_links := v_links || jsonb_build_array(
        jsonb_build_object('objectId', v_work.run_id, 'roleName', 'run')
      );
      v_streams := v_streams || jsonb_build_array(
        jsonb_build_object('streamId', v_work.run_id, 'streamKey', 'run:' || v_work.run_id::text)
      );
    END IF;
    IF v_work.parent_shape IN ('task', 'run_plus_task') AND v_work.task_id IS NOT NULL THEN
      v_links := v_links || jsonb_build_array(
        jsonb_build_object('objectId', v_work.task_id, 'roleName', 'task')
      );
      v_streams := v_streams || jsonb_build_array(
        jsonb_build_object('streamId', v_work.task_id, 'streamKey', 'task:' || v_work.task_id::text)
      );
    END IF;
  END IF;
  IF v_case_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_links) l
       WHERE (l.value ->> 'objectId')::uuid = v_case_id
    ) THEN
      v_links := v_links || jsonb_build_array(
        jsonb_build_object('objectId', v_case_id, 'roleName', 'context')
      );
    END IF;
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object('streamId', v_case_id, 'streamKey', 'case:' || v_case_id::text)
    );
  END IF;
  PERFORM core.append_event_attributed_internal(
    p_tenant_id, p_event_id, 'context.snapshot.compiled', 1, v_payload, v_links, v_streams,
    p_classification, p_classification_registry_version, 1, 1,
    p_payload_artifact, p_idempotency_key, p_source_identity, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_compiled_snapshot_attributed_event(
  uuid, uuid, jsonb, uuid, uuid, uuid, uuid, jsonb, text, integer, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_compiled_snapshot_attributed_event(
  uuid, uuid, jsonb, uuid, uuid, uuid, uuid, jsonb, text, integer, text, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_compiled_snapshot_attributed_event(
  uuid, uuid, jsonb, uuid, uuid, uuid, uuid, jsonb, text, integer, text, text, uuid
) FROM agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.append_event_attributed_internal(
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
BEGIN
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
    -- 000072 finalized-payload deferral: lock finalized artifact before identity/object/stream
    -- guards; canonical global guard retained in this slot (000078).
    -- Lock order: finalized artifact, then identity keys, then objects, then streams.
    v_artifact_id := core.lock_finalized_artifact(p_tenant_id, v_artifact_id, v_artifact_sha256);
    SELECT a.sha256, a.byte_length, a.media_type
      INTO v_db_sha, v_db_bytes, v_db_media
      FROM core.artifacts a
     WHERE a.tenant_id = p_tenant_id AND a.artifact_id = v_artifact_id;
    IF v_db_bytes <> v_artifact_bytes THEN
      PERFORM core.fail_closed('validation_failed', 'payload artifact');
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
ALTER FUNCTION core.append_event_attributed_internal(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer,
  jsonb, text, text, uuid, timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_event_attributed_internal(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer,
  jsonb, text, text, uuid, timestamptz
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_event_attributed_internal(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, text, integer, integer, integer,
  jsonb, text, text, uuid, timestamptz
) FROM agentdb_api, agentdb_coordinator;

-- Public entry retains recovery guard; producer commands delegate to owner-only internal.
CREATE OR REPLACE FUNCTION core.append_event_attributed(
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
BEGIN
  PERFORM core.require_recovery_active();
  RETURN core.append_event_attributed_internal(
    p_tenant_id, p_event_id, p_type_key, p_type_version, p_payload, p_object_links,
    p_stream_memberships, p_classification, p_classification_registry_version,
    p_retention_registry_version, p_retention_profile_version, p_payload_artifact,
    p_idempotency_key, p_source_identity, p_causation_id, p_occurred_at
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

CREATE OR REPLACE FUNCTION core.cmd_allocate_artifact_upload(
  p_upload_id uuid,
  p_media_type text,
  p_classification text,
  p_sha256 text,
  p_byte_length bigint,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_digest bytea;
  v_handle text;
  v_generation integer := 1;
  v_prior core.artifact_uploads%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  v_digest := CASE WHEN p_sha256 IS NULL OR btrim(p_sha256) = '' THEN NULL ELSE core.require_sha256(p_sha256) END;
  IF v_digest IS NOT NULL THEN
    SELECT u.* INTO v_prior
      FROM core.artifact_uploads u
     WHERE u.tenant_id = v_tenant
       AND u.upload_id = (
         SELECT p.upload_id
           FROM core.artifact_uploads p
          WHERE p.tenant_id = v_tenant
            AND p.sha256 = v_digest
            AND p.lifecycle = 'allocated'
          ORDER BY p.generation DESC
          LIMIT 1
       )
     FOR UPDATE;
    IF v_prior.upload_id IS NOT NULL THEN
      v_generation := v_prior.generation + 1;
      UPDATE core.artifact_uploads
         SET lifecycle = 'replaced', replaced_by_upload_id = p_upload_id
       WHERE tenant_id = v_tenant AND upload_id = v_prior.upload_id;
      PERFORM core.append_tenant_audit_attributed_event(
        v_tenant, gen_random_uuid(), 'artifact.upload.replaced',
        jsonb_build_object(
          'uploadId', v_prior.upload_id, 'replacedByUploadId', p_upload_id,
          'generation', v_prior.generation
        ),
        jsonb_build_array(jsonb_build_object('objectId', v_prior.upload_id, 'roleName', 'subject')),
        'internal', 1, NULL, NULL,
        'artifact:upload:replaced:' || v_prior.upload_id::text, NULL
      );
    END IF;
  END IF;
  v_handle := 't/' || v_tenant::text || '/u/' || p_upload_id::text || '/g/' || v_generation::text;
  INSERT INTO core.artifact_uploads (
    tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
    classification_registry_version, generation, lifecycle, expires_at
  ) VALUES (
    v_tenant, p_upload_id, v_handle, v_digest, p_byte_length, btrim(p_media_type), p_classification,
    1, v_generation, 'allocated', core.now() + interval '15 minutes'
  );
  PERFORM core.register_resource_object(v_tenant, p_upload_id, 'artifact_upload', 1, NULL);
  PERFORM core.append_tenant_audit_attributed_event(
    v_tenant, gen_random_uuid(), 'artifact.upload.allocated',
    jsonb_build_object(
      'uploadId', p_upload_id, 'generation', v_generation, 'sha256', p_sha256,
      'byteLength', p_byte_length
    ),
    jsonb_build_array(jsonb_build_object('objectId', p_upload_id, 'roleName', 'subject')),
    p_classification, 1, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'uploadId', p_upload_id, 'handle', v_handle, 'generation', v_generation,
    'expiresAt', (core.now() + interval '15 minutes')
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, 201, v_result, 'upload', p_upload_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_finalize_artifact_upload(
  p_upload_id uuid,
  p_artifact_id uuid,
  p_sha256 text,
  p_byte_length bigint,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_upload core.artifact_uploads%ROWTYPE;
  v_digest bytea;
  v_result jsonb;
  v_payload_art jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_upload FROM core.artifact_uploads
   WHERE tenant_id = v_tenant AND upload_id = p_upload_id FOR UPDATE;
  IF v_upload.upload_id IS NULL THEN PERFORM core.fail_closed('not_found', 'upload'); END IF;
  IF v_upload.lifecycle <> 'allocated' OR v_upload.expires_at <= core.now() THEN
    IF v_upload.lifecycle = 'allocated' AND v_upload.expires_at <= core.now() THEN
      UPDATE core.artifact_uploads SET lifecycle = 'expired'
       WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
    END IF;
    PERFORM core.fail_closed('invalid_transition', v_upload.lifecycle);
  END IF;
  IF p_byte_length IS NULL OR p_byte_length < 0 THEN PERFORM core.fail_closed('validation_failed', 'byte_length'); END IF;
  v_digest := core.require_sha256(p_sha256);
  IF v_upload.sha256 IS NOT NULL AND v_upload.sha256 IS DISTINCT FROM v_digest THEN
    PERFORM core.fail_closed('validation_failed', 'sha256 mismatch');
  END IF;
  IF v_upload.byte_length IS NOT NULL AND v_upload.byte_length IS DISTINCT FROM p_byte_length THEN
    PERFORM core.fail_closed('validation_failed', 'byte_length mismatch');
  END IF;
  IF v_upload.handle IS NULL OR btrim(v_upload.handle) = '' THEN PERFORM core.fail_closed('validation_failed', 'handle'); END IF;
  INSERT INTO core.artifacts (
    tenant_id, artifact_id, sha256, byte_length, media_type, classification,
    storage_uri, classification_registry_version, created_by
  ) VALUES (
    v_tenant, p_artifact_id, v_digest, p_byte_length, v_upload.media_type, v_upload.classification,
    v_upload.handle, v_upload.classification_registry_version, v_actor
  );
  UPDATE core.artifact_uploads
     SET lifecycle = 'finalized', artifact_id = p_artifact_id, sha256 = v_digest,
         byte_length = p_byte_length, finalized_at = core.now()
   WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
  PERFORM core.register_resource_object(v_tenant, p_artifact_id, 'artifact', 1, NULL);
  v_payload_art := jsonb_build_object(
    'artifactId', p_artifact_id, 'sha256', p_sha256, 'byteLength', p_byte_length,
    'mediaType', v_upload.media_type
  );
  PERFORM core.append_tenant_audit_attributed_event(
    v_tenant, gen_random_uuid(), 'artifact.finalized',
    jsonb_build_object(
      'artifactId', p_artifact_id, 'uploadId', p_upload_id,
      'sha256', p_sha256, 'byteLength', p_byte_length, 'generation', v_upload.generation
    ),
    jsonb_build_array(
      jsonb_build_object('objectId', p_artifact_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_upload_id, 'roleName', 'upload')
    ),
    v_upload.classification, v_upload.classification_registry_version, v_payload_art,
    p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'artifactId', p_artifact_id, 'sha256', p_sha256, 'byteLength', p_byte_length,
    'mediaType', v_upload.media_type, 'classification', v_upload.classification,
    'handle', v_upload.handle, 'classificationRegistryVersion', v_upload.classification_registry_version
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, 200, v_result, 'artifact', p_artifact_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_claim_orphan_artifacts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claims jsonb := '[]'::jsonb;
  v_upload core.artifact_uploads%ROWTYPE;
  v_claim uuid;
  v_audit uuid;
  n integer := 0;
BEGIN
  PERFORM core.adopt_system_context();
  UPDATE core.artifact_uploads
     SET lifecycle = 'expired'
   WHERE lifecycle = 'allocated' AND expires_at <= core.now();
  FOR v_upload IN
    SELECT * FROM core.artifact_uploads
     WHERE lifecycle IN ('expired', 'replaced')
     ORDER BY created_at
     LIMIT GREATEST(COALESCE(p_limit, 20), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    IF EXISTS (
      SELECT 1 FROM core.artifacts a WHERE a.storage_uri = v_upload.handle
    ) OR EXISTS (
      SELECT 1 FROM core.artifact_uploads u
       WHERE u.handle = v_upload.handle AND u.lifecycle IN ('allocated', 'finalized')
         AND u.upload_id IS DISTINCT FROM v_upload.upload_id
    ) THEN
      CONTINUE;
    END IF;
    IF EXISTS (
      SELECT 1 FROM core.artifact_retention_claims c
       WHERE c.tenant_id = v_upload.tenant_id
         AND c.upload_id = v_upload.upload_id
         AND c.generation = v_upload.generation
    ) THEN
      CONTINUE;
    END IF;
    v_claim := gen_random_uuid();
    v_audit := gen_random_uuid();
    INSERT INTO core.artifact_retention_claims (
      tenant_id, claim_id, handle, upload_id, generation, audit_id
    ) VALUES (
      v_upload.tenant_id, v_claim, v_upload.handle, v_upload.upload_id, v_upload.generation, v_audit
    );
    PERFORM core.register_resource_object(
      v_upload.tenant_id, v_upload.upload_id, 'artifact_upload', 1, NULL
    );
    PERFORM core.append_tenant_audit_attributed_event(
      v_upload.tenant_id, gen_random_uuid(), 'artifact.orphan.claimed',
      jsonb_build_object(
        'claimId', v_claim, 'uploadId', v_upload.upload_id, 'generation', v_upload.generation
      ),
      jsonb_build_array(jsonb_build_object('objectId', v_upload.upload_id, 'roleName', 'subject')),
      'internal', 1, NULL, NULL,
      'artifact:orphan:claimed:' || v_upload.upload_id::text || ':' || v_upload.generation::text,
      NULL
    );
    v_claims := v_claims || jsonb_build_array(jsonb_build_object(
      'handle', v_upload.handle, 'retentionClaimId', v_claim, 'auditId', v_audit
    ));
    n := n + 1;
  END LOOP;
  RETURN v_claims;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_create_context_item(
  p_item_id uuid,
  p_authority_class text,
  p_provenance text,
  p_classification text,
  p_purpose text,
  p_slot text,
  p_content text,
  p_artifact_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_version integer := 1;
  v_art_id uuid;
  v_art_class text; v_art_class_version integer := 1;
  v_digest bytea;
  v_bytes bigint;
  v_links jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.items.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_authority_class NOT IN (
    'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'
  ) THEN PERFORM core.fail_closed('validation_failed', 'authority class'); END IF;
  IF p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification'); END IF;
  PERFORM core.require_inline_utf8(p_content);
  IF p_content IS NOT NULL AND p_artifact_id IS NOT NULL THEN PERFORM core.fail_closed('validation_failed', 'content xor artifact'); END IF;
  IF p_content IS NULL AND p_artifact_id IS NULL THEN PERFORM core.fail_closed('validation_failed', 'content or artifact required'); END IF;
  IF p_artifact_id IS NOT NULL THEN
    v_art_id := core.lock_finalized_artifact(v_tenant, p_artifact_id, NULL);
    SELECT sha256, byte_length, classification, classification_registry_version
      INTO v_digest, v_bytes, v_art_class, v_art_class_version
      FROM core.artifacts WHERE tenant_id = v_tenant AND artifact_id = v_art_id;
    IF p_classification IS DISTINCT FROM v_art_class THEN PERFORM core.fail_closed('validation_failed', 'classification'); END IF;
  ELSE
    v_digest := sha256(convert_to(p_content, 'UTF8'));
    v_bytes := octet_length(convert_to(p_content, 'UTF8'));
    v_art_class := p_classification;
  END IF;
  SELECT COALESCE(MAX(item_version), 0) + 1 INTO v_version
    FROM core.context_items WHERE tenant_id = v_tenant AND item_id = p_item_id;
  INSERT INTO core.context_items (
    tenant_id, item_id, item_version, authority_class, slot, provenance, classification,
    classification_registry_version, purpose, content, artifact_id, content_sha256, byte_length
  ) VALUES (
    v_tenant, p_item_id, v_version, p_authority_class, NULLIF(btrim(p_slot), ''),
    btrim(p_provenance), p_classification, v_art_class_version, NULLIF(btrim(p_purpose), ''),
    p_content, p_artifact_id, v_digest, v_bytes
  );
  PERFORM core.register_resource_object(v_tenant, p_item_id, 'context_item', 1, NULL);
  IF p_artifact_id IS NOT NULL THEN
    PERFORM core.register_resource_object(v_tenant, v_art_id, 'artifact', 1, NULL);
  END IF;
  v_links := jsonb_build_array(jsonb_build_object('objectId', p_item_id, 'roleName', 'subject'));
  IF p_artifact_id IS NOT NULL THEN
    v_links := v_links || jsonb_build_array(
      jsonb_build_object('objectId', v_art_id, 'roleName', 'artifact')
    );
  END IF;
  PERFORM core.append_tenant_audit_attributed_event(
    v_tenant, gen_random_uuid(), 'context.item.created',
    jsonb_build_object(
      'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
      'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes
    ),
    v_links, p_classification, v_art_class_version, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
    'classification', p_classification, 'sha256', encode(v_digest, 'hex'),
    'byteLength', v_bytes, 'classificationRegistryVersion', v_art_class_version
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.items.create', p_idempotency_key, 201, v_result, 'context_item', p_item_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_create_context_manifest(
  p_manifest_id uuid,
  p_case_id uuid,
  p_max_classification text,
  p_purpose text,
  p_budget_bytes bigint,
  p_budget_items integer,
  p_budget_tokens integer,
  p_item_ids uuid[],
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_item core.context_items%ROWTYPE;
  v_used_slots text[] := ARRAY[]::text[];
  v_bytes bigint := 0;
  v_count integer := 0;
  v_pos integer := 0;
  v_result jsonb;
  v_items jsonb := '[]'::jsonb;
  v_links jsonb;
  v_streams jsonb;
  v_audit uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.manifests.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_max_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  IF p_case_id IS NOT NULL THEN
    PERFORM core.require_case_participant(p_case_id);
  END IF;
  INSERT INTO core.context_manifests (
    tenant_id, manifest_id, case_id, max_classification, classification_registry_version,
    purpose, budget_bytes, budget_items, budget_tokens
  ) VALUES (
    v_tenant, p_manifest_id, p_case_id, p_max_classification, 1,
    NULLIF(btrim(p_purpose), ''), COALESCE(p_budget_bytes, 65536),
    COALESCE(p_budget_items, 32), COALESCE(p_budget_tokens, 8192)
  );
  FOR v_item IN
    SELECT latest.*
      FROM (
        SELECT DISTINCT ON (i.item_id) i.*
          FROM core.context_items i
         WHERE i.tenant_id = v_tenant
           AND (p_item_ids IS NULL OR i.item_id = ANY (p_item_ids))
           AND core.classification_rank(i.classification)
                 <= core.classification_rank(p_max_classification)
           AND (p_purpose IS NULL OR btrim(p_purpose) = ''
                OR i.purpose IS NULL OR i.purpose = p_purpose)
         ORDER BY i.item_id, i.item_version DESC
      ) latest
     ORDER BY core.authority_rank(latest.authority_class), latest.created_at, latest.item_id
  LOOP
    IF v_item.slot IS NOT NULL AND v_item.slot = ANY (v_used_slots) THEN CONTINUE; END IF;
    IF v_bytes + v_item.byte_length > COALESCE(p_budget_bytes, 65536)
       OR v_count + 1 > COALESCE(p_budget_items, 32) THEN CONTINUE; END IF;
    v_pos := v_pos + 1;
    v_count := v_count + 1;
    v_bytes := v_bytes + v_item.byte_length;
    IF v_item.slot IS NOT NULL THEN v_used_slots := array_append(v_used_slots, v_item.slot); END IF;
    INSERT INTO core.context_manifest_items (
      tenant_id, manifest_id, position, item_id, item_version, authority_class
    ) VALUES (
      v_tenant, p_manifest_id, v_pos, v_item.item_id, v_item.item_version, v_item.authority_class
    );
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'itemId', v_item.item_id, 'itemVersion', v_item.item_version,
      'authorityClass', v_item.authority_class, 'position', v_pos
    ));
  END LOOP;
  PERFORM core.register_resource_object(v_tenant, p_manifest_id, 'context_manifest', 1, NULL);
  v_audit := core.tenant_audit_stream_id(v_tenant);
  v_links := jsonb_build_array(jsonb_build_object('objectId', p_manifest_id, 'roleName', 'subject'));
  v_streams := jsonb_build_array(jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'));
  IF p_case_id IS NOT NULL THEN
    v_links := v_links || jsonb_build_array(jsonb_build_object('objectId', p_case_id, 'roleName', 'context'));
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text)
    );
  END IF;
  PERFORM core.append_event_attributed_internal(
    v_tenant, gen_random_uuid(), 'context.manifest.created', 1,
    jsonb_build_object('manifestId', p_manifest_id, 'itemCount', v_count, 'byteLength', v_bytes),
    v_links, v_streams, p_max_classification, 1, 1, 1,
    NULL, p_idempotency_key, NULL, NULL, NULL
  );
  v_result := jsonb_build_object(
    'manifestId', p_manifest_id, 'maxClassification', p_max_classification,
    'classificationRegistryVersion', 1, 'itemCount', v_count, 'byteLength', v_bytes,
    'items', v_items
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.manifests.create', p_idempotency_key, 201, v_result, 'manifest', p_manifest_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_compile_context_manifest(
  p_manifest_id uuid,
  p_snapshot_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_manifest core.context_manifests%ROWTYPE;
  v_rendered text := '';
  v_line text;
  v_item core.context_items%ROWTYPE;
  v_versions jsonb := '[]'::jsonb;
  v_digest bytea;
  v_bytes bigint;
  v_result jsonb;
  v_links jsonb;
  v_streams jsonb;
  v_audit uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.manifests.compile', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_manifest FROM core.context_manifests
   WHERE tenant_id = v_tenant AND manifest_id = p_manifest_id;
  IF v_manifest.manifest_id IS NULL THEN PERFORM core.fail_closed('not_found', 'manifest'); END IF;
  FOR v_item IN
    SELECT i.*
      FROM core.context_manifest_items m
      JOIN core.context_items i
        ON i.tenant_id = m.tenant_id AND i.item_id = m.item_id AND i.item_version = m.item_version
     WHERE m.tenant_id = v_tenant AND m.manifest_id = p_manifest_id
     ORDER BY core.authority_rank(m.authority_class), m.position
  LOOP
    IF v_item.artifact_id IS NOT NULL THEN
      v_line := v_item.authority_class || E'\n' || v_item.provenance || E'\nartifact:' || encode(v_item.content_sha256, 'hex');
    ELSE
      v_line := v_item.authority_class || E'\n' || v_item.provenance || E'\n' || COALESCE(v_item.content, '');
    END IF;
    IF v_rendered <> '' THEN v_rendered := v_rendered || E'\n\n'; END IF;
    v_rendered := v_rendered || v_line;
    v_versions := v_versions || jsonb_build_array(jsonb_build_object(
      'itemId', v_item.item_id, 'itemVersion', v_item.item_version,
      'authorityClass', v_item.authority_class, 'sha256', encode(v_item.content_sha256, 'hex')
    ));
  END LOOP;
  v_digest := sha256(convert_to(v_rendered, 'UTF8'));
  v_bytes := octet_length(convert_to(v_rendered, 'UTF8'));
  INSERT INTO core.compiled_context_snapshots (
    tenant_id, snapshot_id, manifest_id, rendered_sha256, rendered_byte_length, item_versions
  ) VALUES (
    v_tenant, p_snapshot_id, p_manifest_id, v_digest, v_bytes, v_versions
  );
  PERFORM core.register_resource_object(v_tenant, p_snapshot_id, 'compiled_context_snapshot', 1, NULL);
  v_audit := core.tenant_audit_stream_id(v_tenant);
  v_links := jsonb_build_array(
    jsonb_build_object('objectId', p_snapshot_id, 'roleName', 'subject'),
    jsonb_build_object('objectId', p_manifest_id, 'roleName', 'context')
  );
  v_streams := jsonb_build_array(jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'));
  IF v_manifest.case_id IS NOT NULL THEN
    v_links := v_links || jsonb_build_array(
      jsonb_build_object('objectId', v_manifest.case_id, 'roleName', 'context')
    );
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object('streamId', v_manifest.case_id, 'streamKey', 'case:' || v_manifest.case_id::text)
    );
  END IF;
  PERFORM core.append_event_attributed_internal(
    v_tenant, gen_random_uuid(), 'context.snapshot.compiled', 1,
    jsonb_build_object(
      'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id,
      'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes
    ),
    v_links, v_streams, v_manifest.max_classification, 1, 1, 1,
    NULL, p_idempotency_key, NULL, NULL, NULL
  );
  v_result := jsonb_build_object(
    'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id,
    'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes,
    'canonicalUtf8', v_rendered, 'itemVersions', v_versions
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.manifests.compile', p_idempotency_key, 200, v_result, 'snapshot', p_snapshot_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_record_compiled_context(
  p_manifest_id uuid, p_snapshot_id uuid, p_execution_id uuid, p_rendered_artifact_id uuid,
  p_rendered_sha256 text, p_template_version integer, p_compiler_version integer,
  p_configuration_digest text, p_redaction_policy_version integer, p_redaction_result jsonb,
  p_policy_binding_versions jsonb, p_model_id text, p_tokenizer_id text, p_token_count integer,
  p_item_versions jsonb, p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_manifest core.context_manifests%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_art_id uuid; v_digest bytea; v_config bytea; v_media text; v_class text;
  v_class_version integer; v_bytes bigint; v_result jsonb; v_payload_art jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'context.compiled.record', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_manifest FROM core.context_manifests
   WHERE tenant_id = v_tenant AND manifest_id = p_manifest_id;
  IF v_manifest.manifest_id IS NULL THEN PERFORM core.fail_closed('not_found', 'manifest'); END IF;
  IF p_execution_id IS NOT NULL THEN
    SELECT w.* INTO v_work
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = e.tenant_id AND w.work_item_id = e.work_item_id
     WHERE e.tenant_id = v_tenant AND e.execution_id = p_execution_id;
    IF v_work.work_item_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'execution');
    END IF;
    IF v_manifest.case_id IS NOT NULL THEN
      IF v_work.case_id IS NULL OR v_work.case_id IS DISTINCT FROM v_manifest.case_id THEN
        PERFORM core.fail_closed('validation_failed', 'case mismatch');
      END IF;
    END IF;
  END IF;
  IF p_rendered_artifact_id IS NULL OR p_template_version IS NULL OR p_template_version < 1
     OR p_compiler_version IS NULL OR p_compiler_version < 1
     OR p_redaction_policy_version IS NULL OR p_redaction_policy_version < 1
     OR p_token_count IS NULL OR p_token_count < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'provenance');
  END IF;
  IF p_model_id IS NOT NULL AND char_length(btrim(p_model_id)) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'modelId');
  END IF;
  IF p_tokenizer_id IS NOT NULL AND char_length(btrim(p_tokenizer_id)) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'tokenizerId');
  END IF;
  PERFORM core.assert_compiled_exact_payload(
    p_redaction_result, p_policy_binding_versions, p_item_versions
  );
  v_config := core.require_sha256(p_configuration_digest);
  v_digest := core.require_sha256(p_rendered_sha256);
  v_art_id := core.lock_finalized_artifact(v_tenant, p_rendered_artifact_id, v_digest);
  SELECT media_type, classification, classification_registry_version, byte_length
    INTO v_media, v_class, v_class_version, v_bytes
    FROM core.artifacts WHERE tenant_id = v_tenant AND artifact_id = v_art_id;
  PERFORM core.assert_compiled_manifest_item_versions(v_tenant, p_manifest_id, p_item_versions);
  INSERT INTO core.compiled_context_snapshots (
    tenant_id, snapshot_id, manifest_id, execution_id, rendered_artifact_id, rendered_sha256,
    rendered_byte_length, rendered_media_type, rendered_classification,
    rendered_classification_registry_version, template_version, compiler_version,
    configuration_digest, redaction_policy_version, redaction_result, policy_binding_versions,
    model_id, tokenizer_id, token_count, item_versions
  ) VALUES (
    v_tenant, p_snapshot_id, p_manifest_id, p_execution_id, v_art_id, v_digest, v_bytes, v_media,
    v_class, v_class_version, p_template_version, p_compiler_version, v_config,
    p_redaction_policy_version, p_redaction_result, p_policy_binding_versions,
    NULLIF(btrim(p_model_id), ''), NULLIF(btrim(p_tokenizer_id), ''), p_token_count, p_item_versions);
  PERFORM core.register_resource_object(v_tenant, p_snapshot_id, 'compiled_context_snapshot', 1, NULL);
  PERFORM core.register_resource_object(v_tenant, v_art_id, 'artifact', 1, NULL);
  v_payload_art := jsonb_build_object(
    'artifactId', v_art_id, 'sha256', p_rendered_sha256, 'byteLength', v_bytes, 'mediaType', v_media
  );
  PERFORM core.append_compiled_snapshot_attributed_event(
    v_tenant, gen_random_uuid(),
    jsonb_build_object(
      'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id, 'artifactId', v_art_id,
      'sha256', p_rendered_sha256, 'byteLength', v_bytes, 'executionId', p_execution_id, 'recorded', true
    ),
    p_snapshot_id, p_manifest_id, v_manifest.case_id, p_execution_id, v_payload_art,
    v_class, v_class_version, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'snapshotId', p_snapshot_id, 'manifestId', p_manifest_id, 'artifactId', v_art_id,
    'sha256', p_rendered_sha256, 'byteLength', v_bytes, 'mediaType', v_media,
    'classification', v_class, 'classificationRegistryVersion', v_class_version,
    'templateVersion', p_template_version, 'compilerVersion', p_compiler_version,
    'configurationDigest', p_configuration_digest, 'redactionPolicyVersion', p_redaction_policy_version,
    'redactionResult', p_redaction_result, 'policyBindingVersions', p_policy_binding_versions,
    'modelId', NULLIF(btrim(p_model_id), ''), 'tokenizerId', NULLIF(btrim(p_tokenizer_id), ''),
    'tokenCount', p_token_count, 'itemVersions', p_item_versions, 'executionId', p_execution_id
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.compiled.record', p_idempotency_key, 201, v_result, 'snapshot', p_snapshot_id
  );
  RETURN v_result;
END; $$;

CREATE OR REPLACE FUNCTION core.cmd_prepare_action(
  p_action_id uuid,
  p_provider text,
  p_credential_account text,
  p_operation text,
  p_action_key text,
  p_input_sha256 text,
  p_case_id uuid,
  p_execution_id uuid,
  p_compensates_action_id uuid,
  p_generation integer,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_op core.provider_operations%ROWTYPE;
  v_digest bytea;
  v_existing core.actions%ROWTYPE;
  v_row core.actions%ROWTYPE;
  v_lifecycle text;
  v_workspace uuid;
  v_work core.work_items%ROWTYPE;
  v_result jsonb;
BEGIN
  IF core.current_scope() NOT IN ('tenant', 'worker') THEN
    PERFORM core.fail_closed('permission_denied', 'scope');
  END IF;
  IF core.current_scope() = 'worker' THEN
    IF p_execution_id IS NULL THEN
      PERFORM core.fail_closed('validation_failed', 'execution required');
    END IF;
    SELECT e.tenant_id, w.case_id INTO v_tenant, p_case_id
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = e.tenant_id AND w.work_item_id = e.work_item_id
     WHERE e.execution_id = p_execution_id AND e.lifecycle = 'running';
    IF v_tenant IS NULL THEN
      PERFORM core.fail_closed('stale_attempt', 'execution');
    END IF;
    PERFORM core.require_current_attempt(
      (SELECT attempt_id FROM core.executions WHERE execution_id = p_execution_id),
      COALESCE(p_generation, 0)
    );
  ELSE
    PERFORM core.require_active_tenant(v_tenant);
  END IF;
  IF p_execution_id IS NOT NULL AND core.current_scope() = 'tenant' THEN
    SELECT w.* INTO v_work
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = e.tenant_id AND w.work_item_id = e.work_item_id
     WHERE e.tenant_id = v_tenant AND e.execution_id = p_execution_id;
    IF v_work.work_item_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'execution');
    END IF;
    IF p_case_id IS NULL THEN
      p_case_id := v_work.case_id;
    ELSIF v_work.case_id IS NULL OR p_case_id IS DISTINCT FROM v_work.case_id THEN
      PERFORM core.fail_closed('validation_failed', 'case mismatch');
    END IF;
  END IF;
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.prepare', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_op := core.require_action_capability(p_provider, p_operation);
  v_digest := core.require_sha256(p_input_sha256);
  IF p_case_id IS NOT NULL AND core.current_scope() = 'tenant' THEN
    PERFORM core.require_case_participant(p_case_id);
  END IF;
  IF p_compensates_action_id IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM core.actions
     WHERE tenant_id = v_tenant AND action_id = p_compensates_action_id;
    IF v_existing.action_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'action');
    END IF;
  END IF;
  SELECT * INTO v_existing
    FROM core.actions
   WHERE tenant_id = v_tenant
     AND provider = p_provider
     AND credential_account = p_credential_account
     AND operation = p_operation
     AND idempotency_key = p_action_key
   FOR UPDATE;
  IF v_existing.action_id IS NOT NULL THEN
    IF v_existing.input_sha256 IS DISTINCT FROM v_digest THEN
      PERFORM core.fail_closed('idempotency_conflict', 'provider operation reused');
    END IF;
    v_result := core.action_json(v_existing);
    PERFORM core.finish_idempotency(
      v_tenant, v_actor, 'actions.prepare', p_idempotency_key, 201, v_result, 'action', v_existing.action_id
    );
    RETURN v_result;
  END IF;
  v_lifecycle := CASE WHEN v_op.requires_approval THEN 'awaiting_approval' ELSE 'prepared' END;
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = v_tenant AND is_default AND lifecycle = 'active';
  PERFORM core.register_resource_object(v_tenant, p_action_id, 'action', 1, v_workspace);
  INSERT INTO core.actions (
    tenant_id, action_id, lifecycle, case_id, execution_id, provider, credential_account,
    operation, idempotency_key, principal_id, compensates_action_id, risk_class,
    requires_approval, input_sha256
  ) VALUES (
    v_tenant, p_action_id, v_lifecycle, p_case_id, p_execution_id, p_provider, p_credential_account,
    p_operation, p_action_key, v_actor, p_compensates_action_id, v_op.risk_class,
    v_op.requires_approval, v_digest
  );
  INSERT INTO core.action_intents (
    tenant_id, intent_id, action_id, input_sha256, adapter_id
  ) VALUES (
    v_tenant, gen_random_uuid(), p_action_id, v_digest, p_provider || ':' || p_operation
  );
  PERFORM core.append_action_attributed_event(
    v_tenant, gen_random_uuid(), 'action.prepared',
    jsonb_build_object(
      'actionId', p_action_id, 'provider', p_provider, 'operation', p_operation,
      'lifecycle', v_lifecycle, 'inputSha256', p_input_sha256
    ),
    p_action_id, '[]'::jsonb, 'internal', 1, NULL, p_idempotency_key, NULL, NULL
  );
  IF v_lifecycle = 'prepared' THEN
    PERFORM core.write_outbox_dest(
      v_tenant, 'action.dispatch',
      jsonb_build_object('kind', 'action.dispatch', 'actionId', p_action_id)
    );
  END IF;
  SELECT * INTO v_row FROM core.actions WHERE tenant_id = v_tenant AND action_id = p_action_id;
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'actions.prepare', p_idempotency_key, 201, v_result, 'action', p_action_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_transition_action(
  p_action_id uuid,
  p_expected_version bigint,
  p_lifecycle text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_row core.actions%ROWTYPE;
  v_event text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.transition', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_action_access(p_action_id);
  v_row := core.lock_action(p_action_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'action version');
  END IF;
  IF p_lifecycle = 'approved' AND v_row.lifecycle = 'awaiting_approval' THEN
    v_event := 'action.approved';
  ELSIF p_lifecycle = 'rejected' AND v_row.lifecycle = 'awaiting_approval' THEN
    v_event := 'action.rejected';
  ELSIF p_lifecycle = 'cancelled' AND v_row.lifecycle IN (
    'prepared', 'awaiting_approval', 'approved', 'retry_authorized'
  ) THEN
    v_event := 'action.cancelled';
  ELSIF p_lifecycle = 'reconciliation_required' AND v_row.lifecycle = 'unknown' THEN
    v_event := 'action.reconciliation_required';
  ELSE
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.actions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND action_id = p_action_id
   RETURNING * INTO v_row;
  PERFORM core.append_action_attributed_event(
    v_tenant, gen_random_uuid(), v_event,
    jsonb_build_object('actionId', p_action_id, 'lifecycle', p_lifecycle),
    p_action_id, '[]'::jsonb, 'internal', 1, NULL, p_idempotency_key, NULL, NULL
  );
  IF p_lifecycle = 'approved' THEN
    PERFORM core.write_outbox_dest(
      v_tenant, 'action.dispatch',
      jsonb_build_object('kind', 'action.dispatch', 'actionId', p_action_id)
    );
  END IF;
  IF p_lifecycle = 'reconciliation_required' THEN
    PERFORM core.write_outbox_dest(
      v_tenant, 'action.reconcile',
      jsonb_build_object('kind', 'action.reconcile', 'actionId', p_action_id)
    );
  END IF;
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'actions.transition', p_idempotency_key, 200, v_result, 'action', p_action_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_compensate_action(
  p_action_id uuid,
  p_new_action_id uuid,
  p_expected_version bigint,
  p_input_sha256 text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_row core.actions%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.compensate', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_action_access(p_action_id);
  v_row := core.lock_action(p_action_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'action version');
  END IF;
  IF v_row.lifecycle NOT IN ('succeeded', 'failed', 'unknown', 'reconciliation_required') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  v_result := core.cmd_prepare_action(
    p_new_action_id, v_row.provider, v_row.credential_account, 'compensate',
    'compensate:' || p_action_id::text, p_input_sha256, v_row.case_id, NULL, p_action_id,
    NULL, p_idempotency_key || ':prep', p_request_hash
  );
  PERFORM core.append_action_attributed_event(
    v_tenant, gen_random_uuid(), 'action.compensated',
    jsonb_build_object('actionId', p_action_id, 'compensationActionId', p_new_action_id),
    p_action_id,
    jsonb_build_array(jsonb_build_object('objectId', p_new_action_id, 'roleName', 'compensation')),
    'internal', 1, NULL, p_idempotency_key, NULL, NULL
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'actions.compensate', p_idempotency_key, 201, v_result, 'action', p_new_action_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_claim_action_dispatch(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_action core.actions%ROWTYPE;
  v_attempt uuid;
  v_generation integer;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_action IN
    SELECT a.*
      FROM core.actions a
     WHERE a.lifecycle IN ('prepared', 'approved', 'retry_authorized')
     ORDER BY a.created_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    SELECT COALESCE(MAX(generation), 0) + 1 INTO v_generation
      FROM core.action_attempts
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id AND kind = 'dispatch';
    v_attempt := gen_random_uuid();
    INSERT INTO core.action_attempts (
      tenant_id, attempt_id, action_id, kind, generation, lifecycle
    ) VALUES (
      v_action.tenant_id, v_attempt, v_action.action_id, 'dispatch', v_generation, 'active'
    );
    UPDATE core.actions
       SET lifecycle = 'dispatching', current_attempt_id = v_attempt,
           version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id;
    PERFORM core.append_action_attributed_event(
      v_action.tenant_id, gen_random_uuid(), 'action.dispatching',
      jsonb_build_object(
        'actionId', v_action.action_id, 'attemptId', v_attempt, 'generation', v_generation
      ),
      v_action.action_id, '[]'::jsonb, 'internal', 1, NULL, NULL,
      'action:dispatch:' || v_action.action_id::text || ':' || v_generation::text, NULL
    );
    UPDATE core.outbox_messages
       SET lifecycle = 'published', updated_at = core.now()
     WHERE destination = 'action.dispatch'
       AND lifecycle IN ('pending', 'publishing')
       AND payload ->> 'actionId' = v_action.action_id::text;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'actionId', v_action.action_id,
      'tenantId', v_action.tenant_id,
      'attemptId', v_attempt,
      'generation', v_generation,
      'provider', v_action.provider,
      'operation', v_action.operation,
      'credentialAccount', v_action.credential_account,
      'idempotencyKey', v_action.idempotency_key,
      'inputSha256', encode(v_action.input_sha256, 'hex')
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_record_action_result(
  p_action_id uuid,
  p_attempt_id uuid,
  p_generation integer,
  p_lifecycle text,
  p_outcome text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE;
  v_event text;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id = p_action_id FOR UPDATE;
  IF v_action.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  SELECT * INTO v_attempt
    FROM core.action_attempts
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id
   FOR UPDATE;
  IF v_attempt.attempt_id IS NULL
     OR v_attempt.generation IS DISTINCT FROM p_generation
     OR v_action.current_attempt_id IS DISTINCT FROM p_attempt_id
     OR v_attempt.lifecycle <> 'active' THEN
    PERFORM core.fail_closed('stale_attempt', 'action attempt');
  END IF;
  IF p_lifecycle NOT IN ('succeeded', 'failed', 'unknown') THEN
    PERFORM core.fail_closed('validation_failed', 'result');
  END IF;
  IF v_action.lifecycle <> 'dispatching' AND v_action.lifecycle <> 'reconciliation_required' THEN
    PERFORM core.fail_closed('invalid_transition', v_action.lifecycle);
  END IF;
  UPDATE core.action_attempts
     SET lifecycle = CASE WHEN p_lifecycle = 'unknown' THEN 'failed' ELSE 'succeeded' END,
         outcome = COALESCE(p_outcome, CASE
           WHEN p_lifecycle = 'succeeded' THEN 'applied'
           WHEN p_lifecycle = 'failed' THEN 'not_applied'
           ELSE 'unknown'
         END),
         completed_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.actions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND action_id = p_action_id
   RETURNING * INTO v_action;
  v_event := CASE p_lifecycle
    WHEN 'succeeded' THEN 'action.succeeded'
    WHEN 'failed' THEN 'action.failed'
    ELSE 'action.unknown'
  END;
  PERFORM core.append_action_attributed_event(
    v_action.tenant_id, gen_random_uuid(), v_event,
    jsonb_build_object(
      'actionId', p_action_id, 'attemptId', p_attempt_id, 'generation', p_generation
    ),
    p_action_id, '[]'::jsonb, 'internal', 1, NULL, NULL,
    'action:result:' || p_action_id::text || ':' || p_attempt_id::text || ':' || p_generation::text, NULL
  );
  RETURN core.action_json(v_action);
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_record_action_reconciliation(
  p_action_id uuid,
  p_attempt_id uuid,
  p_generation integer,
  p_outcome text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE;
  v_lifecycle text;
  v_event text;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id = p_action_id FOR UPDATE;
  IF v_action.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  SELECT * INTO v_attempt
    FROM core.action_attempts
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id
   FOR UPDATE;
  IF v_attempt.attempt_id IS NULL
     OR v_attempt.kind <> 'reconciliation'
     OR v_attempt.generation IS DISTINCT FROM p_generation
     OR v_action.current_attempt_id IS DISTINCT FROM p_attempt_id
     OR v_attempt.lifecycle <> 'active' THEN
    PERFORM core.fail_closed('stale_attempt', 'action attempt');
  END IF;
  IF p_outcome = 'not_applied' THEN
    v_lifecycle := 'retry_authorized';
    v_event := 'action.retry_authorized';
  ELSIF p_outcome = 'applied' THEN
    v_lifecycle := 'succeeded';
    v_event := 'action.succeeded';
  ELSE
    v_lifecycle := 'unknown';
    v_event := 'action.unknown';
  END IF;
  UPDATE core.action_attempts
     SET lifecycle = 'succeeded', outcome = p_outcome, completed_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.actions
     SET lifecycle = v_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_action.tenant_id AND action_id = p_action_id
   RETURNING * INTO v_action;
  PERFORM core.append_action_attributed_event(
    v_action.tenant_id, gen_random_uuid(), v_event,
    jsonb_build_object(
      'actionId', p_action_id, 'attemptId', p_attempt_id, 'outcome', p_outcome, 'generation', p_generation
    ),
    p_action_id, '[]'::jsonb, 'internal', 1, NULL, NULL,
    'action:reconcile:' || p_action_id::text || ':' || p_attempt_id::text || ':' || p_generation::text, NULL
  );
  IF v_lifecycle = 'retry_authorized' THEN
    PERFORM core.write_outbox_dest(
      v_action.tenant_id, 'action.dispatch',
      jsonb_build_object('kind', 'action.dispatch', 'actionId', p_action_id)
    );
  END IF;
  RETURN core.action_json(v_action);
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_provider_callback(
  p_provider text,
  p_credential_account text,
  p_operation text,
  p_action_key text,
  p_delivery_id text,
  p_result text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_action core.actions%ROWTYPE;
  v_fresh boolean;
  v_delivery text;
  v_delivery_hash text;
  v_source_identity text;
  v_event text;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action
    FROM core.actions
   WHERE provider = p_provider
     AND credential_account = p_credential_account
     AND operation = p_operation
     AND idempotency_key = p_action_key
   FOR UPDATE;
  IF v_action.action_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  v_delivery := COALESCE(
    NULLIF(btrim(p_delivery_id), ''),
    'derived:' || encode(
      sha256(convert_to(
        p_provider || '|' || p_credential_account || '|' || p_operation
          || '|' || p_action_key || '|' || p_result,
        'UTF8'
      )),
      'hex'
    )
  );
  v_delivery_hash := encode(sha256(convert_to(v_delivery, 'UTF8')), 'hex');
  v_source_identity := v_action.action_id::text || ':' || v_delivery_hash;
  v_fresh := core.claim_inbox(
    v_action.tenant_id,
    'provider:' || p_provider,
    v_delivery
  );
  IF NOT v_fresh THEN
    RETURN core.action_json(v_action);
  END IF;
  IF v_action.lifecycle IN ('succeeded', 'failed') THEN
    RETURN core.action_json(v_action);
  END IF;
  IF p_result = 'succeeded' THEN
    UPDATE core.actions
       SET lifecycle = 'succeeded', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
     RETURNING * INTO v_action;
    v_event := 'action.succeeded';
  ELSIF p_result = 'failed' THEN
    UPDATE core.actions
       SET lifecycle = 'failed', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
     RETURNING * INTO v_action;
    v_event := 'action.failed';
  ELSE
    RETURN core.action_json(v_action);
  END IF;
  PERFORM core.append_action_attributed_event(
    v_action.tenant_id, gen_random_uuid(), v_event,
    jsonb_build_object(
      'actionId', v_action.action_id, 'source', 'callback', 'deliveryId', v_delivery
    ),
    v_action.action_id, '[]'::jsonb, 'internal', 1, NULL, NULL,
    v_source_identity, NULL
  );
  RETURN core.action_json(v_action);
END;
$$;

ALTER FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_claim_orphan_artifacts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_orphan_artifacts(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_orphan_artifacts(integer) TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_context_item(uuid, text, text, text, text, text, text, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_context_manifest(uuid, uuid, text, text, bigint, integer, integer, uuid[], text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_compile_context_manifest(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_compile_context_manifest(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_compile_context_manifest(uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_record_compiled_context(
  uuid, uuid, uuid, uuid, text, integer, integer, text, integer, jsonb, jsonb, text, text, integer, jsonb, text, bytea
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_compiled_context(
  uuid, uuid, uuid, uuid, text, integer, integer, text, integer, jsonb, jsonb, text, text, integer, jsonb, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_compiled_context(
  uuid, uuid, uuid, uuid, text, integer, integer, text, integer, jsonb, jsonb, text, text, integer, jsonb, text, bytea
) TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_action(uuid, text, text, text, text, text, uuid, uuid, uuid, integer, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_transition_action(uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_action(uuid, bigint, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_action(uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_compensate_action(uuid, uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_claim_action_dispatch(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_dispatch(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_dispatch(integer) TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_record_action_result(uuid, uuid, integer, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_result(uuid, uuid, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_result(uuid, uuid, integer, text, text)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_record_action_reconciliation(uuid, uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_reconciliation(uuid, uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_reconciliation(uuid, uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.cmd_provider_callback(text, text, text, text, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  TO agentdb_api, agentdb_coordinator;

-- Publication compatibility: claim payloads must advertise the current schema surface.
CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000078__context_event_producers',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;

UPDATE core.component_versions
   SET version = '000078__context_event_producers', recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = 'b2691df4f57eaeb909c5b7721b3c86d466a056b24133c4e6a818b907404752a8',
       recorded_at = now()
 WHERE component = 'openapi';
