-- Finalized action payloads, attempt-scoped reads, and single-use provider authority.
ALTER TABLE core.actions ADD COLUMN input_artifact_id uuid;
ALTER TABLE core.actions ADD COLUMN input_attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE core.actions ADD CONSTRAINT actions_input_artifact_fk
  FOREIGN KEY (tenant_id, input_artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id);

CREATE TABLE core.action_work_bindings (
  tenant_id uuid NOT NULL, action_id uuid NOT NULL, work_item_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, action_id, work_item_id),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id)
);
ALTER TABLE core.action_work_bindings OWNER TO agentdb_owner;
REVOKE ALL ON core.action_work_bindings FROM PUBLIC, agentdb_api, agentdb_coordinator;

-- Host configuration: aliases for the same external writer MUST share resource_key.
CREATE TABLE core.provider_account_resources (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id), provider text NOT NULL,
  credential_account text NOT NULL, resource_key text NOT NULL CHECK (length(resource_key) BETWEEN 1 AND 256),
  PRIMARY KEY (tenant_id, provider, credential_account)
);
ALTER TABLE core.provider_account_resources OWNER TO agentdb_owner;
REVOKE ALL ON core.provider_account_resources FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE TABLE core.provider_resource_ownership (
  resource_key text PRIMARY KEY, tenant_id uuid NOT NULL, action_id uuid NOT NULL,
  attempt_id uuid NOT NULL, quarantined boolean NOT NULL DEFAULT false,
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.action_attempts (tenant_id, attempt_id)
);
ALTER TABLE core.provider_resource_ownership OWNER TO agentdb_owner;
REVOKE ALL ON core.provider_resource_ownership FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE TABLE core.provider_dispatch_authorities (
  tenant_id uuid NOT NULL, attempt_id uuid NOT NULL, token_hash bytea NOT NULL,
  resource_key text NOT NULL, expires_at timestamptz NOT NULL,
  consumed_at timestamptz, receipt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.action_attempts (tenant_id, attempt_id),
  CHECK (octet_length(token_hash)=32)
);
ALTER TABLE core.provider_dispatch_authorities OWNER TO agentdb_owner;
REVOKE ALL ON core.provider_dispatch_authorities FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE TABLE core.action_evidence_artifacts (
  tenant_id uuid NOT NULL, action_id uuid NOT NULL, attempt_id uuid NOT NULL, artifact_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, action_id, attempt_id, artifact_id),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.action_attempts (tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, artifact_id) REFERENCES core.artifacts (tenant_id, artifact_id)
);
ALTER TABLE core.action_evidence_artifacts OWNER TO agentdb_owner;
REVOKE ALL ON core.action_evidence_artifacts FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.artifact_commitment(p_tenant uuid, p_artifact uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_build_object('artifactId',artifact_id,'sha256',encode(sha256,'hex'),
    'byteLength',byte_length,'mediaType',media_type)
  FROM core.artifacts WHERE tenant_id=p_tenant AND artifact_id=p_artifact;
$$;
ALTER FUNCTION core.artifact_commitment(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.artifact_commitment(uuid,uuid) FROM PUBLIC;

ALTER FUNCTION core.action_json(core.actions) RENAME TO action_json_without_artifacts;
CREATE FUNCTION core.action_json(p_row core.actions) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT core.action_json_without_artifacts(p_row) || jsonb_strip_nulls(jsonb_build_object(
    'inputArtifact',core.artifact_commitment(p_row.tenant_id,p_row.input_artifact_id),
    'inputAttachments',p_row.input_attachments,
    'evidenceArtifacts',COALESCE((SELECT jsonb_agg(core.artifact_commitment(e.tenant_id,e.artifact_id) ORDER BY e.artifact_id)
      FROM (SELECT DISTINCT tenant_id,artifact_id FROM core.action_evidence_artifacts
        WHERE tenant_id=p_row.tenant_id AND action_id=p_row.action_id AND attempt_id=p_row.current_attempt_id) e),'[]'::jsonb)));
$$;
ALTER FUNCTION core.action_json(core.actions) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.action_json(core.actions) FROM PUBLIC;

ALTER FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea)
  RENAME TO prepare_action_without_artifacts;
REVOKE ALL ON FUNCTION core.prepare_action_without_artifacts(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_prepare_action(
  p_action_id uuid,p_provider text,p_credential_account text,p_operation text,p_action_key text,
  p_input_sha256 text,p_case_id uuid,p_execution_id uuid,p_compensates_action_id uuid,p_generation integer,
  p_idempotency_key text,p_request_hash bytea,p_input_artifact_id uuid DEFAULT NULL,p_input_attachments jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_scope text:=core.current_scope(); v_exec core.executions%ROWTYPE;
  v_art core.artifacts%ROWTYPE; v_refs jsonb; v_ref jsonb; v_result jsonb; v_action core.actions%ROWTYPE;
BEGIN
  IF v_scope='worker' THEN
    SELECT * INTO v_exec FROM core.executions WHERE execution_id=p_execution_id;
    IF v_exec.execution_id IS NULL OR NOT EXISTS (SELECT 1 FROM core.request_contexts
      WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND attempt_id=v_exec.attempt_id)
      THEN PERFORM core.fail_closed('stale_attempt','action execution'); END IF;
    PERFORM core.require_current_attempt(v_exec.attempt_id,p_generation);
    IF v_exec.lifecycle<>'running' THEN PERFORM core.fail_closed('stale_attempt','action execution'); END IF;
    v_tenant:=v_exec.tenant_id;
    IF NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_tenant AND principal_id=core.current_principal_id() AND capability='action.execute' AND revoked_at IS NULL) THEN PERFORM core.fail_closed('capability_not_installed','action.execute'); END IF;
  ELSIF v_scope<>'tenant' THEN PERFORM core.fail_closed('permission_denied','scope'); END IF;
  IF p_input_artifact_id IS NULL AND p_input_attachments<>'[]'::jsonb THEN
    PERFORM core.fail_closed('validation_failed','action manifest required'); END IF;
  IF p_input_artifact_id IS NOT NULL THEN
    UPDATE core.request_contexts SET scope='tenant',tenant_id=v_tenant
      WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
    v_refs:=core.validate_input_attachments(p_input_attachments);
    PERFORM core.lock_finalized_artifact(v_tenant,p_input_artifact_id);
    SELECT * INTO v_art FROM core.artifacts WHERE tenant_id=v_tenant AND artifact_id=p_input_artifact_id;
    IF v_art.sha256 IS DISTINCT FROM core.require_sha256(p_input_sha256)
      OR v_art.media_type<>'application/json' OR v_art.byte_length>1000000 THEN
      PERFORM core.fail_closed('validation_failed','action manifest commitment'); END IF;
    UPDATE core.request_contexts SET scope=v_scope,tenant_id=CASE WHEN v_scope='worker' THEN NULL ELSE v_tenant END
      WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
    IF v_scope='worker' THEN
      FOR v_ref IN SELECT value FROM jsonb_array_elements(v_refs || jsonb_build_array(jsonb_build_object('artifactId',p_input_artifact_id))) LOOP
        IF NOT EXISTS (SELECT 1 FROM core.artifact_links l WHERE l.tenant_id=v_tenant
          AND l.object_id=v_exec.run_id AND l.artifact_id=(v_ref->>'artifactId')::uuid
          AND l.rel IN ('input','input_attachment','evidence')) THEN
          PERFORM core.fail_closed('not_found','action artifact authority'); END IF;
      END LOOP;
    END IF;
  ELSE v_refs:='[]'::jsonb; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text||p_provider||p_credential_account||p_operation||p_action_key,1));
  v_result:=core.prepare_action_without_artifacts(p_action_id,p_provider,p_credential_account,p_operation,p_action_key,
    p_input_sha256,p_case_id,p_execution_id,p_compensates_action_id,p_generation,p_idempotency_key,p_request_hash);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_tenant AND action_id=(v_result->>'actionId')::uuid FOR UPDATE;
  IF v_action.input_artifact_id IS NOT NULL AND (v_action.input_artifact_id IS DISTINCT FROM p_input_artifact_id
    OR v_action.input_attachments IS DISTINCT FROM v_refs) THEN PERFORM core.fail_closed('idempotency_conflict','action artifacts'); END IF;
  IF v_action.input_artifact_id IS NULL AND p_input_artifact_id IS NOT NULL THEN
    IF v_action.action_id<>p_action_id THEN PERFORM core.fail_closed('idempotency_conflict','action manifest binding'); END IF;
    UPDATE core.actions SET input_artifact_id=p_input_artifact_id,input_attachments=v_refs
      WHERE tenant_id=v_tenant AND action_id=v_action.action_id RETURNING * INTO v_action;
  END IF;
  IF p_input_artifact_id IS NOT NULL THEN
    INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) SELECT v_tenant,gen_random_uuid(),(j->>'artifactId')::uuid,v_action.action_id,'input' FROM jsonb_array_elements(v_refs || jsonb_build_array(jsonb_build_object('artifactId',p_input_artifact_id))) j ON CONFLICT DO NOTHING;
  END IF;
  IF v_scope='worker' THEN INSERT INTO core.action_work_bindings VALUES(v_tenant,v_action.action_id,v_exec.work_item_id) ON CONFLICT DO NOTHING; END IF;
  RETURN core.action_json(v_action);
