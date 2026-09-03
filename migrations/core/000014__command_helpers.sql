-- Shared command helpers. Protected DML lives here and in sibling command files.

CREATE FUNCTION core.lookup_identity(p_issuer text, p_subject text)
RETURNS TABLE (principal_id uuid, kind text, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT p.principal_id, p.kind, p.status
    FROM core.principal_identities i
    JOIN core.principals p ON p.principal_id = i.principal_id
   WHERE i.issuer = lower(btrim(p_issuer))
     AND i.subject = btrim(p_subject)
     AND i.revoked_at IS NULL;
$$;
ALTER FUNCTION core.lookup_identity(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lookup_identity(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lookup_identity(text, text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_scope(p_scope text)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.current_scope() IS DISTINCT FROM p_scope THEN
    PERFORM core.fail_closed('permission_denied', 'scope');
  END IF;
END;
$$;
ALTER FUNCTION core.require_scope(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_scope(text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_active_tenant(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_lifecycle text;
BEGIN
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = p_tenant_id;
  IF v_lifecycle IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;
  IF v_lifecycle <> 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
END;
$$;
ALTER FUNCTION core.require_active_tenant(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_active_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_active_tenant(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.maybe_failpoint(p_name text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF current_setting('agentdb.failpoint', true) IS NOT DISTINCT FROM p_name THEN
    RAISE EXCEPTION 'failpoint'
      USING ERRCODE = 'P0001',
            DETAIL = p_name;
  END IF;
END;
$$;
ALTER FUNCTION core.maybe_failpoint(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.maybe_failpoint(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.maybe_failpoint(text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.claim_idempotency(
  p_tenant_id uuid,
  p_principal_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.idempotency_records%ROWTYPE;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'Idempotency-Key required');
  END IF;
  SELECT * INTO v_row
    FROM core.idempotency_records
   WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000')
         = COALESCE(p_tenant_id, '00000000-0000-0000-0000-000000000000')
     AND principal_id = p_principal_id
     AND operation = p_operation
     AND idempotency_key = p_idempotency_key
   FOR UPDATE;
  IF FOUND THEN
    IF v_row.request_hash <> p_request_hash THEN
      PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
    END IF;
    RETURN v_row.response_body;
  END IF;
  BEGIN
    INSERT INTO core.idempotency_records (
      id, tenant_id, principal_id, operation, idempotency_key, request_hash, expires_at
    ) VALUES (
      gen_random_uuid(), p_tenant_id, p_principal_id, p_operation, p_idempotency_key,
      p_request_hash, clock_timestamp() + interval '24 hours'
    );
  EXCEPTION
    WHEN unique_violation THEN
      SELECT * INTO v_row
        FROM core.idempotency_records
       WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000')
             = COALESCE(p_tenant_id, '00000000-0000-0000-0000-000000000000')
         AND principal_id = p_principal_id
         AND operation = p_operation
         AND idempotency_key = p_idempotency_key
       FOR UPDATE;
      IF v_row.request_hash <> p_request_hash THEN
        PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
      END IF;
      RETURN v_row.response_body;
  END;
  RETURN NULL;
END;
$$;
ALTER FUNCTION core.claim_idempotency(uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_idempotency(uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.claim_idempotency(uuid, uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.finish_idempotency(
  p_tenant_id uuid,
  p_principal_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_status integer,
  p_body jsonb,
  p_resource_type text,
  p_resource_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  UPDATE core.idempotency_records
     SET response_status = p_status,
         response_body = p_body,
         resource_type = p_resource_type,
         resource_id = p_resource_id
   WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000')
         = COALESCE(p_tenant_id, '00000000-0000-0000-0000-000000000000')
     AND principal_id = p_principal_id
     AND operation = p_operation
     AND idempotency_key = p_idempotency_key;
END;
$$;
ALTER FUNCTION core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_object_id uuid,
  p_object_role text,
  p_stream_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS bytea
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_accepted timestamptz := clock_timestamp();
  v_actor uuid := core.current_principal_id();
  v_correlation uuid;
  v_record jsonb;
  v_hash bytea;
  v_prev bytea;
  v_position bigint;
  v_stream_hash bytea;
BEGIN
  IF v_actor IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  SELECT correlation_id INTO v_correlation
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
  v_record := core.event_record_json(
    p_event_id, p_type_key, 1, p_tenant_id, v_actor, v_actor,
    v_accepted, v_accepted, v_correlation, p_causation_id, p_payload,
    p_idempotency_key, p_source_identity
  );
  v_hash := core.event_record_hash(v_record);
  INSERT INTO core.events (
    tenant_id, event_id, type_key, type_version, actor_principal_id, effective_principal_id,
    occurred_at, accepted_at, correlation_id, causation_id, payload, record_hash,
    idempotency_key, source_identity
  ) VALUES (
    p_tenant_id, p_event_id, p_type_key, 1, v_actor, v_actor,
    v_accepted, v_accepted, v_correlation, p_causation_id, COALESCE(p_payload, '{}'::jsonb),
    v_hash, p_idempotency_key, p_source_identity
  );
  IF p_object_id IS NOT NULL THEN
    INSERT INTO core.event_objects (tenant_id, event_id, object_id, role_name)
    VALUES (p_tenant_id, p_event_id, p_object_id, COALESCE(p_object_role, 'subject'));
  END IF;
  IF p_stream_id IS NOT NULL THEN
    SELECT current_hash, current_position
      INTO v_prev, v_position
      FROM core.event_streams
     WHERE stream_id = p_stream_id
     FOR UPDATE;
    IF v_prev IS NULL THEN
      PERFORM core.fail_closed('not_found', 'stream');
    END IF;
    v_position := v_position + 1;
    v_stream_hash := core.event_stream_hash(v_prev, v_hash, p_stream_id, v_position);
    INSERT INTO core.event_stream_entries (
      tenant_id, stream_id, event_id, position, stream_hash
    ) VALUES (p_tenant_id, p_stream_id, p_event_id, v_position, v_stream_hash);
    UPDATE core.event_streams
       SET current_position = v_position,
           current_hash = v_stream_hash,
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE stream_id = p_stream_id;
  END IF;
  RETURN v_hash;
END;
$$;
ALTER FUNCTION core.append_event(
  uuid, uuid, text, jsonb, uuid, text, uuid, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_event(
  uuid, uuid, text, jsonb, uuid, text, uuid, text, text, uuid
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.append_event(
  uuid, uuid, text, jsonb, uuid, text, uuid, text, text, uuid
) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.write_outbox(p_tenant_id uuid, p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO core.outbox_messages (
    tenant_id, outbox_id, destination, payload, lifecycle
  ) VALUES (
    p_tenant_id, v_id, 'event.published', p_payload, 'pending'
  );
  RETURN v_id;
END;
$$;
ALTER FUNCTION core.write_outbox(uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.write_outbox(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.write_outbox(uuid, jsonb) TO agentdb_api, agentdb_coordinator;
