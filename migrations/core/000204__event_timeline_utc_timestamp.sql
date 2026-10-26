-- Emit the contracted UTC wire timestamp before committing the redacted projection.
-- Preserve PostgreSQL microseconds; immutable event records and their hashes are unchanged.

CREATE OR REPLACE FUNCTION core.timeline_event_json(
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
    'occurredAt', to_char(
      v_event.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
    ),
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
