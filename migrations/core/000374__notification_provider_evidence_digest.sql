-- Provider evidence retains its authenticated expected digest through bounded allocation.
-- This preserves the notification-only source/dispatch checks and artifact ownership.
CREATE OR REPLACE FUNCTION core.cmd_allocate_provider_evidence(p_attempt uuid,p_generation integer,p_sha256 text,p_bytes bigint,p_key text,p_hash bytea,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_upload uuid:=gen_random_uuid(); v_result jsonb;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  IF v_attempt.generation IS DISTINCT FROM p_generation OR p_bytes IS NULL OR p_bytes NOT BETWEEN 0 AND 1000000 THEN PERFORM core.fail_closed('validation_failed','provider evidence'); END IF;
  PERFORM core.require_sha256(p_sha256);
  UPDATE core.request_contexts SET scope='tenant',tenant_id=v_attempt.tenant_id WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
  v_result:=core.cmd_allocate_artifact_upload(v_upload,'application/json','restricted',p_sha256,p_bytes,p_key,p_hash);
  UPDATE core.artifact_uploads SET provider_attempt_id=p_attempt,sha256=decode(p_sha256,'hex')
    WHERE tenant_id=v_attempt.tenant_id AND upload_id=(v_result->>'uploadId')::uuid;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_allocate_provider_evidence(uuid,integer,text,bigint,text,bytea,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_provider_evidence(uuid,integer,text,bigint,text,bytea,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_provider_evidence(uuid,integer,text,bigint,text,bytea,text) TO agentdb_api;
