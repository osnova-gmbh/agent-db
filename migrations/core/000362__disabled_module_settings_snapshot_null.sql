-- A disabled installation has no effective settings. A query planner may
-- evaluate a settings snapshot before a caller's active-only predicate, so
-- return SQL NULL for an exact historical binding without exposing values.
CREATE OR REPLACE FUNCTION core.module_settings_snapshot(p_tenant uuid,p_installation uuid,p_module text,p_version text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; values jsonb; source jsonb; tenant_revision bigint; legacy_revision bigint; installation_revision bigint; installation_status text;
BEGIN
 SELECT * INTO m FROM core.module_versions WHERE module_key=p_module AND version=p_version;
 SELECT i.status INTO installation_status FROM core.agent_installations i
 JOIN core.agent_installation_modules binding USING(tenant_id,installation_id)
 WHERE i.tenant_id=p_tenant AND i.installation_id=p_installation
  AND binding.module_key=p_module AND binding.version=p_version;
 IF m.module_key IS NULL OR installation_status IS NULL THEN
  PERFORM core.fail_closed('capability_not_installed','module settings binding');
 END IF;
 IF installation_status='disabled' THEN RETURN NULL; END IF;
 IF installation_status NOT IN ('active','retained') THEN
  PERFORM core.fail_closed('capability_not_installed','module settings binding');
 END IF;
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