END; $$;
ALTER FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb) TO agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.cmd_get_worker_action(p_attempt_id uuid,p_action_id uuid,p_token text,
  p_provider text DEFAULT NULL,p_account text DEFAULT NULL,p_operation text DEFAULT NULL,p_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt_id;
  v_attempt:=core.require_current_attempt(p_attempt_id,v_attempt.generation);
  PERFORM core.verify_attempt_credential(core.current_principal_id(),p_token,p_attempt_id,NULL);
  IF NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid()
    AND xact_id=pg_current_xact_id() AND attempt_id=p_attempt_id) THEN PERFORM core.fail_closed('stale_attempt','action claim'); END IF;
  SELECT a.* INTO v_action FROM core.actions a JOIN core.action_work_bindings b USING(tenant_id,action_id)
    WHERE a.tenant_id=v_attempt.tenant_id AND b.work_item_id=v_attempt.work_item_id
      AND ((p_action_id IS NOT NULL AND a.action_id=p_action_id) OR (p_action_id IS NULL AND a.provider=p_provider
        AND a.credential_account=p_account AND a.operation=p_operation AND a.idempotency_key=p_key));
  IF v_action.action_id IS NULL THEN PERFORM core.fail_closed('not_found','action'); END IF;
  RETURN core.action_json(v_action);
