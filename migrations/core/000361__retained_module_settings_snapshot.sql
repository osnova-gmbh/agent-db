-- Retained installations keep their immutable module binding so namespace
-- validators can read historical settings while evaluating a new active route.
CREATE OR REPLACE FUNCTION core.module_settings_snapshot(p_tenant uuid,p_installation uuid,p_module text,p_version text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; values jsonb; source jsonb; tenant_revision bigint; legacy_revision bigint; installation_revision bigint;
BEGIN
 SELECT * INTO m FROM core.module_versions WHERE module_key=p_module AND version=p_version;
 IF m.module_key IS NULL OR NOT EXISTS(
  SELECT 1 FROM core.agent_installations i
  JOIN core.agent_installation_modules binding USING(tenant_id,installation_id)
  WHERE i.tenant_id=p_tenant AND i.installation_id=p_installation
   AND i.status IN ('active','retained')
   AND binding.module_key=p_module AND binding.version=p_version
 ) THEN PERFORM core.fail_closed('capability_not_installed','module settings binding'); END IF;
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
ALTER FUNCTION core.module_settings_snapshot(uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_settings_snapshot(uuid,uuid,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

-- The snapshot above is read-only. Keep the module settings command active-only
-- even after the historical snapshot becomes readable.
ALTER FUNCTION core.put_module_settings(jsonb,text,bytea) RENAME TO put_module_settings_before_retained_snapshot;
REVOKE ALL ON FUNCTION core.put_module_settings_before_retained_snapshot(jsonb,text,bytea)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.put_module_settings(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id(); installation uuid:=(p->>'installationId')::uuid;
BEGIN
 PERFORM core.require_scope('tenant');
 PERFORM core.require_active_tenant(tenant);
 IF installation IS NOT NULL THEN
  PERFORM 1 FROM core.agent_installations
   WHERE tenant_id=tenant AND installation_id=installation AND status='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','active installation module'); END IF;
 END IF;
 RETURN core.put_module_settings_before_retained_snapshot(p,p_key,p_hash);
END $$;
ALTER FUNCTION core.put_module_settings(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.put_module_settings(jsonb,text,bytea)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.put_module_settings(jsonb,text,bytea) TO agentdb_api;