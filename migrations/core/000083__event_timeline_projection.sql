-- WS1-T06: authorized, redacted event timeline projections.

CREATE FUNCTION core.timeline_classification_ceiling(
  p_scope_kind text DEFAULT NULL,
  p_scope_id uuid DEFAULT NULL,
  p_purpose text DEFAULT NULL
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE GREATEST(COALESCE(max(clearance.rank), 1), 1)
    WHEN 4 THEN 'restricted'
    WHEN 3 THEN 'confidential'
    WHEN 2 THEN 'internal'
    ELSE 'public'
  END
    FROM (
      SELECT CASE m.role_name
        WHEN 'tenant_admin' THEN 4
        WHEN 'member' THEN 3
        WHEN 'viewer' THEN 2
        ELSE 1
      END AS rank
        FROM core.memberships m
       WHERE m.tenant_id = core.current_tenant_id()
         AND m.principal_id = core.current_principal_id()
         AND m.revoked_at IS NULL
         AND m.valid_from <= core.now()
         AND (m.valid_until IS NULL OR m.valid_until > core.now())
      UNION ALL
      SELECT core.classification_rank(COALESCE(g.scope ->> 'maxClassification', 'restricted'))
        FROM core.capability_grants g
       WHERE p_scope_kind = 'object'
         AND g.tenant_id = core.current_tenant_id()
         AND g.principal_id = core.current_principal_id()
         AND g.revoked_at IS NULL
         AND g.capability IN ('object.read', 'object.events.read')
         AND g.scope ->> 'objectId' = p_scope_id::text
         AND (
           NOT (g.scope ? 'purpose')
           OR (p_purpose IS NOT NULL AND g.scope ->> 'purpose' = p_purpose)
         )
         AND (
           NOT (g.scope ? 'validFrom')
           OR CASE WHEN pg_input_is_valid(g.scope ->> 'validFrom', 'timestamptz')
                THEN (g.scope ->> 'validFrom')::timestamptz <= core.now() ELSE false END
         )
         AND (
           NOT (g.scope ? 'validUntil')
           OR CASE WHEN pg_input_is_valid(g.scope ->> 'validUntil', 'timestamptz')
                THEN (g.scope ->> 'validUntil')::timestamptz > core.now() ELSE false END
         )
    ) AS clearance;
$$;
ALTER FUNCTION core.timeline_classification_ceiling(text, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.timeline_classification_ceiling(text, uuid, text) FROM PUBLIC;

CREATE FUNCTION core.object_event_visible(
  p_object_id uuid,
  p_event_classification text,
  p_purpose text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_principal uuid := core.current_principal_id();
  v_type text;
  v_case uuid;
  v_run uuid;
  v_object_purpose text;
  v_object_classification text;
BEGIN
  SELECT type_key INTO v_type
    FROM core.objects
   WHERE tenant_id = v_tenant AND object_id = p_object_id;
  IF v_type IS NULL THEN RETURN false; END IF;

  IF v_type = 'case' THEN
    RETURN EXISTS (
      SELECT 1 FROM core.case_participants p
       WHERE p.tenant_id = v_tenant AND p.case_id = p_object_id
         AND p.principal_id = v_principal AND p.removed_at IS NULL
    );
  ELSIF v_type = 'task' THEN
    SELECT case_id INTO v_case FROM core.tasks
     WHERE tenant_id = v_tenant AND task_id = p_object_id;
    RETURN EXISTS (
      SELECT 1 FROM core.case_participants p
       WHERE p.tenant_id = v_tenant AND p.case_id = v_case
         AND p.principal_id = v_principal AND p.removed_at IS NULL
    );
  ELSIF v_type = 'run' THEN
    RETURN EXISTS (
      SELECT 1 FROM core.run_access_grants g
       WHERE g.tenant_id = v_tenant AND g.run_id = p_object_id
         AND g.principal_id = v_principal AND g.revoked_at IS NULL
         AND 'run.events' = ANY (g.permissions)
    );
  ELSIF v_type = 'execution' THEN
    SELECT run_id INTO v_run FROM core.executions
     WHERE tenant_id = v_tenant AND execution_id = p_object_id;
    RETURN EXISTS (
      SELECT 1 FROM core.run_access_grants g
       WHERE g.tenant_id = v_tenant AND g.run_id = v_run
         AND g.principal_id = v_principal AND g.revoked_at IS NULL
         AND 'run.events' = ANY (g.permissions)
    );
  ELSIF v_type = 'context_manifest' THEN
    SELECT case_id, purpose, max_classification
      INTO v_case, v_object_purpose, v_object_classification
      FROM core.context_manifests
     WHERE tenant_id = v_tenant AND manifest_id = p_object_id;
    IF v_case IS NOT NULL
       AND (v_object_purpose IS NULL OR v_object_purpose = p_purpose)
       AND EXISTS (
         SELECT 1 FROM core.case_participants p
          WHERE p.tenant_id = v_tenant AND p.case_id = v_case
            AND p.principal_id = v_principal AND p.removed_at IS NULL
       )
       AND core.classification_rank(v_object_classification)
             <= core.classification_rank(core.timeline_classification_ceiling()) THEN
      RETURN true;
    END IF;
  ELSIF v_type = 'context_item' THEN
    SELECT purpose, classification INTO v_object_purpose, v_object_classification
      FROM core.context_items
     WHERE tenant_id = v_tenant AND item_id = p_object_id
     ORDER BY item_version DESC LIMIT 1;
  ELSIF v_type = 'artifact' THEN
    SELECT classification INTO v_object_classification
      FROM core.artifacts
     WHERE tenant_id = v_tenant AND artifact_id = p_object_id;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM core.capability_grants g
     WHERE g.tenant_id = v_tenant
       AND g.principal_id = v_principal
       AND g.revoked_at IS NULL
       AND g.capability IN ('object.read', 'object.events.read')
       AND g.scope ->> 'objectId' = p_object_id::text
       AND (
         NOT (g.scope ? 'purpose')
         OR (p_purpose IS NOT NULL AND g.scope ->> 'purpose' = p_purpose)
       )
       AND (
         NOT (g.scope ? 'validFrom')
         OR CASE WHEN pg_input_is_valid(g.scope ->> 'validFrom', 'timestamptz')
              THEN (g.scope ->> 'validFrom')::timestamptz <= core.now() ELSE false END
       )
       AND (
         NOT (g.scope ? 'validUntil')
         OR CASE WHEN pg_input_is_valid(g.scope ->> 'validUntil', 'timestamptz')
              THEN (g.scope ->> 'validUntil')::timestamptz > core.now() ELSE false END
       )
       AND core.classification_rank(COALESCE(g.scope ->> 'maxClassification', 'restricted'))
             >= core.classification_rank(p_event_classification)
       AND (
         v_object_classification IS NULL
         OR core.classification_rank(COALESCE(g.scope ->> 'maxClassification', 'restricted'))
              >= core.classification_rank(v_object_classification)
       )
       AND (v_object_purpose IS NULL OR v_object_purpose = p_purpose)
  );
END;
$$;
ALTER FUNCTION core.object_event_visible(uuid, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.object_event_visible(uuid, text, text) FROM PUBLIC;

CREATE FUNCTION core.timeline_visible_links(p_event_id uuid, p_purpose text)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('objectId', eo.object_id, 'roleName', eo.role_name)
      ORDER BY eo.object_id, eo.role_name
    ),
    '[]'::jsonb
  )
    FROM core.event_objects eo
    JOIN core.events e ON e.event_id = eo.event_id AND e.tenant_id = eo.tenant_id
   WHERE eo.tenant_id = core.current_tenant_id()
     AND eo.event_id = p_event_id
     AND core.object_event_visible(eo.object_id, e.classification, p_purpose);
$$;
ALTER FUNCTION core.timeline_visible_links(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.timeline_visible_links(uuid, text) FROM PUBLIC;

CREATE FUNCTION core.timeline_redact_payload(p_event_id uuid, p_payload jsonb, p_purpose text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_result jsonb := '{}'::jsonb;
  v_pair record;
  v_hidden boolean;
BEGIN
  FOR v_pair IN SELECT key, value FROM jsonb_each(p_payload) LOOP
    SELECT EXISTS (
      SELECT 1
        FROM core.event_objects eo
        JOIN core.events e ON e.event_id = eo.event_id AND e.tenant_id = eo.tenant_id
       WHERE eo.tenant_id = core.current_tenant_id()
         AND eo.event_id = p_event_id
         AND NOT core.object_event_visible(eo.object_id, e.classification, p_purpose)
         AND position(eo.object_id::text IN v_pair.value::text) > 0
    ) INTO v_hidden;
    IF NOT v_hidden THEN
      v_result := v_result || jsonb_build_object(v_pair.key, v_pair.value);
    END IF;
  END LOOP;
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.timeline_redact_payload(uuid, jsonb, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.timeline_redact_payload(uuid, jsonb, text) FROM PUBLIC;

CREATE FUNCTION core.timeline_event_json(
  p_event_id uuid,
  p_position bigint,
  p_stream_key text,
  p_purpose text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_event core.events%ROWTYPE;
  v_payload jsonb;
  v_links jsonb;
  v_item jsonb;
  v_artifact_visible boolean := false;
BEGIN
  SELECT * INTO v_event FROM core.events
   WHERE tenant_id = core.current_tenant_id() AND event_id = p_event_id;
  v_payload := core.timeline_redact_payload(v_event.event_id, v_event.payload, p_purpose);
  v_links := core.timeline_visible_links(v_event.event_id, p_purpose);
  IF v_event.payload_artifact_id IS NOT NULL THEN
    v_artifact_visible := core.object_event_visible(
      v_event.payload_artifact_id, v_event.classification, p_purpose
    );
  END IF;
  v_item := jsonb_build_object(
    'eventId', v_event.event_id,
    'typeKey', v_event.type_key,
    'typeVersion', v_event.type_version,
    'occurredAt', v_event.occurred_at,
    'classification', v_event.classification,
    'classificationRegistryVersion', v_event.classification_registry_version,
    'retentionRegistryVersion', v_event.retention_registry_version,
    'retentionProfileVersion', v_event.retention_profile_version,
    'payload', v_payload,
    'objectLinks', v_links,
    'streamKey', p_stream_key,
    'position', p_position
  );
  IF v_event.payload_artifact_id IS NOT NULL AND v_artifact_visible THEN
    v_item := v_item || jsonb_build_object('payloadArtifact', jsonb_build_object(
      'artifactId', v_event.payload_artifact_id,
      'sha256', encode(v_event.payload_artifact_sha256, 'hex'),
      'byteLength', v_event.payload_artifact_byte_length,
      'mediaType', v_event.payload_artifact_media_type
    ));
  END IF;
  RETURN v_item || jsonb_build_object('redaction', jsonb_build_object(
    'policyVersion', 1,
    'payloadRedacted', v_payload IS DISTINCT FROM v_event.payload,
    'linksRedacted', jsonb_array_length(v_links) <> (
      SELECT count(*) FROM core.event_objects eo WHERE eo.event_id = v_event.event_id
    ),
    'payloadArtifactRedacted', v_event.payload_artifact_id IS NOT NULL AND NOT v_artifact_visible,
    'digest', encode(sha256(convert_to(
      core.rfc8785_jsonb(jsonb_build_object('policyVersion', 1, 'projection', v_item)), 'UTF8'
    )), 'hex')
  ));
END;
$$;
ALTER FUNCTION core.timeline_event_json(uuid, bigint, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.timeline_event_json(uuid, bigint, text, text) FROM PUBLIC;

CREATE FUNCTION core.cmd_get_authorized_timeline(
  p_scope_kind text,
  p_scope_id uuid,
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL,
  p_purpose text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_stream_id uuid;
  v_stream_key text;
  v_case_id uuid;
  v_run_id uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 4096), 1), 4096);
  v_after_pos bigint;
  v_items jsonb;
  v_fetched integer;
  v_cursor bigint;
BEGIN
  PERFORM core.require_scope('tenant');
  IF p_purpose IS NOT NULL
     AND (char_length(p_purpose) NOT BETWEEN 1 AND 128
          OR p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$') THEN
    PERFORM core.fail_closed('validation_failed', 'purpose');
  END IF;
  IF p_after IS NOT NULL AND p_after <> '' THEN
    BEGIN v_after_pos := p_after::bigint;
    EXCEPTION WHEN others THEN PERFORM core.fail_closed('validation_failed', 'after'); END;
    IF v_after_pos < 0 THEN PERFORM core.fail_closed('validation_failed', 'after'); END IF;
  END IF;

  IF p_scope_kind = 'tenant' THEN
    IF p_scope_id IS NOT NULL AND p_scope_id IS DISTINCT FROM v_tenant THEN
      PERFORM core.fail_closed('not_found', 'tenant');
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM core.memberships m
       WHERE m.tenant_id = v_tenant AND m.principal_id = core.current_principal_id()
         AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL
         AND m.valid_from <= core.now() AND (m.valid_until IS NULL OR m.valid_until > core.now())
    ) THEN PERFORM core.fail_closed('not_found', 'tenant'); END IF;
    v_stream_id := core.tenant_audit_stream_id(v_tenant);
  ELSIF p_scope_kind = 'case' THEN
    PERFORM core.require_case_participant(p_scope_id);
    v_stream_id := p_scope_id;
  ELSIF p_scope_kind = 'task' THEN
    SELECT case_id INTO v_case_id FROM core.tasks
     WHERE tenant_id = v_tenant AND task_id = p_scope_id;
    IF v_case_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM core.case_participants participant
       WHERE participant.tenant_id = v_tenant
         AND participant.case_id = v_case_id
         AND participant.principal_id = core.current_principal_id()
         AND participant.removed_at IS NULL
    ) THEN
      PERFORM core.fail_closed('not_found', 'task');
    END IF;
    v_stream_id := p_scope_id;
  ELSIF p_scope_kind = 'run' THEN
    PERFORM core.require_run_permission(p_scope_id, 'run.events');
    v_stream_id := p_scope_id;
  ELSIF p_scope_kind = 'execution' THEN
    SELECT run_id INTO v_run_id FROM core.executions
     WHERE tenant_id = v_tenant AND execution_id = p_scope_id;
    IF v_run_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM core.run_access_grants grant_row
       WHERE grant_row.tenant_id = v_tenant
         AND grant_row.run_id = v_run_id
         AND grant_row.principal_id = core.current_principal_id()
         AND grant_row.revoked_at IS NULL
         AND 'run.events' = ANY (grant_row.permissions)
    ) THEN
      PERFORM core.fail_closed('not_found', 'execution');
    END IF;
    v_stream_id := p_scope_id;
  ELSIF p_scope_kind = 'object' THEN
    IF NOT core.object_event_visible(p_scope_id, 'public', p_purpose) THEN
      PERFORM core.fail_closed('not_found', 'object');
    END IF;
    v_stream_id := core.tenant_audit_stream_id(v_tenant);
  ELSE
    PERFORM core.fail_closed('validation_failed', 'timeline scope');
  END IF;

  SELECT stream_key INTO v_stream_key FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_id = v_stream_id;
  IF v_stream_key IS NULL THEN
    RETURN jsonb_build_object(
      'scopeKind', p_scope_kind,
      'scopeId', CASE WHEN p_scope_kind = 'tenant' THEN v_tenant ELSE p_scope_id END,
      'redactionPolicyVersion', 1,
      'items', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(jsonb_agg(row_payload ORDER BY position), '[]'::jsonb), count(*)
    INTO v_items, v_fetched
    FROM (
      SELECT core.timeline_event_json(e.event_id, se.position, v_stream_key, p_purpose) AS row_payload,
             se.position
        FROM core.event_stream_entries se
        JOIN core.events e ON e.tenant_id = se.tenant_id AND e.event_id = se.event_id
       WHERE se.tenant_id = v_tenant AND se.stream_id = v_stream_id
         AND (v_after_pos IS NULL OR se.position > v_after_pos)
         AND (p_scope_kind <> 'object' OR EXISTS (
           SELECT 1 FROM core.event_objects target
            WHERE target.event_id = e.event_id AND target.tenant_id = e.tenant_id
              AND target.object_id = p_scope_id
         ))
         AND core.classification_rank(e.classification)
               <= core.classification_rank(
                    core.timeline_classification_ceiling(p_scope_kind, p_scope_id, p_purpose)
                  )
         AND EXISTS (
           SELECT 1 FROM core.classification_registry registry
            WHERE registry.registry_version = e.classification_registry_version
         )
         -- The v1 policy/profile engine only defines retention commitment 1/1.
         -- Unsupported future commitments fail closed until that engine lands.
         AND e.retention_registry_version = 1
         AND e.retention_profile_version = 1
         AND (p_scope_kind = 'tenant' OR EXISTS (
           SELECT 1 FROM core.event_objects visible
            WHERE visible.event_id = e.event_id AND visible.tenant_id = e.tenant_id
              AND core.object_event_visible(visible.object_id, e.classification, p_purpose)
         ))
       ORDER BY se.position
       LIMIT v_limit + 1
    ) page;
  IF v_fetched > v_limit THEN
    SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb),
           max((elem ->> 'position')::bigint)
      INTO v_items, v_cursor
      FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(elem, ord)
     WHERE ord <= v_limit;
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'scopeKind', p_scope_kind,
    'scopeId', CASE WHEN p_scope_kind = 'tenant' THEN v_tenant ELSE p_scope_id END,
    'redactionPolicyVersion', 1,
    'items', COALESCE(v_items, '[]'::jsonb),
    'after', CASE WHEN v_fetched > v_limit THEN v_cursor::text ELSE NULL END
  ));
END;
$$;
ALTER FUNCTION core.cmd_get_authorized_timeline(text, uuid, integer, text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_authorized_timeline(text, uuid, integer, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_authorized_timeline(text, uuid, integer, text, text)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_get_case_timeline(
  p_case_id uuid,
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$ SELECT core.cmd_get_authorized_timeline('case', p_case_id, p_limit, p_after, NULL); $$;
CREATE OR REPLACE FUNCTION core.cmd_get_run_events(
  p_run_id uuid,
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$ SELECT core.cmd_get_authorized_timeline('run', p_run_id, p_limit, p_after, NULL); $$;
ALTER FUNCTION core.cmd_get_case_timeline(uuid, integer, text) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_get_run_events(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_case_timeline(uuid, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.cmd_get_run_events(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_case_timeline(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.cmd_get_run_events(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000083__event_timeline_projection',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;

UPDATE core.component_versions
   SET version = '000083__event_timeline_projection', recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = 'e7fca88234df98ba3a7acf8c90c87d3255905a2226f4840e4052bba32d4b2267',
       recorded_at = now()
 WHERE component = 'openapi';