END; $$;
ALTER FUNCTION core.cmd_get_worker_action(uuid,uuid,text,text,text,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_worker_action(uuid,uuid,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_worker_action(uuid,uuid,text,text,text,text,text) TO agentdb_api;

-- Configuration is a host operation; workers cannot alter external resource identity.
CREATE FUNCTION core.cmd_configure_provider_resource(p_tenant uuid,p_provider text,p_account text,p_resource text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.adopt_system_context();
  IF p_provider IS NULL OR p_account IS NULL OR p_resource IS NULL THEN PERFORM core.fail_closed('validation_failed','provider resource'); END IF;
  IF EXISTS (SELECT 1 FROM core.provider_account_resources WHERE tenant_id=p_tenant AND provider=p_provider
    AND credential_account=p_account AND resource_key<>p_resource) THEN PERFORM core.fail_closed('idempotency_conflict','immutable provider resource'); END IF;
  INSERT INTO core.provider_account_resources VALUES(p_tenant,p_provider,p_account,p_resource) ON CONFLICT DO NOTHING;
END; $$;
ALTER FUNCTION core.cmd_configure_provider_resource(uuid,text,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_configure_provider_resource(uuid,text,text,text) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_configure_provider_resource(uuid,text,text,text) TO agentdb_coordinator;

CREATE FUNCTION core.require_provider_authority(p_attempt uuid,p_token text)
RETURNS core.action_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_auth core.provider_dispatch_authorities%ROWTYPE; v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id AND action_id=v_attempt.action_id FOR UPDATE;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt FOR UPDATE;
  IF v_auth.attempt_id IS NULL OR v_auth.token_hash<>sha256(convert_to(p_token,'UTF8'))
    THEN PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  IF v_attempt.lifecycle<>'active' OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
    OR v_auth.expires_at<=clock_timestamp() OR v_action.lifecycle NOT IN ('dispatching','reconciliation_required')
    THEN PERFORM core.fail_closed('stale_attempt','provider authority'); END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS(SELECT 1 FROM core.principals WHERE principal_id=v_action.principal_id AND status='active') THEN PERFORM core.fail_closed('permission_denied','provider principal'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_action.tenant_id AND principal_id=v_action.principal_id AND capability='action.execute' AND revoked_at IS NULL) THEN PERFORM core.fail_closed('permission_denied','provider capability'); END IF;
  RETURN v_attempt;
END; $$;
ALTER FUNCTION core.require_provider_authority(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_provider_authority(uuid,text) FROM PUBLIC;

CREATE FUNCTION core.cmd_get_provider_dispatch(p_attempt uuid,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE; v_auth core.provider_dispatch_authorities%ROWTYPE;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id AND action_id=v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt;
  RETURN core.action_json(v_action)||jsonb_build_object('attemptId',p_attempt,'tenantId',v_action.tenant_id,
    'principalId',v_action.principal_id,'generation',v_attempt.generation,'kind',v_attempt.kind,
    'resourceKey',v_auth.resource_key,'expiresAt',v_auth.expires_at,'consumed',v_auth.consumed_at IS NOT NULL,'operationConsumed',EXISTS(SELECT 1 FROM core.provider_dispatch_authorities u JOIN core.action_attempts t USING(tenant_id,attempt_id) WHERE t.tenant_id=v_action.tenant_id AND t.action_id=v_action.action_id AND u.consumed_at IS NOT NULL),'requestScope',CASE WHEN EXISTS(SELECT 1 FROM core.pool_workers w WHERE w.principal_id=v_action.principal_id AND w.status='active') THEN 'worker' ELSE 'tenant' END);
END; $$;
ALTER FUNCTION core.cmd_get_provider_dispatch(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_provider_dispatch(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_provider_dispatch(uuid,text) TO agentdb_api;

CREATE FUNCTION core.cmd_validate_provider_dispatch(p_attempt uuid,p_generation integer,p_sha256 text,p_token text,p_consume boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE; v_auth core.provider_dispatch_authorities%ROWTYPE; v_owned core.provider_resource_ownership%ROWTYPE;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id AND action_id=v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt;
  IF v_attempt.generation IS DISTINCT FROM p_generation OR v_action.input_sha256 IS DISTINCT FROM core.require_sha256(p_sha256)
    THEN PERFORM core.fail_closed('stale_attempt','provider commitment'); END IF;
  SELECT * INTO v_owned FROM core.provider_resource_ownership WHERE resource_key=v_auth.resource_key FOR UPDATE;
  IF v_owned.action_id IS DISTINCT FROM v_action.action_id OR v_owned.tenant_id IS DISTINCT FROM v_action.tenant_id
    OR (v_attempt.kind='dispatch' AND v_owned.attempt_id IS DISTINCT FROM p_attempt)
    THEN PERFORM core.fail_closed('permission_denied','provider resource'); END IF;
  PERFORM core.require_recovery_active();
  IF NOT p_consume THEN RETURN jsonb_build_object('valid',true,'consumed',v_auth.consumed_at IS NOT NULL,'receiptId',v_auth.receipt_id); END IF;
  IF v_attempt.kind<>'dispatch' THEN PERFORM core.fail_closed('permission_denied','reconciliation cannot dispatch'); END IF;
  IF v_auth.consumed_at IS NOT NULL THEN RETURN jsonb_build_object('consumed',false,'receiptId',v_auth.receipt_id); END IF;
  UPDATE core.provider_dispatch_authorities SET consumed_at=clock_timestamp() WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt;
  UPDATE core.provider_resource_ownership SET quarantined=true WHERE resource_key=v_auth.resource_key;
  PERFORM core.append_event(v_action.tenant_id,gen_random_uuid(),'action.dispatch_consumed',
    jsonb_build_object('actionId',v_action.action_id,'attemptId',p_attempt,'generation',p_generation),v_action.action_id,'subject',NULL,NULL,NULL,NULL);
  RETURN jsonb_build_object('consumed',true,'receiptId',v_auth.receipt_id);
END; $$;
ALTER FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean) TO agentdb_api;

CREATE FUNCTION core.cmd_get_provider_artifact(p_attempt uuid,p_artifact uuid,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE; v_art core.artifacts%ROWTYPE;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id AND action_id=v_attempt.action_id;
  IF v_action.input_artifact_id IS DISTINCT FROM p_artifact AND NOT v_action.input_attachments @> jsonb_build_array(jsonb_build_object('artifactId',p_artifact))
    AND NOT EXISTS(SELECT 1 FROM core.action_evidence_artifacts WHERE tenant_id=v_attempt.tenant_id AND action_id=v_action.action_id AND artifact_id=p_artifact)
    THEN PERFORM core.fail_closed('not_found','provider artifact'); END IF;
  PERFORM core.lock_finalized_artifact(v_attempt.tenant_id,p_artifact);
  SELECT * INTO v_art FROM core.artifacts WHERE tenant_id=v_attempt.tenant_id AND artifact_id=p_artifact;
  RETURN core.artifact_commitment(v_attempt.tenant_id,p_artifact)||jsonb_build_object('handle',v_art.storage_uri,'classification',v_art.classification);
END; $$;
ALTER FUNCTION core.cmd_get_provider_artifact(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_provider_artifact(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_provider_artifact(uuid,uuid,text) TO agentdb_api;

ALTER TABLE core.artifact_uploads ADD COLUMN provider_attempt_id uuid;
ALTER TABLE core.artifact_uploads ADD CONSTRAINT artifact_uploads_provider_attempt_fk
  FOREIGN KEY(tenant_id,provider_attempt_id) REFERENCES core.action_attempts(tenant_id,attempt_id);
CREATE FUNCTION core.cmd_allocate_provider_evidence(p_attempt uuid,p_generation integer,p_sha256 text,p_bytes bigint,p_key text,p_hash bytea,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_upload uuid:=gen_random_uuid(); v_result jsonb;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  IF v_attempt.generation IS DISTINCT FROM p_generation OR p_bytes IS NULL OR p_bytes NOT BETWEEN 0 AND 1000000 THEN PERFORM core.fail_closed('validation_failed','provider evidence'); END IF;
  PERFORM core.require_sha256(p_sha256);
  UPDATE core.request_contexts SET scope='tenant',tenant_id=v_attempt.tenant_id WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
  v_result:=core.cmd_allocate_artifact_upload(v_upload,'application/json','restricted',NULL,p_bytes,p_key,p_hash);
  UPDATE core.artifact_uploads SET provider_attempt_id=p_attempt,sha256=decode(p_sha256,'hex')
    WHERE tenant_id=v_attempt.tenant_id AND upload_id=(v_result->>'uploadId')::uuid;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_allocate_provider_evidence(uuid,integer,text,bigint,text,bytea,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_provider_evidence(uuid,integer,text,bigint,text,bytea,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_provider_evidence(uuid,integer,text,bigint,text,bytea,text) TO agentdb_api;

CREATE FUNCTION core.cmd_finalize_provider_evidence(p_attempt uuid,p_generation integer,p_upload uuid,p_sha256 text,p_bytes bigint,p_key text,p_hash bytea,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_result jsonb; v_artifact uuid;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  IF v_attempt.generation IS DISTINCT FROM p_generation OR p_bytes IS NULL OR p_bytes NOT BETWEEN 0 AND 1000000 THEN PERFORM core.fail_closed('validation_failed','provider evidence'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.artifact_uploads WHERE tenant_id=v_attempt.tenant_id AND upload_id=p_upload AND provider_attempt_id=p_attempt)
    THEN PERFORM core.fail_closed('not_found','provider upload'); END IF;
  IF (SELECT count(*) FROM core.action_evidence_artifacts WHERE tenant_id=v_attempt.tenant_id AND action_id=v_attempt.action_id)>=128
    THEN PERFORM core.fail_closed('validation_failed','provider evidence count'); END IF;
  UPDATE core.request_contexts SET scope='tenant',tenant_id=v_attempt.tenant_id WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
  v_result:=core.cmd_finalize_artifact_upload(p_upload,gen_random_uuid(),p_sha256,p_bytes,p_key,p_hash);
  v_artifact:=(v_result->>'artifactId')::uuid;
  INSERT INTO core.action_evidence_artifacts VALUES(v_attempt.tenant_id,v_attempt.action_id,p_attempt,v_artifact) ON CONFLICT DO NOTHING;
  INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v_attempt.tenant_id,gen_random_uuid(),v_artifact,v_attempt.action_id,'evidence') ON CONFLICT DO NOTHING;
  RETURN core.artifact_commitment(v_attempt.tenant_id,v_artifact);
END; $$;
ALTER FUNCTION core.cmd_finalize_provider_evidence(uuid,integer,uuid,text,bigint,text,bytea,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_provider_evidence(uuid,integer,uuid,text,bigint,text,bytea,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_provider_evidence(uuid,integer,uuid,text,bigint,text,bytea,text) TO agentdb_api;

CREATE FUNCTION core.expire_provider_dispatches() RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_row record;
BEGIN
  FOR v_row IN SELECT a.tenant_id,a.action_id,a.current_attempt_id,u.consumed_at,u.resource_key FROM core.actions a
    JOIN core.action_attempts t ON t.tenant_id=a.tenant_id AND t.attempt_id=a.current_attempt_id
    JOIN core.provider_dispatch_authorities u ON u.tenant_id=t.tenant_id AND u.attempt_id=t.attempt_id
    WHERE t.lifecycle='active' AND u.expires_at<=clock_timestamp() FOR UPDATE OF a SKIP LOCKED
  LOOP
    UPDATE core.action_attempts SET lifecycle='failed',outcome='unknown',completed_at=clock_timestamp() WHERE tenant_id=v_row.tenant_id AND attempt_id=v_row.current_attempt_id;
    UPDATE core.actions SET lifecycle='unknown',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=v_row.tenant_id AND action_id=v_row.action_id;
    DELETE FROM core.provider_resource_ownership WHERE resource_key=v_row.resource_key AND NOT quarantined;
    PERFORM core.append_action_attributed_event(v_row.tenant_id,gen_random_uuid(),'action.unknown',jsonb_build_object('actionId',v_row.action_id,'attemptId',v_row.current_attempt_id),v_row.action_id,'[]'::jsonb,'internal',1,NULL,NULL,'action:expired:'||v_row.current_attempt_id::text,NULL);
  END LOOP;
END; $$;
ALTER FUNCTION core.expire_provider_dispatches() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.expire_provider_dispatches() FROM PUBLIC;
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
  v_resource text; v_token text;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  PERFORM core.expire_provider_dispatches();
  FOR v_action IN
    SELECT a.*
      FROM core.actions a
     WHERE a.lifecycle IN ('prepared', 'approved', 'retry_authorized')
       AND ((a.input_artifact_id IS NULL AND NOT EXISTS(SELECT 1 FROM core.provider_account_resources c WHERE c.tenant_id=a.tenant_id AND c.provider=a.provider AND c.credential_account=a.credential_account))
         OR (a.input_artifact_id IS NOT NULL AND EXISTS(SELECT 1 FROM core.provider_account_resources c WHERE c.tenant_id=a.tenant_id AND c.provider=a.provider AND c.credential_account=a.credential_account AND NOT EXISTS(SELECT 1 FROM core.provider_resource_ownership r WHERE r.resource_key=c.resource_key))))
     ORDER BY a.created_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    v_resource:=NULL; v_token:=NULL;
    IF v_action.input_artifact_id IS NOT NULL THEN
      SELECT resource_key INTO v_resource FROM core.provider_account_resources WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider AND credential_account=v_action.credential_account;
      IF v_resource IS NULL THEN CONTINUE; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(v_resource,2));
      IF EXISTS(SELECT 1 FROM core.provider_resource_ownership WHERE resource_key=v_resource) THEN CONTINUE; END IF;
    ELSIF EXISTS(SELECT 1 FROM core.provider_account_resources WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider AND credential_account=v_action.credential_account) THEN CONTINUE; END IF;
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
    IF v_resource IS NOT NULL THEN
      v_token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
      INSERT INTO core.provider_dispatch_authorities(tenant_id,attempt_id,token_hash,resource_key,expires_at) VALUES(v_action.tenant_id,v_attempt,sha256(convert_to(v_token,'UTF8')),v_resource,clock_timestamp()+interval '5 minutes');
      INSERT INTO core.provider_resource_ownership VALUES(v_resource,v_action.tenant_id,v_action.action_id,v_attempt,false);
    END IF;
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
      'inputSha256', encode(v_action.input_sha256, 'hex'), 'dispatchToken',v_token
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_action_dispatch(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_dispatch(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_dispatch(integer)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_claim_action_reconcile(p_limit integer)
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
  v_resource text; v_token text;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  PERFORM core.expire_provider_dispatches();
  FOR v_action IN
    SELECT a.* FROM core.actions a
     WHERE a.lifecycle = 'reconciliation_required'
       AND (a.input_artifact_id IS NULL OR EXISTS(SELECT 1 FROM core.provider_account_resources c WHERE c.tenant_id=a.tenant_id AND c.provider=a.provider AND c.credential_account=a.credential_account AND NOT EXISTS(SELECT 1 FROM core.provider_resource_ownership r WHERE r.resource_key=c.resource_key AND (r.tenant_id<>a.tenant_id OR r.action_id<>a.action_id))))
       AND NOT EXISTS(SELECT 1 FROM core.action_attempts current WHERE current.tenant_id=a.tenant_id AND current.attempt_id=a.current_attempt_id AND current.lifecycle='active')
     ORDER BY a.updated_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    v_resource:=NULL; v_token:=NULL;
    IF v_action.input_artifact_id IS NOT NULL THEN
      SELECT resource_key INTO v_resource FROM core.provider_account_resources WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider AND credential_account=v_action.credential_account;
      IF v_resource IS NULL THEN CONTINUE; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(v_resource,2));
      IF EXISTS(SELECT 1 FROM core.provider_resource_ownership WHERE resource_key=v_resource AND (tenant_id<>v_action.tenant_id OR action_id<>v_action.action_id)) THEN CONTINUE; END IF;
    END IF;
    SELECT COALESCE(MAX(generation), 0) + 1 INTO v_generation
      FROM core.action_attempts
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
       AND kind = 'reconciliation';
    v_attempt := gen_random_uuid();
    INSERT INTO core.action_attempts (
      tenant_id, attempt_id, action_id, kind, generation, lifecycle
    ) VALUES (
      v_action.tenant_id, v_attempt, v_action.action_id, 'reconciliation', v_generation, 'active'
    );
    UPDATE core.actions
       SET current_attempt_id = v_attempt, version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id;
    IF v_resource IS NOT NULL THEN
      v_token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
      INSERT INTO core.provider_dispatch_authorities(tenant_id,attempt_id,token_hash,resource_key,expires_at) VALUES(v_action.tenant_id,v_attempt,sha256(convert_to(v_token,'UTF8')),v_resource,clock_timestamp()+interval '5 minutes');
      INSERT INTO core.provider_resource_ownership VALUES(v_resource,v_action.tenant_id,v_action.action_id,v_attempt,false) ON CONFLICT DO NOTHING;
    END IF;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'actionId', v_action.action_id,
      'tenantId', v_action.tenant_id,
      'attemptId', v_attempt,
      'generation', v_generation,
      'provider', v_action.provider,
      'operation', v_action.operation,
      'credentialAccount', v_action.credential_account,
      'idempotencyKey', v_action.idempotency_key,'inputSha256',encode(v_action.input_sha256,'hex'),'dispatchToken',v_token
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_action_reconcile(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_reconcile(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_reconcile(integer)
  TO agentdb_api, agentdb_coordinator;


-- Preserve the existing result lifecycle, with evidence and uncertainty constraints.
ALTER FUNCTION core.cmd_record_action_result(uuid,uuid,integer,text,text) RENAME TO record_action_result_without_authority;
REVOKE ALL ON FUNCTION core.record_action_result_without_authority(uuid,uuid,integer,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_record_action_result(p_action uuid,p_attempt uuid,p_generation integer,p_lifecycle text,p_outcome text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_action core.actions%ROWTYPE; v_auth core.provider_dispatch_authorities%ROWTYPE; v_result jsonb;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id=p_action FOR UPDATE;
  IF v_action.input_artifact_id IS NOT NULL THEN
    SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id=v_action.tenant_id AND attempt_id=p_attempt;
    IF v_auth.attempt_id IS NULL THEN PERFORM core.fail_closed('stale_attempt','provider dispatch'); END IF;
    IF p_lifecycle='succeeded' AND v_auth.consumed_at IS NULL THEN p_lifecycle:='unknown'; END IF;
    IF p_lifecycle IN ('succeeded','failed') AND NOT EXISTS(SELECT 1 FROM core.action_evidence_artifacts
      WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND attempt_id=p_attempt) THEN p_lifecycle:='unknown'; END IF;
    IF p_lifecycle='unknown' THEN p_outcome:='unknown'; END IF;
  END IF;
  v_result:=core.record_action_result_without_authority(p_action,p_attempt,p_generation,p_lifecycle,p_outcome);
  IF v_action.input_artifact_id IS NOT NULL AND p_lifecycle IN ('succeeded','failed') THEN
    DELETE FROM core.provider_resource_ownership WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND attempt_id=p_attempt;
  END IF;
  PERFORM core.wake_processing_for_action(p_action);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_record_action_result(uuid,uuid,integer,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_result(uuid,uuid,integer,text,text) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_result(uuid,uuid,integer,text,text) TO agentdb_coordinator;

ALTER FUNCTION core.cmd_record_action_reconciliation(uuid,uuid,integer,text) RENAME TO record_action_reconciliation_without_authority;
REVOKE ALL ON FUNCTION core.record_action_reconciliation_without_authority(uuid,uuid,integer,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_record_action_reconciliation(p_action uuid,p_attempt uuid,p_generation integer,p_outcome text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_action core.actions%ROWTYPE; v_result jsonb;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id=p_action FOR UPDATE;
  IF v_action.input_artifact_id IS NOT NULL THEN
    IF p_outcome IN ('applied','not_applied') AND NOT EXISTS(SELECT 1 FROM core.action_evidence_artifacts
      WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND attempt_id=p_attempt) THEN p_outcome:='unknown'; END IF;
    -- Readback alone cannot prove that an old consumed executor can no longer write.
    IF p_outcome='not_applied' AND EXISTS(SELECT 1 FROM core.provider_resource_ownership
      WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND quarantined) THEN p_outcome:='unknown'; END IF;
  END IF;
  v_result:=core.record_action_reconciliation_without_authority(p_action,p_attempt,p_generation,p_outcome);
  DELETE FROM core.provider_resource_ownership WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND NOT quarantined;
  PERFORM core.wake_processing_for_action(p_action);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_record_action_reconciliation(uuid,uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_action_reconciliation(uuid,uuid,integer,text) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_record_action_reconciliation(uuid,uuid,integer,text) TO agentdb_coordinator;

-- Only an operator with host authority can attest that an uncertain executor is stopped.
CREATE FUNCTION core.cmd_confirm_provider_executor_stopped(p_action uuid,p_attempt uuid,p_generation integer,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_action core.actions%ROWTYPE; v_attempt core.action_attempts%ROWTYPE;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE action_id=p_action FOR UPDATE;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE tenant_id=v_action.tenant_id AND attempt_id=p_attempt;
  IF v_attempt.action_id IS DISTINCT FROM p_action OR v_attempt.generation IS DISTINCT FROM p_generation
    OR v_attempt.kind<>'dispatch' OR v_attempt.lifecycle='active' OR length(trim(COALESCE(p_reason,''))) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed','executor stop attestation'); END IF;
  UPDATE core.provider_resource_ownership SET quarantined=false WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND attempt_id=p_attempt;
  PERFORM core.append_event(v_action.tenant_id,gen_random_uuid(),'action.executor_stopped',jsonb_build_object('actionId',p_action,'attemptId',p_attempt,'generation',p_generation,'reason',p_reason),p_action,'subject',NULL,NULL,NULL,NULL);
  IF v_action.lifecycle IN ('succeeded','failed','cancelled','rejected') THEN
    DELETE FROM core.provider_resource_ownership WHERE tenant_id=v_action.tenant_id AND action_id=p_action AND NOT quarantined;
  END IF;
END; $$;
ALTER FUNCTION core.cmd_confirm_provider_executor_stopped(uuid,uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_confirm_provider_executor_stopped(uuid,uuid,integer,text) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_confirm_provider_executor_stopped(uuid,uuid,integer,text) TO agentdb_coordinator;

ALTER FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea) RENAME TO transition_action_without_processing_wake;
REVOKE ALL ON FUNCTION core.transition_action_without_processing_wake(uuid,bigint,text,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_transition_action(p_action uuid,p_version bigint,p_lifecycle text,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb;
BEGIN
  v_result:=core.transition_action_without_processing_wake(p_action,p_version,p_lifecycle,p_key,p_hash);
  PERFORM core.wake_processing_for_action(p_action);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea) TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.cmd_provider_callback(text,text,text,text,text,text) RENAME TO provider_callback_without_authority;
REVOKE ALL ON FUNCTION core.provider_callback_without_authority(text,text,text,text,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_provider_callback(p_provider text,p_account text,p_operation text,p_key text,p_delivery text,p_result text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM core.actions WHERE provider=p_provider AND credential_account=p_account
    AND operation=p_operation AND idempotency_key=p_key AND input_artifact_id IS NOT NULL) THEN
    PERFORM core.fail_closed('permission_denied','bound action requires dispatch evidence'); END IF;
  RETURN core.provider_callback_without_authority(p_provider,p_account,p_operation,p_key,p_delivery,p_result);
END; $$;
ALTER FUNCTION core.cmd_provider_callback(text,text,text,text,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_provider_callback(text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_provider_callback(text,text,text,text,text,text) TO agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.worker_action_artifact_allowed(p_tenant uuid,p_work uuid,p_artifact uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
SELECT EXISTS(SELECT 1 FROM core.action_work_bindings b JOIN core.actions a USING(tenant_id,action_id)
 WHERE b.tenant_id=p_tenant AND b.work_item_id=p_work AND (a.input_artifact_id=p_artifact
 OR a.input_attachments @> jsonb_build_array(jsonb_build_object('artifactId',p_artifact))
 OR EXISTS(SELECT 1 FROM core.action_evidence_artifacts e WHERE e.tenant_id=p_tenant AND e.action_id=a.action_id AND e.artifact_id=p_artifact)));
$$;
ALTER FUNCTION core.worker_action_artifact_allowed(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_action_artifact_allowed(uuid,uuid,uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION core.cmd_get_claim_artifact(p_attempt_id uuid, p_artifact_id uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_art core.artifacts%ROWTYPE; v_work core.work_items%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id = p_attempt_id;
  v_attempt := core.require_current_attempt(p_attempt_id, v_attempt.generation);
  PERFORM core.verify_attempt_credential(core.current_principal_id(), p_token, p_attempt_id, NULL);
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS (
    SELECT 1 FROM core.request_contexts WHERE backend_pid = pg_backend_pid()
      AND xact_id = pg_current_xact_id() AND attempt_id = p_attempt_id
  ) THEN PERFORM core.fail_closed('stale_attempt', 'claim authority'); END IF;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  IF core.claim_resolve_input_artifact(v_attempt.tenant_id, v_work) IS DISTINCT FROM p_artifact_id AND NOT EXISTS (
    SELECT 1 FROM core.artifact_links l JOIN core.runs r
      ON r.tenant_id = l.tenant_id AND r.run_id = l.object_id
    WHERE l.tenant_id = v_attempt.tenant_id AND l.object_id = v_work.run_id
      AND l.rel = 'input_attachment' AND l.artifact_id = p_artifact_id
      AND r.input_attachments @> jsonb_build_array(jsonb_build_object('artifactId', p_artifact_id))
  ) AND NOT core.worker_action_artifact_allowed(v_attempt.tenant_id,v_attempt.work_item_id,p_artifact_id) THEN PERFORM core.fail_closed('not_found', 'claim artifact'); END IF;
  PERFORM core.lock_finalized_artifact(v_attempt.tenant_id, p_artifact_id);
  SELECT * INTO v_art FROM core.artifacts WHERE tenant_id = v_attempt.tenant_id AND artifact_id = p_artifact_id;
  RETURN jsonb_build_object('artifactId', v_art.artifact_id, 'sha256', encode(v_art.sha256, 'hex'),
    'byteLength', v_art.byte_length, 'mediaType', v_art.media_type,
    'classification', v_art.classification, 'classificationRegistryVersion', v_art.classification_registry_version,
    'handle', v_art.storage_uri);
END; $$;
ALTER FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) TO agentdb_api;



REVOKE EXECUTE ON FUNCTION core.cmd_claim_action_dispatch(integer),core.cmd_claim_action_reconcile(integer) FROM agentdb_api;
UPDATE core.component_versions SET version='000114__provider_dispatch_authority',recorded_at=now() WHERE component='schema';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
SELECT jsonb_build_object('productVersion','0.1.0','apiVersion','0.1.0','schemaSurface','000114__provider_dispatch_authority',
'queueSurface','12.27.0/37','sdkSurface','1/0.1.0','claimPayloadVersion',1);
$$;

INSERT INTO core.event_types(type_key,display_name) VALUES
 ('action.dispatch_consumed','Action dispatch authority consumed'),
 ('action.executor_stopped','Provider executor stopped')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
 SELECT type_key,1,jsonb_build_object('version',1,'typeKey',type_key) FROM core.event_types
 WHERE type_key IN ('action.dispatch_consumed','action.executor_stopped') ON CONFLICT DO NOTHING;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['action_work_bindings','provider_account_resources','provider_resource_ownership','provider_dispatch_authorities','action_evidence_artifacts'] LOOP
    PERFORM core.apply_forced_rls('core.'||t);
    EXECUTE format('CREATE POLICY %I ON core.%I USING (current_user = %L) WITH CHECK (current_user = %L)',t||'_private',t,'agentdb_owner','agentdb_owner');
  END LOOP;
END; $$;

CREATE FUNCTION core.cmd_configure_provider_operation(p_provider text,p_operation text,p_idempotent boolean,p_status boolean,p_approval boolean,p_risk text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_existing core.provider_operations%ROWTYPE;
BEGIN
  PERFORM core.adopt_system_context();
  SELECT * INTO v_existing FROM core.provider_operations WHERE provider=p_provider AND operation=p_operation;
  IF FOUND AND (v_existing.idempotent IS DISTINCT FROM p_idempotent OR v_existing.has_status_lookup IS DISTINCT FROM p_status
    OR v_existing.requires_approval IS DISTINCT FROM p_approval OR v_existing.risk_class IS DISTINCT FROM p_risk)
    THEN PERFORM core.fail_closed('idempotency_conflict','immutable provider operation'); END IF;
  INSERT INTO core.provider_operations VALUES(p_provider,p_operation,p_idempotent,p_status,p_approval,p_risk) ON CONFLICT DO NOTHING;
END; $$;
ALTER FUNCTION core.cmd_configure_provider_operation(text,text,boolean,boolean,boolean,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_configure_provider_operation(text,text,boolean,boolean,boolean,text) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_configure_provider_operation(text,text,boolean,boolean,boolean,text) TO agentdb_coordinator;

UPDATE core.component_versions SET version='282bdd36b6f8cd4d13f39752e9d64734a9d18f67e07b15f60150e1ef0b1f8868',recorded_at=now() WHERE component='openapi';

CREATE FUNCTION core.cmd_get_provider_evidence_upload(p_attempt uuid,p_upload uuid,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_upload core.artifact_uploads%ROWTYPE;
BEGIN
  v_attempt:=core.require_provider_authority(p_attempt,p_token);
  SELECT * INTO v_upload FROM core.artifact_uploads WHERE tenant_id=v_attempt.tenant_id AND upload_id=p_upload AND provider_attempt_id=p_attempt;
  IF v_upload.upload_id IS NULL THEN PERFORM core.fail_closed('not_found','provider upload'); END IF;
  RETURN jsonb_build_object('uploadId',p_upload,'handle',v_upload.handle,'lifecycle',v_upload.lifecycle,'expiresAt',v_upload.expires_at,
    'sha256',encode(v_upload.sha256,'hex'),'byteLength',v_upload.byte_length);
END; $$;
ALTER FUNCTION core.cmd_get_provider_evidence_upload(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_provider_evidence_upload(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_provider_evidence_upload(uuid,uuid,text) TO agentdb_api;
