CREATE FUNCTION core.put_module_settings(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id(); actor uuid:=core.current_principal_id(); m core.module_versions; s core.tenant_settings;
 installation uuid:=(p->>'installationId')::uuid; a core.agent_settings; revision bigint; settings_id uuid:=gen_random_uuid(); base jsonb; effective jsonb;
 validator core.module_exports; ctx jsonb; result jsonb; schema_name name; decision jsonb; previous_values jsonb; validator_input jsonb; legacy_values jsonb;
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 PERFORM core.domain_assert_request(p,ARRAY['moduleKey','expectedRevision','values'],ARRAY['moduleKey','expectedRevision','values','installationId']);
 IF NOT EXISTS(SELECT 1 FROM core.memberships WHERE tenant_id=tenant AND principal_id=actor AND role_name='tenant_admin' AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp())) THEN PERFORM core.fail_closed('permission_denied','module settings authority'); END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedRevision',0,2147483646,'expectedRevision');
 SELECT v.* INTO m FROM core.tenant_modules t JOIN core.module_versions v ON v.module_key=t.module_key AND v.version=t.version WHERE t.tenant_id=tenant AND t.module_key=p->>'moduleKey' AND t.status='installed';
 IF m.module_key IS NULL OR NOT m.manifest ? 'settings' OR jsonb_typeof(p->'values') IS DISTINCT FROM 'object' THEN PERFORM core.fail_closed('not_found','module settings'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||m.module_key||COALESCE(installation::text,''),175));
 result:=core.claim_idempotency(tenant,actor,'module.settings.'||m.module_key||COALESCE(installation::text,''),p_key,sha256(convert_to(core.rfc8785_jsonb(p),'UTF8')));IF result IS NOT NULL THEN RETURN result; END IF;
 base:=m.manifest#>'{settings,defaults}';
 SELECT * INTO s FROM core.tenant_settings WHERE tenant_id=tenant AND module_key=m.module_key FOR UPDATE;
 IF installation IS NULL THEN revision:=COALESCE(s.revision,0)+1;previous_values:=core.module_merge_settings(base,COALESCE((SELECT values FROM core.tenant_settings_versions WHERE tenant_id=tenant AND settings_version_id=s.settings_version_id),'{}'));
 ELSE
  IF NOT EXISTS(SELECT 1 FROM core.agent_installation_modules WHERE tenant_id=tenant AND installation_id=installation AND module_key=m.module_key) THEN PERFORM core.fail_closed('not_found','installation module'); END IF;
  SELECT * INTO a FROM core.agent_settings WHERE tenant_id=tenant AND installation_id=installation AND settings_key=m.module_key FOR UPDATE;
  revision:=COALESCE(a.version,0)+1;
  base:=core.module_merge_settings(base,COALESCE((SELECT values FROM core.tenant_settings_versions WHERE tenant_id=tenant AND settings_version_id=s.settings_version_id),'{}'));
  IF m.manifest#>>'{hooks,settings,key}' IS NOT NULL AND m.manifest#>>'{hooks,settings,key}'<>m.module_key THEN
   SELECT v.values INTO legacy_values FROM core.agent_settings st JOIN core.agent_settings_versions v USING(tenant_id,settings_version_id) WHERE st.tenant_id=tenant AND st.installation_id=installation AND st.settings_key=m.manifest#>>'{hooks,settings,key}' AND v.schema_key=m.manifest#>>'{hooks,settings,schemaKey}';
   base:=core.module_merge_settings(base,COALESCE(legacy_values,'{}'));
  END IF;
  previous_values:=core.module_settings_snapshot(tenant,installation,m.module_key,m.version)->'values';
 END IF;
 IF revision-1<>(p->>'expectedRevision')::bigint THEN PERFORM core.fail_closed('version_conflict','module settings revision'); END IF;
 effective:=core.module_merge_settings(base,p->'values');PERFORM core.assert_module_value(m.manifest#>'{settings,schema}',effective);
 IF m.manifest#>>'{settings,validator}' IS NOT NULL THEN
  SELECT * INTO validator FROM core.module_exports WHERE module_key=m.module_key AND version=m.version AND export_key=m.manifest#>>'{settings,validator}' AND kind='validator';
  SELECT s1.schema_name INTO schema_name FROM core.tenant_domain_schemas s1 WHERE tenant_id=tenant;
  ctx:=jsonb_build_object('contextId',gen_random_uuid(),'tenantId',tenant,'principalId',actor,'callerKind','tenant_client','moduleKey',m.module_key,'moduleVersion',m.version,'artifactSha256',m.artifact_sha256,'exportKey',validator.export_key,'exportVersion',validator.export_version,'contractId',validator.contract_id,'settings',effective);
  IF installation IS NOT NULL THEN ctx:=ctx||jsonb_build_object('installationId',installation,'hookAuthority',true); END IF;
  INSERT INTO core.module_dispatch_contexts VALUES(pg_backend_pid(),pg_current_xact_id(),(ctx->>'contextId')::uuid,ctx,NULL,true);
  validator_input:=effective;
  IF validator.export_key=m.manifest#>>'{hooks,settings,validate}' THEN
   validator_input:=jsonb_build_object('values',effective);
   IF validator.registration#>'{inputSchema,properties}' ? 'previousValues' THEN validator_input:=validator_input||jsonb_build_object('previousValues',previous_values); END IF;
  END IF;
  PERFORM core.assert_module_value(validator.registration->'inputSchema',validator_input);
  EXECUTE format('SELECT %I.%I($1,$2)',schema_name,validator.registration->>'functionName') INTO decision USING ctx,validator_input;
  PERFORM core.assert_module_value(validator.registration->'outputSchema',decision);
  DELETE FROM core.module_dispatch_contexts WHERE context_id=(ctx->>'contextId')::uuid;
  IF decision->>'outcome' IS DISTINCT FROM 'allow' THEN PERFORM core.fail_closed('validation_failed','module settings semantic validation'); END IF;
 END IF;
 IF installation IS NULL THEN
  INSERT INTO core.tenant_settings_versions VALUES(tenant,m.module_key,settings_id,revision,p->'values',actor);
  INSERT INTO core.tenant_settings VALUES(tenant,m.module_key,revision,settings_id) ON CONFLICT(tenant_id,module_key) DO UPDATE SET revision=EXCLUDED.revision,settings_version_id=EXCLUDED.settings_version_id;
 ELSE
  INSERT INTO core.agent_settings_versions(tenant_id,installation_id,settings_key,settings_version_id,version,schema_key,values,content_sha256,actor_principal_id) VALUES(tenant,installation,m.module_key,settings_id,revision,m.module_key||'.'||m.version,p->'values',sha256(convert_to(core.rfc8785_jsonb(p->'values'),'UTF8')),actor);
  INSERT INTO core.agent_settings(tenant_id,installation_id,settings_key,settings_version_id,version) VALUES(tenant,installation,m.module_key,settings_id,revision) ON CONFLICT(tenant_id,installation_id,settings_key) DO UPDATE SET settings_version_id=EXCLUDED.settings_version_id,version=EXCLUDED.version;
 END IF;
 result:=jsonb_build_object('moduleKey',m.module_key,'installationId',installation,'settingsVersionId',settings_id,'revision',revision,'values',p->'values','effectiveValues',effective,'tenantSourceRevision',COALESCE(s.revision,0));
 PERFORM core.append_event(tenant,gen_random_uuid(),'module.settings.changed',result-'values'-'effectiveValues',NULL,NULL,core.tenant_audit_stream_id(tenant),p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'module.settings.'||m.module_key||COALESCE(installation::text,''),p_key,200,result,'module_settings',settings_id);
 RETURN result;
END $$;
ALTER FUNCTION core.put_module_settings(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.put_module_settings(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.put_module_settings(jsonb,text,bytea) TO agentdb_api;
