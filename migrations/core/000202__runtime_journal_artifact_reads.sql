-- Continue to recognize the immutable v1 positions. A v2 journal is opaque:
-- only its exact index commitment and explicit compact grants authorize reads.
-- Migration 193's pinned checkpoint, lineage and execution-output checks remain.
ALTER FUNCTION core.runtime_checkpoint_artifact_refs(jsonb)
  RENAME TO runtime_checkpoint_artifact_refs_v1;
REVOKE ALL ON FUNCTION core.runtime_checkpoint_artifact_refs_v1(jsonb)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.runtime_v2_artifact_ref_valid(p_ref jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
BEGIN
  IF jsonb_typeof(p_ref) IS DISTINCT FROM 'object'
     OR p_ref - ARRAY['id', 'mime_type', 'size', 'metadata'] <> '{}'::jsonb
     OR jsonb_typeof(p_ref -> 'id') IS DISTINCT FROM 'string'
     OR (p_ref ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR p_ref ->> 'mime_type' IS DISTINCT FROM 'application/json'
     OR jsonb_typeof(p_ref -> 'metadata') IS DISTINCT FROM 'object'
     OR (p_ref -> 'metadata') - 'hash' <> '{}'::jsonb
     OR jsonb_typeof(p_ref #> '{metadata,hash}') IS DISTINCT FROM 'string'
     OR (p_ref #>> '{metadata,hash}') !~ '^[0-9a-f]{64}$'
     OR jsonb_typeof(p_ref -> 'size') IS DISTINCT FROM 'number'
     OR (p_ref ->> 'size') !~ '^(0|[1-9][0-9]{0,6})$' THEN
    RETURN false;
  END IF;
  RETURN (p_ref ->> 'size')::bigint <= 1048576;
END;
$$;

CREATE FUNCTION core.runtime_v2_grants_valid(p_grants jsonb, p_index_id text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  v_grant jsonb;
  v_previous text;
  v_ref jsonb;
BEGIN
  IF jsonb_typeof(p_grants) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_grants) > 400 THEN RETURN false; END IF;
  FOR v_grant IN SELECT value FROM jsonb_array_elements(p_grants) LOOP
    IF jsonb_typeof(v_grant) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
    IF jsonb_array_length(v_grant) <> 3 THEN RETURN false; END IF;
    v_ref := jsonb_build_object('id', v_grant -> 0, 'mime_type', 'application/json',
      'size', v_grant -> 2, 'metadata', jsonb_build_object('hash', v_grant -> 1));
    IF NOT core.runtime_v2_artifact_ref_valid(v_ref)
       OR v_grant ->> 0 = p_index_id
       OR (v_previous IS NOT NULL AND (v_grant ->> 0) COLLATE "C" <= v_previous COLLATE "C") THEN
      RETURN false;
    END IF;
    v_previous := v_grant ->> 0;
  END LOOP;
  RETURN true;
END;
$$;

CREATE FUNCTION core.runtime_checkpoint_artifact_refs(p_payload jsonb)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
  v_runtime jsonb := p_payload -> 'runtime';
  v_grant jsonb;
BEGIN
  IF p_payload ->> 'format' IS DISTINCT FROM 'agentdb.checkpoint.v2' THEN RETURN; END IF;
  IF v_runtime ->> 'format' = 'cogit.runtime.continuation.v1' THEN
    RETURN QUERY SELECT * FROM core.runtime_checkpoint_artifact_refs_v1(p_payload);
    RETURN;
  END IF;
  IF v_runtime ->> 'format' IS DISTINCT FROM 'cogit.runtime.continuation.v2'
     OR p_payload #>> '{cursor,kind}' IS DISTINCT FROM 'cogit.runtime.continuation.v2'
     OR jsonb_typeof(v_runtime -> 'revision') IS DISTINCT FROM 'number'
     OR (v_runtime ->> 'revision') !~ '^(0|[1-9][0-9]{0,9})$'
     OR p_payload #>> '{cursor,value}' IS DISTINCT FROM v_runtime ->> 'revision'
     OR NOT core.runtime_v2_artifact_ref_valid(v_runtime -> 'index') THEN
    RETURN;
  END IF;
  IF (v_runtime ->> 'revision')::bigint > 1000000000
     OR (v_runtime #>> '{index,size}')::bigint = 0 THEN RETURN; END IF;
  -- Validate the entire list before yielding even the index: malformed tails
  -- cannot turn a partially accepted prefix into read authority.
  IF NOT core.runtime_v2_grants_valid(v_runtime -> 'artifacts', v_runtime #>> '{index,id}') THEN
    RETURN;
  END IF;
  RETURN NEXT v_runtime -> 'index';
  FOR v_grant IN SELECT value FROM jsonb_array_elements(v_runtime -> 'artifacts') LOOP
    RETURN NEXT jsonb_build_object('id', v_grant -> 0, 'mime_type', 'application/json',
      'size', v_grant -> 2, 'metadata', jsonb_build_object('hash', v_grant -> 1));
  END LOOP;
END;
$$;

ALTER FUNCTION core.runtime_v2_artifact_ref_valid(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.runtime_v2_grants_valid(jsonb, text) OWNER TO agentdb_owner;
ALTER FUNCTION core.runtime_checkpoint_artifact_refs(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.runtime_v2_artifact_ref_valid(jsonb),
  core.runtime_v2_grants_valid(jsonb, text), core.runtime_checkpoint_artifact_refs(jsonb)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

-- Advertise this server's continuation capability only through the existing
-- authenticated, exact-cohort readiness function; keep its authority checks.
ALTER FUNCTION core.get_module_readiness(uuid)
  RENAME TO get_module_readiness_without_runtime_journal;
REVOKE ALL ON FUNCTION core.get_module_readiness_without_runtime_journal(uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE FUNCTION core.get_module_readiness(p_install uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN core.get_module_readiness_without_runtime_journal(p_install)
    || jsonb_build_object('runtimeContinuationFormats', jsonb_build_array(
      'cogit.runtime.continuation.v1', 'cogit.runtime.continuation.v2'));
END;
$$;
ALTER FUNCTION core.get_module_readiness(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_readiness(uuid) TO agentdb_api;

-- Preserve the existing schema compatibility surface; advertise v2 through
-- authenticated readiness and record this additive API contract's digest.
UPDATE core.component_versions
   SET version = '303f1b7d262424adac43c942456e5d21fdbe395402089317aa17b6ce7bb69c39', recorded_at = clock_timestamp()
 WHERE component = 'openapi';
