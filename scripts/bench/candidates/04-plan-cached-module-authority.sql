-- Candidate: the claim's module-authority checks as plpgsql, whose statements keep cached
-- plans per connection, instead of LANGUAGE sql functions with a SET clause (not inlinable,
-- and PostgreSQL 17 plans their bodies again on every call: twice per claim here). Same
-- queries, same results; an installation without bound modules skips the export expansion.
CREATE OR REPLACE FUNCTION core.worker_module_grants(t uuid, inst uuid)
RETURNS TABLE(module_key text, capability text, allowed boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT FROM core.agent_installation_modules b
      WHERE b.tenant_id = t AND b.installation_id = inst) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT DISTINCT b.module_key, ex->>'capability', EXISTS (
    SELECT FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=i.principal_id AND g.revoked_at IS NULL
      AND g.scope=jsonb_build_object('moduleKey',b.module_key) AND g.capability=ex->>'capability')
  FROM core.agent_installations i JOIN core.agent_installation_modules b USING(tenant_id,installation_id)
    JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    JOIN core.module_versions v ON v.module_key=b.module_key AND v.version=m.module_version AND v.artifact_sha256=m.artifact_sha256
    CROSS JOIN LATERAL jsonb_array_elements(v.manifest->'exports') ex
  WHERE i.tenant_id=t AND i.installation_id=inst AND m.status='active' AND ex->'callerKinds' ? 'fenced_worker'
    AND b.approved_exports @> jsonb_build_array(jsonb_build_object('key',ex->>'key',
      'kind',ex->>'kind','exportVersion',ex->>'version','contractId',ex->>'contractId'));
END $$;
CREATE OR REPLACE FUNCTION core.worker_installation_ready(t uuid, inst uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM core.agent_installation_modules b
      WHERE b.tenant_id = t AND b.installation_id = inst) THEN
    RETURN true;
  END IF;
  RETURN NOT EXISTS (SELECT FROM core.agent_installation_modules b
        JOIN core.tenant_module_installations m USING (tenant_id, module_key)
       WHERE b.tenant_id = t AND b.installation_id = inst AND m.status <> 'active')
    AND NOT EXISTS (SELECT FROM core.worker_module_grants(t, inst) w WHERE NOT w.allowed);
END $$;
