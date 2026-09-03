-- agentdb-event-v1 record and stream commitments. Byte-identical with Node.

CREATE FUNCTION core.rfc8785_jsonb(value jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
DECLARE
  kind text;
  key text;
  elem jsonb;
  parts text[] := ARRAY[]::text[];
BEGIN
  kind := jsonb_typeof(value);
  IF kind = 'null' THEN
    RETURN 'null';
  ELSIF kind = 'boolean' THEN
    RETURN value::text;
  ELSIF kind = 'number' THEN
    RETURN value::text;
  ELSIF kind = 'string' THEN
    RETURN to_json(value #>> '{}')::text;
  ELSIF kind = 'array' THEN
    FOR elem IN SELECT jsonb_array_elements(value)
    LOOP
      parts := array_append(parts, core.rfc8785_jsonb(elem));
    END LOOP;
    RETURN '[' || array_to_string(parts, ',') || ']';
  ELSIF kind = 'object' THEN
    FOR key IN SELECT k FROM jsonb_object_keys(value) AS k ORDER BY k
    LOOP
      parts := array_append(
        parts,
        to_json(key)::text || ':' || core.rfc8785_jsonb(value -> key)
      );
    END LOOP;
    RETURN '{' || array_to_string(parts, ',') || '}';
  END IF;
  RAISE EXCEPTION 'unsupported jsonb type';
END;
$$;
ALTER FUNCTION core.rfc8785_jsonb(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.rfc8785_jsonb(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.rfc8785_jsonb(jsonb) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.rfc3339_millis(ts timestamptz)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT to_char(
    date_trunc('milliseconds', ts) AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
  );
$$;
ALTER FUNCTION core.rfc3339_millis(timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.rfc3339_millis(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.rfc3339_millis(timestamptz) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.event_record_json(
  p_event_id uuid,
  p_type_key text,
  p_type_version integer,
  p_tenant_id uuid,
  p_actor_principal_id uuid,
  p_effective_principal_id uuid,
  p_occurred_at timestamptz,
  p_accepted_at timestamptz,
  p_correlation_id uuid,
  p_causation_id uuid,
  p_payload jsonb,
  p_idempotency_key text,
  p_source_identity text
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'acceptedAt', core.rfc3339_millis(p_accepted_at),
    'actorPrincipalId', p_actor_principal_id,
    'causationId', p_causation_id,
    'correlationId', p_correlation_id,
    'effectivePrincipalId', p_effective_principal_id,
    'eventId', p_event_id,
    'idempotencyKey', p_idempotency_key,
    'occurredAt', core.rfc3339_millis(p_occurred_at),
    'payload', COALESCE(p_payload, '{}'::jsonb),
    'sourceIdentity', p_source_identity,
    'tenantId', p_tenant_id,
    'typeKey', p_type_key,
    'typeVersion', p_type_version
  );
$$;
ALTER FUNCTION core.event_record_json(
  uuid, text, integer, uuid, uuid, uuid, timestamptz, timestamptz, uuid, uuid, jsonb, text, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.event_record_json(
  uuid, text, integer, uuid, uuid, uuid, timestamptz, timestamptz, uuid, uuid, jsonb, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.event_record_json(
  uuid, text, integer, uuid, uuid, uuid, timestamptz, timestamptz, uuid, uuid, jsonb, text, text
) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.event_record_hash(record_json jsonb)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT sha256(
    convert_to('agentdb.event.record.v1', 'UTF8')
      || decode('00', 'hex')
      || convert_to(core.rfc8785_jsonb(record_json), 'UTF8')
  );
$$;
ALTER FUNCTION core.event_record_hash(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.event_record_hash(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.event_record_hash(jsonb) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.event_stream_hash(
  p_previous_hash bytea,
  p_record_hash bytea,
  p_stream_id uuid,
  p_position bigint
)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT sha256(
    convert_to('agentdb.event.stream.v1', 'UTF8')
      || decode('00', 'hex')
      || p_previous_hash
      || p_record_hash
      || uuid_send(p_stream_id)
      || int8send(p_position)
  );
$$;
ALTER FUNCTION core.event_stream_hash(bytea, bytea, uuid, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.event_stream_hash(bytea, bytea, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.event_stream_hash(bytea, bytea, uuid, bigint)
  TO agentdb_api, agentdb_coordinator;
