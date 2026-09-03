-- Object, relationship, and attribution-correction commands with atomic outbox.

CREATE FUNCTION core.cmd_create_object(
  p_object_id uuid,
  p_type_key text,
  p_workspace_id uuid,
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
  v_stream uuid;
  v_event uuid := gen_random_uuid();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'objects.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.object_type_versions WHERE type_key = p_type_key AND type_version = 1
  ) THEN
    PERFORM core.fail_closed('validation_failed', 'unknown object type');
  END IF;
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES (v_tenant, p_object_id, p_type_key, 1, p_workspace_id);
  SELECT stream_id INTO v_stream
    FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_key = 'tenant-audit'
   FOR UPDATE;
  PERFORM core.append_event(
    v_tenant, v_event, 'object.created',
    jsonb_build_object('typeKey', p_type_key),
    p_object_id, 'subject', v_stream, p_idempotency_key, NULL, NULL
  );
  PERFORM core.write_outbox(
    v_tenant,
    jsonb_build_object('kind', 'event.published', 'eventId', v_event, 'streamId', v_stream)
  );
  v_result := jsonb_build_object(
    'objectId', p_object_id,
    'typeKey', p_type_key,
    'typeVersion', 1,
    'version', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'objects.create', p_idempotency_key, 201, v_result, 'object', p_object_id
  );
  PERFORM core.maybe_failpoint('after_projection_event_outbox');
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_object(uuid, text, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_object(uuid, text, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_object(uuid, text, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_relate_objects(
  p_relationship_id uuid,
  p_from_object_id uuid,
  p_to_object_id uuid,
  p_relationship_type text,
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
  v_stream uuid;
  v_event uuid := gen_random_uuid();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'objects.relate', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.objects WHERE tenant_id = v_tenant AND object_id IN (p_from_object_id, p_to_object_id)
    HAVING count(*) = 2
  ) THEN
    PERFORM core.fail_closed('not_found', 'object');
  END IF;
  INSERT INTO core.object_relationships (
    tenant_id, relationship_id, from_object_id, to_object_id, relationship_type
  ) VALUES (
    v_tenant, p_relationship_id, p_from_object_id, p_to_object_id, p_relationship_type
  );
  SELECT stream_id INTO v_stream
    FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_key = 'tenant-audit'
   FOR UPDATE;
  PERFORM core.append_event(
    v_tenant, v_event, 'object.related',
    jsonb_build_object('relationshipType', p_relationship_type),
    p_from_object_id, 'from', v_stream, p_idempotency_key, NULL, NULL
  );
  INSERT INTO core.event_objects (tenant_id, event_id, object_id, role_name)
  VALUES (v_tenant, v_event, p_to_object_id, 'to');
  PERFORM core.write_outbox(
    v_tenant,
    jsonb_build_object('kind', 'event.published', 'eventId', v_event, 'streamId', v_stream)
  );
  v_result := jsonb_build_object('relationshipId', p_relationship_id, 'version', 1);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'objects.relate', p_idempotency_key, 201, v_result,
    'relationship', p_relationship_id
  );
  PERFORM core.maybe_failpoint('after_projection_event_outbox');
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_relate_objects(uuid, uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_relate_objects(uuid, uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_relate_objects(uuid, uuid, uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_correct_attribution(
  p_event_id uuid,
  p_object_id uuid,
  p_role_name text,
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
  v_stream uuid;
  v_new_event uuid := gen_random_uuid();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'events.correct', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.events WHERE event_id = p_event_id AND tenant_id = v_tenant
  ) THEN
    PERFORM core.fail_closed('not_found', 'event');
  END IF;
  SELECT stream_id INTO v_stream
    FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_key = 'tenant-audit'
   FOR UPDATE;
  PERFORM core.append_event(
    v_tenant, v_new_event, 'attribution.corrected',
    jsonb_build_object('priorEventId', p_event_id, 'role', p_role_name),
    p_object_id, p_role_name, v_stream, p_idempotency_key, NULL, p_event_id
  );
  PERFORM core.write_outbox(
    v_tenant,
    jsonb_build_object('kind', 'event.published', 'eventId', v_new_event, 'streamId', v_stream)
  );
  v_result := jsonb_build_object('eventId', v_new_event, 'priorEventId', p_event_id);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'events.correct', p_idempotency_key, 201, v_result, 'event', v_new_event
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_correct_attribution(uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_correct_attribution(uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_correct_attribution(uuid, uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
