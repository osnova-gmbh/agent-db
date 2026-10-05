CREATE FUNCTION core.domain_assert_request(p jsonb,p_required text[],p_allowed text[])
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p IS NULL OR jsonb_typeof(p)<>'object' OR NOT p ?& p_required OR octet_length(p::text)>65536
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE NOT k=ANY(p_allowed))
   OR EXISTS(SELECT 1 FROM unnest(p_required) k WHERE jsonb_typeof(p->k)='null') THEN
   PERFORM core.fail_closed('validation_failed','domain request'); END IF;
END; $$;
ALTER FUNCTION core.domain_assert_request(jsonb,text[],text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.domain_assert_request(jsonb,text[],text[]) FROM PUBLIC;
CREATE FUNCTION core.require_specialization_admin(p_installation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 IF NOT core.specialization_visible(core.current_tenant_id(),p_installation) OR NOT EXISTS(
   SELECT 1 FROM core.memberships m WHERE m.tenant_id=core.current_tenant_id() AND m.principal_id=core.current_principal_id()
   AND m.role_name='tenant_admin' AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
   AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) THEN
   PERFORM core.fail_closed('not_found','agent installation'); END IF;
END; $$;
ALTER FUNCTION core.require_specialization_admin(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_specialization_admin(uuid) FROM PUBLIC;
CREATE FUNCTION core.specialization_json(v core.agent_specialization_versions)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('installationId',v.installation_id,'specializationVersionId',v.specialization_version_id,
   'specializationKey',v.specialization_key,'moduleKey',v.module_key,'version',v.version,
   'contentSha256',encode(v.content_sha256,'hex'),'contract',v.contract,
   'schemaName',(SELECT schema_name FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id));
$$;
ALTER FUNCTION core.specialization_json(core.agent_specialization_versions) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.specialization_json(core.agent_specialization_versions) FROM PUBLIC;
CREATE FUNCTION core.cmd_put_agent_specialization(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
 v_installation uuid; v_previous core.agent_specializations; v_version core.agent_specialization_versions;
 v_schema name; v_result jsonb; v_contract jsonb; f jsonb; v_names text[]:='{}';
BEGIN
 PERFORM core.domain_assert_request(p,ARRAY['installationId','specializationKey','moduleKey','expectedVersion','extensionFields'],ARRAY['installationId','specializationKey','moduleKey','expectedVersion','extensionFields']);
 v_installation:=(p->>'installationId')::uuid;
 PERFORM core.require_specialization_admin(v_installation);
 v_result:=core.claim_idempotency(v_tenant,v_actor,'specializations.put',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 IF p->>'moduleKey'<>'cogit.invoice.v1' OR p->>'specializationKey' !~ '^[a-z][a-z0-9._-]{1,95}$'
   OR jsonb_typeof(p->'expectedVersion')<>'number' OR p->>'expectedVersion' !~ '^(0|[1-9][0-9]{0,8})$'
   OR jsonb_typeof(p->'extensionFields')<>'array' OR jsonb_array_length(p->'extensionFields')>32 THEN
   PERFORM core.fail_closed('validation_failed','specialization contract'); END IF;
 FOR f IN SELECT value FROM jsonb_array_elements(p->'extensionFields') LOOP
   PERFORM core.domain_assert_request(f,ARRAY['name','type'],ARRAY['name','type','maxLength']);
   IF jsonb_typeof(f->'name')<>'string' OR f->>'name' !~ '^[a-z][a-z0-9_]{0,63}$' OR f->>'name'=ANY(v_names)
     OR f->>'type' NOT IN ('string','integer','boolean') THEN PERFORM core.fail_closed('validation_failed','extension field'); END IF;
   IF f->>'type'='string' THEN
     IF NOT f ? 'maxLength' OR jsonb_typeof(f->'maxLength')<>'number' OR f->>'maxLength' !~ '^[1-9][0-9]{0,2}$'
       OR (f->>'maxLength')::integer>512 THEN PERFORM core.fail_closed('validation_failed','extension string bound'); END IF;
   ELSIF f ? 'maxLength' THEN PERFORM core.fail_closed('validation_failed','extension bound'); END IF;
   v_names:=array_append(v_names,f->>'name');
 END LOOP;
 -- One schema per tenant, irrespective of specializations or revisions.
 PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text,155));
 SELECT * INTO v_previous FROM core.agent_specializations WHERE tenant_id=v_tenant AND installation_id=v_installation FOR UPDATE;
 IF coalesce(v_previous.version,0)<>(p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','specialization'); END IF;
 v_schema:=('tenant_t_'||replace(v_tenant::text,'-',''))::name;
 INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES(v_tenant,v_schema) ON CONFLICT DO NOTHING;
 PERFORM core.install_invoice_v1_domain(v_tenant,v_schema);
 v_contract:=jsonb_build_object('schemaVersion',1,'moduleKey',p->>'moduleKey','specializationKey',p->>'specializationKey','extensionFields',p->'extensionFields');
 INSERT INTO core.agent_specialization_versions(tenant_id,installation_id,specialization_key,module_key,version,contract,content_sha256,actor_principal_id)
 VALUES(v_tenant,v_installation,p->>'specializationKey',p->>'moduleKey',coalesce(v_previous.version,0)+1,v_contract,sha256(convert_to(v_contract::text,'UTF8')),v_actor) RETURNING * INTO v_version;
 INSERT INTO core.agent_specializations(tenant_id,installation_id,specialization_version_id,version)
 VALUES(v_tenant,v_installation,v_version.specialization_version_id,v_version.version)
 ON CONFLICT(tenant_id,installation_id) DO UPDATE SET specialization_version_id=EXCLUDED.specialization_version_id,version=EXCLUDED.version;
 v_result:=core.specialization_json(v_version);
 PERFORM core.append_event(v_tenant,gen_random_uuid(),'agent.specialization_activated',jsonb_build_object('installationId',v_installation,'specializationVersionId',v_version.specialization_version_id,'version',v_version.version,'contentSha256',encode(v_version.content_sha256,'hex')),NULL,NULL,core.tenant_audit_stream_id(v_tenant),'specialization:'||p_key,NULL,NULL);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'specializations.put',p_key,201,v_result,'specialization',v_version.specialization_version_id);
 RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_put_agent_specialization(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_put_agent_specialization(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_agent_specialization(jsonb,text,bytea) TO agentdb_api;
CREATE FUNCTION core.get_agent_specialization(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.agent_specialization_versions;
BEGIN
 PERFORM core.require_scope('tenant');
 SELECT v1.* INTO v FROM core.agent_specializations s JOIN core.agent_specialization_versions v1 USING(tenant_id,installation_id,specialization_version_id)
 WHERE s.tenant_id=core.current_tenant_id() AND s.installation_id=(p->>'installationId')::uuid AND core.specialization_visible(s.tenant_id,s.installation_id);
 IF v.specialization_version_id IS NULL THEN PERFORM core.fail_closed('not_found','specialization'); END IF;
 RETURN core.specialization_json(v);
END; $$;
CREATE FUNCTION core.get_agent_specialization_version(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.agent_specialization_versions;
BEGIN
 PERFORM core.require_scope('tenant');
 SELECT * INTO v FROM core.agent_specialization_versions WHERE tenant_id=core.current_tenant_id()
 AND specialization_version_id=(p->>'specializationVersionId')::uuid AND core.specialization_visible(tenant_id,installation_id);
 IF v.specialization_version_id IS NULL THEN PERFORM core.fail_closed('not_found','specialization'); END IF;
 RETURN core.specialization_json(v);
END; $$;
ALTER FUNCTION core.get_agent_specialization(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_agent_specialization_version(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_specialization(jsonb),core.get_agent_specialization_version(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_specialization(jsonb),core.get_agent_specialization_version(jsonb) TO agentdb_api;
