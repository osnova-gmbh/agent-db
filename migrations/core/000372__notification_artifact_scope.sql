-- Notification services may transfer only their own bounded JSON artifacts.
CREATE FUNCTION core.notification_principal_restricted() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND capability='notification.send')
 AND NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND capability='action.execute' AND revoked_at IS NULL
  AND NOT(scope ? 'moduleKey'));
$$;
ALTER FUNCTION core.notification_principal_restricted() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.notification_principal_restricted() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.notification_principal_restricted() TO agentdb_api;
ALTER TABLE core.artifact_uploads ADD COLUMN created_by uuid REFERENCES core.principals(principal_id)
 DEFAULT core.current_principal_id();
CREATE FUNCTION core.notification_upload_allowed(id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT core.notification_principal_restricted() OR EXISTS(SELECT 1 FROM core.artifact_uploads
 WHERE tenant_id=core.current_tenant_id() AND upload_id=id AND created_by=core.current_principal_id());
$$;
ALTER FUNCTION core.notification_upload_allowed(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.notification_upload_allowed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.notification_upload_allowed(uuid) TO agentdb_api;

ALTER FUNCTION core.cmd_allocate_artifact_upload(uuid,text,text,text,bigint,text,bytea)
 RENAME TO allocate_artifact_before_notification;
REVOKE ALL ON FUNCTION core.allocate_artifact_before_notification(uuid,text,text,text,bigint,text,bytea)
 FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_allocate_artifact_upload(id uuid,media text,classification text,digest text,size bigint,k text,h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF core.notification_principal_restricted() AND (media IS DISTINCT FROM 'application/json'
  OR size IS NULL OR size NOT BETWEEN 1 AND 65536 OR digest IS NULL) THEN
  PERFORM core.fail_closed('permission_denied','notification JSON artifact bound'); END IF;
 RETURN core.allocate_artifact_before_notification(id,media,classification,digest,size,k,h);
END; $$;
ALTER FUNCTION core.cmd_allocate_artifact_upload(uuid,text,text,text,bigint,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_artifact_upload(uuid,text,text,text,bigint,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_artifact_upload(uuid,text,text,text,bigint,text,bytea) TO agentdb_api;

ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid,uuid,text,bigint,text,bytea)
 RENAME TO finalize_artifact_before_notification;
REVOKE ALL ON FUNCTION core.finalize_artifact_before_notification(uuid,uuid,text,bigint,text,bytea)
 FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_finalize_artifact_upload(u uuid,a uuid,d text,b bigint,k text,h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT core.notification_upload_allowed(u) THEN PERFORM core.fail_closed('not_found','upload'); END IF;
 IF core.notification_principal_restricted() AND EXISTS(SELECT 1 FROM core.artifacts
  WHERE tenant_id=core.current_tenant_id() AND sha256=decode(d,'hex')
   AND created_by IS DISTINCT FROM core.current_principal_id()) THEN
  PERFORM core.fail_closed('permission_denied','notification artifact owner'); END IF;
 RETURN core.finalize_artifact_before_notification(u,a,d,b,k,h);
END; $$;
ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid,uuid,text,bigint,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_artifact_upload(uuid,uuid,text,bigint,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_artifact_upload(uuid,uuid,text,bigint,text,bytea) TO agentdb_api,agentdb_coordinator;

-- Provider manifests must commit to an actual, currently authorized canonical transition.
CREATE FUNCTION core.notification_source_allowed(t uuid,a uuid,attachments jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_typeof(attachments)='array' AND jsonb_array_length(attachments)=1 AND EXISTS(
  SELECT 1 FROM core.artifacts art JOIN core.events e ON e.tenant_id=art.tenant_id
   AND e.type_key='operational.attention.transition'
   AND e.payload->>'sourceSha256'=encode(art.sha256,'hex')
  JOIN core.capability_grants g ON g.tenant_id=e.tenant_id AND g.principal_id=a
   AND g.capability='operational.attention.read' AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey')
   AND e.payload->>'routeKey'=core.operational_attention_route_key(g.scope)
  WHERE EXISTS(SELECT 1 FROM core.memberships m WHERE m.tenant_id=t AND m.principal_id=a
   AND m.revoked_at IS NULL AND m.valid_from<=core.now() AND (m.valid_until IS NULL OR m.valid_until>core.now()))
   AND art.tenant_id=t AND art.artifact_id=(attachments->0->>'artifactId')::uuid
   AND art.created_by=a AND art.media_type='application/json' AND art.byte_length<=65536);
$$;
ALTER FUNCTION core.notification_source_allowed(uuid,uuid,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.notification_source_allowed(uuid,uuid,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb)
 RENAME TO prepare_action_before_notification;
REVOKE ALL ON FUNCTION core.prepare_action_before_notification(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb)
 FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_prepare_action(
 p_action_id uuid,p_provider text,p_credential_account text,p_operation text,p_action_key text,
 p_input_sha256 text,p_case_id uuid,p_execution_id uuid,p_compensates_action_id uuid,p_generation integer,
 p_idempotency_key text,p_request_hash bytea,p_input_artifact_id uuid DEFAULT NULL,p_input_attachments jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb;
BEGIN
 IF core.notification_principal_restricted() THEN
  IF NOT core.notification_operation_allowed(core.current_tenant_id(),core.current_principal_id(),
   p_provider,p_credential_account,p_operation) OR p_case_id IS NOT NULL OR p_execution_id IS NOT NULL
   OR p_compensates_action_id IS NOT NULL OR p_input_artifact_id IS NULL
   OR jsonb_typeof(p_input_attachments)<>'array' OR jsonb_array_length(p_input_attachments)<>1 THEN
   PERFORM core.fail_closed('permission_denied','notification action boundary'); END IF;
  IF NOT core.notification_source_allowed(core.current_tenant_id(),core.current_principal_id(),p_input_attachments) THEN
   PERFORM core.fail_closed('permission_denied','notification canonical source'); END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_input_attachments||jsonb_build_array(jsonb_build_object('artifactId',p_input_artifact_id))) LOOP
   IF NOT EXISTS(SELECT 1 FROM core.artifacts WHERE tenant_id=core.current_tenant_id()
    AND artifact_id=(r->>'artifactId')::uuid AND created_by=core.current_principal_id()
    AND media_type='application/json' AND byte_length<=65536) THEN
    PERFORM core.fail_closed('permission_denied','notification artifact owner'); END IF;
  END LOOP;
 END IF;
 RETURN core.prepare_action_before_notification(p_action_id,p_provider,p_credential_account,p_operation,
  p_action_key,p_input_sha256,p_case_id,p_execution_id,p_compensates_action_id,p_generation,
  p_idempotency_key,p_request_hash,p_input_artifact_id,p_input_attachments);
END; $$;
ALTER FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_action(uuid,text,text,text,text,text,uuid,uuid,uuid,integer,text,bytea,uuid,jsonb) TO agentdb_api;

CREATE OR REPLACE FUNCTION core.cmd_get_artifact(p_artifact_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.artifacts%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_row
    FROM core.artifacts
   WHERE artifact_id = p_artifact_id AND tenant_id = core.current_tenant_id();
  IF v_row.artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  IF core.notification_principal_restricted() AND v_row.created_by IS DISTINCT FROM core.current_principal_id() THEN
    PERFORM core.fail_closed('not_found','artifact'); END IF;
  RETURN jsonb_build_object(
    'artifactId', v_row.artifact_id,
    'sha256', encode(v_row.sha256, 'hex'),
    'byteLength', v_row.byte_length,
    'mediaType', v_row.media_type,
    'classification', v_row.classification,
    'handle', v_row.storage_uri,
    'classificationRegistryVersion', v_row.classification_registry_version
  );
END;
$$;
ALTER FUNCTION core.cmd_get_artifact(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_artifact(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_artifact(uuid) TO agentdb_api, agentdb_coordinator;


-- A notification observer cannot author the workflow evidence it observes.
ALTER FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) RENAME TO put_checkpoint_before_notification;
REVOKE ALL ON FUNCTION core.put_checkpoint_before_notification(jsonb,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_put_discovery_checkpoint(p jsonb,k text,h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF core.notification_principal_restricted() THEN
  PERFORM core.fail_closed('permission_denied','notification cannot author discovery evidence'); END IF;
 RETURN core.put_checkpoint_before_notification(p,k,h);
END; $$;
ALTER FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) TO agentdb_api;
ALTER FUNCTION core.get_discovery_checkpoint(jsonb) RENAME TO get_checkpoint_before_notification;
REVOKE ALL ON FUNCTION core.get_checkpoint_before_notification(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.get_discovery_checkpoint(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF core.notification_principal_restricted() THEN
  PERFORM core.fail_closed('permission_denied','notification checkpoint read scope'); END IF;
 RETURN core.get_checkpoint_before_notification(p);
END; $$;
ALTER FUNCTION core.get_discovery_checkpoint(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_discovery_checkpoint(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_discovery_checkpoint(jsonb) TO agentdb_api;

CREATE FUNCTION core.lookup_notification_artifact(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 IF NOT EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=core.current_tenant_id()
  AND g.principal_id=core.current_principal_id() AND g.capability='notification.send'
  AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey')) THEN
  PERFORM core.fail_closed('permission_denied','notification artifact lookup'); END IF;
 PERFORM core.require_sha256(p->>'sha256');
 SELECT jsonb_build_object('artifactId',a.artifact_id,'sha256',encode(a.sha256,'hex'),
  'byteLength',a.byte_length,'mediaType',a.media_type,'classification',a.classification)
 INTO result FROM core.artifacts a WHERE a.tenant_id=core.current_tenant_id()
  AND a.created_by=core.current_principal_id() AND a.sha256=decode(p->>'sha256','hex')
  AND a.media_type='application/json' AND a.byte_length<=65536
  AND a.storage_uri IS NOT NULL AND EXISTS(SELECT 1 FROM core.artifact_uploads u
   WHERE u.tenant_id=a.tenant_id AND u.artifact_id=a.artifact_id AND u.lifecycle='finalized');
 RETURN jsonb_build_object('artifact',result);
END; $$;
ALTER FUNCTION core.lookup_notification_artifact(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lookup_notification_artifact(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lookup_notification_artifact(jsonb) TO agentdb_api;

-- Recheck route authority at every provider context/read/consume request after preparation.
ALTER FUNCTION core.require_provider_authority(uuid,text) RENAME TO provider_authority_before_notification_source;
REVOKE ALL ON FUNCTION core.provider_authority_before_notification_source(uuid,text)
 FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.require_provider_authority(id uuid,token text)
RETURNS core.action_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE attempt core.action_attempts; action core.actions;
BEGIN
 attempt:=core.provider_authority_before_notification_source(id,token);
 SELECT * INTO action FROM core.actions WHERE tenant_id=attempt.tenant_id AND action_id=attempt.action_id;
 IF action.operation='notification.send' AND NOT EXISTS(SELECT 1 FROM core.capability_grants
  WHERE tenant_id=action.tenant_id AND principal_id=action.principal_id AND capability='action.execute'
   AND revoked_at IS NULL AND NOT(scope ? 'moduleKey'))
  AND NOT core.notification_source_allowed(action.tenant_id,action.principal_id,action.input_attachments) THEN
  PERFORM core.fail_closed('permission_denied','notification canonical source'); END IF;
 RETURN attempt;
END; $$;
ALTER FUNCTION core.require_provider_authority(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_provider_authority(uuid,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
