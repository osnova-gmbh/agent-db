CREATE FUNCTION core.module_merge_settings(base jsonb,override jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE k text; v jsonb; result jsonb:=base;
BEGIN
 IF jsonb_typeof(base)<>'object' OR jsonb_typeof(override)<>'object' THEN RETURN override; END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(override) LOOP
  result:=jsonb_set(result,ARRAY[k],CASE WHEN jsonb_typeof(result->k)='object' AND jsonb_typeof(v)='object' THEN core.module_merge_settings(result->k,v) ELSE v END,true);
 END LOOP; RETURN result;
END $$;
CREATE FUNCTION core.module_settings_snapshot(p_tenant uuid,p_installation uuid,p_module text,p_version text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; values jsonb; source jsonb; tenant_revision bigint; legacy_revision bigint; installation_revision bigint;
BEGIN
 SELECT * INTO m FROM core.module_versions WHERE module_key=p_module AND version=p_version;
 IF m.module_key IS NULL OR NOT EXISTS(SELECT 1 FROM core.agent_installations WHERE tenant_id=p_tenant AND installation_id=p_installation AND status='active') THEN PERFORM core.fail_closed('capability_not_installed','module settings binding'); END IF;
 values:=COALESCE(m.manifest#>'{settings,defaults}','{}');
 SELECT v.values,s.revision INTO source,tenant_revision FROM core.tenant_settings s JOIN core.tenant_settings_versions v USING(tenant_id,settings_version_id) WHERE s.tenant_id=p_tenant AND s.module_key=p_module;
 values:=core.module_merge_settings(values,COALESCE(source,'{}'));
 IF m.manifest#>>'{hooks,settings,key}' IS NOT NULL AND m.manifest#>>'{hooks,settings,key}'<>p_module THEN
  SELECT v.values,v.version INTO source,legacy_revision FROM core.agent_settings s JOIN core.agent_settings_versions v USING(tenant_id,settings_version_id) WHERE s.tenant_id=p_tenant AND s.installation_id=p_installation AND s.settings_key=m.manifest#>>'{hooks,settings,key}' AND v.schema_key=m.manifest#>>'{hooks,settings,schemaKey}';
  values:=core.module_merge_settings(values,COALESCE(source,'{}'));
 END IF;
 SELECT v.values,v.version INTO source,installation_revision FROM core.agent_settings s JOIN core.agent_settings_versions v USING(tenant_id,settings_version_id) WHERE s.tenant_id=p_tenant AND s.installation_id=p_installation AND s.settings_key=p_module;
 values:=core.module_merge_settings(values,COALESCE(source,'{}'));
 IF m.manifest ? 'settings' THEN PERFORM core.assert_module_value(m.manifest#>'{settings,schema}',values); END IF;
 RETURN jsonb_build_object('values',values,'tenantRevision',COALESCE(tenant_revision,0),'legacySettingsRevision',COALESCE(legacy_revision,0),'installationRevision',COALESCE(installation_revision,0));
END $$;
CREATE FUNCTION core.pin_run_module_dependencies() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d core.agent_installation_modules; t core.tenant_modules; m core.module_versions; values jsonb; source jsonb; settings_revision bigint; override_revision bigint; policies jsonb;
BEGIN
 FOR d IN SELECT * FROM core.agent_installation_modules WHERE tenant_id=NEW.tenant_id AND installation_id=NEW.installation_id ORDER BY module_key LOOP
  SELECT * INTO t FROM core.tenant_modules WHERE tenant_id=d.tenant_id AND module_key=d.module_key FOR SHARE;
  -- Match installer ordering: tenant activation row before installation dependency.
  SELECT * INTO d FROM core.agent_installation_modules WHERE tenant_id=NEW.tenant_id AND installation_id=NEW.installation_id AND module_key=t.module_key FOR SHARE;
  IF d.module_key IS NULL THEN PERFORM core.fail_closed('capability_not_installed','module admission dependency'); END IF;
  IF t.status IS DISTINCT FROM 'installed' OR t.admission_hold IS NOT NULL OR t.version IS DISTINCT FROM d.version OR t.artifact_sha256 IS DISTINCT FROM d.artifact_sha256 THEN PERFORM core.fail_closed('capability_not_installed','module admission dependency'); END IF;
  SELECT * INTO m FROM core.module_versions WHERE module_key=d.module_key AND version=d.version;
  source:=core.module_settings_snapshot(d.tenant_id,d.installation_id,d.module_key,d.version);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('policyVersionId',b.policy_version_id,'bindingId',b.binding_id,'bindingVersion',b.version,'required',b.required,'active',b.active)),'[]'::jsonb) INTO policies FROM core.policy_bindings b WHERE b.tenant_id=d.tenant_id AND b.installation_id=d.installation_id AND b.module_key=d.module_key;
  INSERT INTO core.run_module_dependencies VALUES(d.tenant_id,NEW.run_id,d.module_key,d.version,d.artifact_sha256,d.exports,source,policies);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER run_module_dependencies_admission AFTER INSERT ON core.runs FOR EACH ROW EXECUTE FUNCTION core.pin_run_module_dependencies();
CREATE FUNCTION core.get_module_dependencies(p_attempt uuid,p_token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a core.work_attempts; r uuid;
BEGIN
 PERFORM core.queue_delivery_target(p_attempt,core.current_principal_id(),p_token);
 SELECT * INTO a FROM core.work_attempts WHERE attempt_id=p_attempt;
 SELECT run_id INTO r FROM core.work_items WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id;
 RETURN jsonb_build_object('agentVersionId',(SELECT version_id FROM core.runs WHERE tenant_id=a.tenant_id AND run_id=r),'runId',r,'installationId',(SELECT installation_id FROM core.runs WHERE tenant_id=a.tenant_id AND run_id=r),'databasePackages',COALESCE((SELECT jsonb_agg(jsonb_build_object('moduleKey',module_key,'version',version,'artifactSha256',artifact_sha256,'exports',exports,'settings',settings,'policies',policies) ORDER BY module_key) FROM core.run_module_dependencies WHERE tenant_id=a.tenant_id AND run_id=r),'[]'::jsonb));
END $$;
CREATE FUNCTION core.get_module_readiness(p_install uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; packages jsonb; failures jsonb:='[]'; d core.agent_installation_modules; e jsonb;
BEGIN
 PERFORM core.require_scope('worker');
 SELECT i1.* INTO i FROM core.agent_installations i1 WHERE i1.installation_id=p_install AND i1.status='active' AND EXISTS(SELECT 1 FROM core.agent_deployments deployment JOIN core.pool_workers w USING(pool_id) WHERE deployment.tenant_id=i1.tenant_id AND deployment.installation_id=i1.installation_id AND deployment.status='active' AND w.principal_id=core.current_principal_id() AND w.status='active');
 IF i.installation_id IS NULL THEN PERFORM core.fail_closed('not_found','agent installation'); END IF;
 FOR d IN SELECT * FROM core.agent_installation_modules WHERE tenant_id=i.tenant_id AND installation_id=i.installation_id LOOP
  IF NOT EXISTS(SELECT 1 FROM core.tenant_modules t WHERE t.tenant_id=d.tenant_id AND t.module_key=d.module_key AND t.status='installed' AND (t.version=d.version OR EXISTS(SELECT 1 FROM core.run_module_dependencies p JOIN core.runs r USING(tenant_id,run_id) WHERE p.tenant_id=d.tenant_id AND p.module_key=d.module_key AND p.version=d.version AND r.installation_id=i.installation_id AND r.lifecycle NOT IN('succeeded','failed','cancelled')))) THEN failures:=failures||jsonb_build_array(jsonb_build_object('moduleKey',d.module_key,'code','capability_not_installed','message','required module unavailable')); END IF;
  FOR e IN SELECT value FROM jsonb_array_elements(d.exports) LOOP
   IF NOT EXISTS(SELECT 1 FROM core.module_exports x WHERE x.module_key=d.module_key AND x.version=d.version AND x.export_key=e->>'key' AND x.export_version=e->>'exportVersion' AND x.contract_id=e->>'contractId' AND core.module_has_capability(i.tenant_id,i.agent_principal_id,x.registration->>'capability')) THEN failures:=failures||jsonb_build_array(jsonb_build_object('moduleKey',d.module_key,'code','permission_denied','message','required export or grant unavailable')); END IF;
  END LOOP;
 END LOOP;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,'version',version,'artifactSha256',artifact_sha256,'exports',exports) ORDER BY module_key),'[]') INTO packages FROM core.agent_installation_modules WHERE tenant_id=i.tenant_id AND installation_id=i.installation_id;
 RETURN jsonb_build_object('ready',jsonb_array_length(failures)=0,'databasePackages',packages,'failures',failures);
END $$;
DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('module_merge_settings','module_settings_snapshot','pin_run_module_dependencies','get_module_dependencies','get_module_readiness') LOOP
 EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,agentdb_api,agentdb_coordinator',f); END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION core.get_module_dependencies(uuid,text),core.get_module_readiness(uuid) TO agentdb_api;
