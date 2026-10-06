CREATE OR REPLACE FUNCTION core.module_object_touch(ctx jsonb,p_object uuid,p_expected bigint) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.module_exports; revision bigint;
BEGIN
 SELECT * INTO e FROM core.module_exports WHERE module_key=ctx->>'moduleKey' AND version=ctx->>'moduleVersion' AND export_key=ctx->>'exportKey' AND kind='command';
 IF e.export_key IS NULL OR p_expected IS NULL OR p_expected<1 THEN PERFORM core.fail_closed('validation_failed','module object revision'); END IF;
 PERFORM core.require_module_context(ctx,e.module_key,e.registration->>'capability',ARRAY(SELECT jsonb_array_elements_text(e.registration->'callerKinds')));
 UPDATE core.objects o SET version=o.version+1,updated_at=clock_timestamp() WHERE o.tenant_id=(ctx->>'tenantId')::uuid AND o.object_id=p_object AND o.version=p_expected AND EXISTS(SELECT 1 FROM core.module_resources r WHERE r.module_key=e.module_key AND r.version=e.version AND r.registration->>'objectType'=o.type_key AND (r.registration->>'objectTypeVersion')::integer=o.type_version) RETURNING o.version INTO revision;
 IF revision IS NULL THEN PERFORM core.fail_closed('version_conflict','module object revision'); END IF;
 RETURN revision;
END $$;
CREATE OR REPLACE FUNCTION core.module_append_event(ctx jsonb,p_type text,p_payload jsonb,p_object uuid DEFAULT NULL,p_key text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.module_exports; registration jsonb; event uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO e FROM core.module_exports WHERE module_key=ctx->>'moduleKey' AND version=ctx->>'moduleVersion' AND export_key=ctx->>'exportKey' AND kind='command';
 SELECT x INTO registration FROM core.module_versions m CROSS JOIN LATERAL jsonb_array_elements(COALESCE(m.manifest->'eventTypes','[]')) x WHERE m.module_key=e.module_key AND m.version=e.version AND x->>'key'=p_type;
 IF e.export_key IS NULL OR registration IS NULL OR p_key IS NOT NULL AND length(p_key) NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','module event'); END IF;
 PERFORM core.require_module_context(ctx,e.module_key,e.registration->>'capability',ARRAY(SELECT jsonb_array_elements_text(e.registration->'callerKinds')));
 PERFORM core.assert_module_value(registration->'payloadSchema',p_payload);
 IF p_object IS NOT NULL AND NOT EXISTS(SELECT 1 FROM core.objects o JOIN core.module_resources r ON r.registration->>'objectType'=o.type_key AND (r.registration->>'objectTypeVersion')::integer=o.type_version WHERE o.tenant_id=(ctx->>'tenantId')::uuid AND o.object_id=p_object AND r.module_key=e.module_key AND r.version=e.version) THEN PERFORM core.fail_closed('not_found','module event object'); END IF;
 PERFORM core.append_event((ctx->>'tenantId')::uuid,event,p_type,p_payload,p_object,CASE WHEN p_object IS NULL THEN NULL ELSE 'subject' END,core.tenant_audit_stream_id((ctx->>'tenantId')::uuid),p_key,NULL,NULL);
 RETURN event;
END $$;
ALTER FUNCTION core.module_object_touch(jsonb,uuid,bigint) OWNER TO agentdb_owner;
ALTER FUNCTION core.module_append_event(jsonb,text,jsonb,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_object_touch(jsonb,uuid,bigint),core.module_append_event(jsonb,text,jsonb,uuid,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.module_object_touch(jsonb,uuid,bigint),core.module_append_event(jsonb,text,jsonb,uuid,text) TO agentdb_api;
