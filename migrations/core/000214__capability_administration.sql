-- Operator commands own grants; manifests and worker claims cannot create them.
INSERT INTO core.event_types(type_key,display_name) VALUES
 ('capability.granted','Capability granted'),('capability.revoked','Capability revoked');
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES
 ('capability.granted',1,'{}'),('capability.revoked',1,'{}');

CREATE FUNCTION core.capability_grant_resource(g core.capability_grants) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('tenantId',g.tenant_id,'grantId',g.grant_id,
  'principalId',g.principal_id,'capability',g.capability,'scope',g.scope,
  'version',g.version,'createdAt',g.created_at,'updatedAt',g.updated_at,'revokedAt',g.revoked_at);
$$;
ALTER FUNCTION core.capability_grant_resource(core.capability_grants) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capability_grant_resource(core.capability_grants) FROM PUBLIC;

CREATE FUNCTION core.require_grant_admin(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('platform');
 PERFORM 1 FROM core.principals WHERE principal_id=core.current_principal_id()
   AND kind='platform_admin' AND status='active' FOR SHARE;
 IF NOT FOUND THEN
  PERFORM core.fail_closed('permission_denied','grant administrator'); END IF;
 PERFORM 1 FROM core.tenants WHERE tenant_id=p_tenant FOR SHARE;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','tenant'); END IF;
END;
$$;
ALTER FUNCTION core.require_grant_admin(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_grant_admin(uuid) FROM PUBLIC;

CREATE FUNCTION core.resolve_grant_target(p_tenant uuid,p_principal uuid,p_installation uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE target uuid;
BEGIN
 IF (p_principal IS NULL)=(p_installation IS NULL) THEN
  PERFORM core.fail_closed('validation_failed','exactly one grant target'); END IF;
 IF p_installation IS NOT NULL THEN
  SELECT agent_principal_id INTO target FROM core.agent_installations
   WHERE tenant_id=p_tenant AND installation_id=p_installation AND status='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','installation'); END IF;
  IF (SELECT count(*) FROM core.agent_installations WHERE tenant_id=p_tenant
    AND agent_principal_id=target AND status='active')>1 THEN
   PERFORM core.fail_closed('validation_failed','shared principal requires explicit principal target'); END IF;
 ELSE target:=p_principal;
  PERFORM 1 FROM core.memberships WHERE tenant_id=p_tenant
   AND principal_id=target AND revoked_at IS NULL AND valid_from<=clock_timestamp()
   AND (valid_until IS NULL OR valid_until>clock_timestamp()) FOR SHARE;
  IF NOT FOUND THEN
   PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
    AND agent_principal_id=target AND status='active' FOR SHARE;
   IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','grant target tenant membership'); END IF;
  END IF;
 END IF;
 PERFORM 1 FROM core.principals WHERE principal_id=target AND status='active' FOR SHARE;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','principal'); END IF;
 RETURN target;
END;
$$;
ALTER FUNCTION core.resolve_grant_target(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_grant_target(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.validate_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_capability IS NULL OR length(p_capability)>128
  OR p_capability !~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'
  OR p_scope IS NULL OR jsonb_typeof(p_scope)<>'object'
  OR (p_scope<>'{}'::jsonb AND (jsonb_typeof(p_scope->'moduleKey') IS DISTINCT FROM 'string'
   OR (p_scope->>'moduleKey') !~ '^[a-z][a-z0-9._-]{1,95}$'
   OR p_scope<>jsonb_build_object('moduleKey',p_scope->>'moduleKey'))) THEN
  PERFORM core.fail_closed('validation_failed','capability or supported scope'); END IF;
 IF p_scope='{}'::jsonb THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM core.tenant_modules t
  JOIN core.modules m ON m.module_key=t.module_key AND m.publication_authority='approved_first_party'
  JOIN core.module_exports e ON e.module_key=t.module_key AND e.version=t.version
  WHERE t.tenant_id=p_tenant AND t.module_key=p_scope->>'moduleKey' AND t.status='installed'
   AND e.registration->>'capability'=p_capability
   AND ((e.registration->'callerKinds' ? 'tenant_client' AND EXISTS(
     SELECT 1 FROM core.application_bindings b WHERE b.tenant_id=p_tenant
      AND b.operator_principal_id=p_principal)) OR EXISTS(
     SELECT 1 FROM core.agent_installations i
      JOIN core.agent_installation_modules a ON a.tenant_id=i.tenant_id AND a.installation_id=i.installation_id
       AND a.module_key=t.module_key AND a.version=t.version
     WHERE i.tenant_id=p_tenant AND i.agent_principal_id=p_principal AND i.status='active'
      AND (e.kind NOT IN('query','command') OR e.registration->>'internal'='true'
       OR (e.registration->'callerKinds' ? 'fenced_worker' AND EXISTS(
        SELECT 1 FROM jsonb_array_elements(a.exports) x WHERE x->>'key'=e.export_key
         AND x->>'contractId'=e.contract_id AND x->>'exportVersion'=e.export_version)))))) THEN
  PERFORM core.fail_closed('permission_denied','module grant target or export'); END IF;
END;
$$;
ALTER FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) FROM PUBLIC;

CREATE FUNCTION core.record_capability_grant_change(g core.capability_grants,p_type text,p_key text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE stream uuid:=core.tenant_audit_stream_id(g.tenant_id); event uuid:=gen_random_uuid();
BEGIN
 PERFORM core.append_event(g.tenant_id,event,p_type,core.capability_grant_resource(g),
  NULL,NULL,stream,'capability-grant:'||event::text,NULL,NULL);
 PERFORM core.write_outbox(g.tenant_id,jsonb_build_object('kind','event.published','eventId',event,'streamId',stream));
 PERFORM core.maybe_failpoint('capability_grant_after_event');
END;
$$;
ALTER FUNCTION core.record_capability_grant_change(core.capability_grants,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_capability_grant_change(core.capability_grants,text,text) FROM PUBLIC;

CREATE FUNCTION core.cmd_grant_capability(p_tenant uuid,p_principal uuid,p_installation uuid,
 p_capability text,p_scope jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE replay jsonb; target uuid; g core.capability_grants; result jsonb;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 PERFORM core.require_active_tenant(p_tenant);
 IF p_key IS NULL OR length(p_key)<1 OR length(p_key)>256 OR p_key~'[[:cntrl:]]' THEN
  PERFORM core.fail_closed('validation_failed','idempotency key'); END IF;
 replay:=core.claim_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.create',p_key,p_hash);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 target:=core.resolve_grant_target(p_tenant,p_principal,p_installation);
 PERFORM core.validate_grant_scope(p_tenant,target,p_capability,p_scope);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||target::text||p_capability||p_scope::text,0));
 IF EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=p_tenant AND principal_id=target
   AND capability=p_capability AND scope=p_scope AND revoked_at IS NULL) THEN
  PERFORM core.fail_closed('version_conflict','equivalent grant active'); END IF;
 INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
  VALUES(p_tenant,gen_random_uuid(),target,p_capability,p_scope) RETURNING * INTO g;
 PERFORM core.record_capability_grant_change(g,'capability.granted',p_key);
 result:=core.capability_grant_resource(g);
 PERFORM core.finish_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.create',
  p_key,201,result,'capability_grant',g.grant_id);
 RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_grant_capability(uuid,uuid,uuid,text,jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_grant_capability(uuid,uuid,uuid,text,jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_grant_capability(uuid,uuid,uuid,text,jsonb,text,bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_revoke_capability(p_tenant uuid,p_grant uuid,p_version bigint,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE replay jsonb; g core.capability_grants; result jsonb;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 IF p_version IS NULL OR p_version<1 THEN PERFORM core.fail_closed('validation_failed','expected version'); END IF;
 IF p_key IS NULL OR length(p_key)<1 OR length(p_key)>256 OR p_key~'[[:cntrl:]]' THEN
  PERFORM core.fail_closed('validation_failed','idempotency key'); END IF;
 replay:=core.claim_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.revoke',p_key,p_hash);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 SELECT * INTO g FROM core.capability_grants WHERE tenant_id=p_tenant AND grant_id=p_grant FOR UPDATE;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','grant'); END IF;
 IF g.version<>p_version OR g.revoked_at IS NOT NULL THEN
  PERFORM core.fail_closed('version_conflict','grant changed or revoked'); END IF;
 UPDATE core.capability_grants SET revoked_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1
  WHERE tenant_id=p_tenant AND grant_id=p_grant RETURNING * INTO g;
 PERFORM core.record_capability_grant_change(g,'capability.revoked',p_key);
 result:=core.capability_grant_resource(g);
 PERFORM core.finish_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.revoke',
  p_key,200,result,'capability_grant',g.grant_id);
 RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_revoke_capability(uuid,uuid,bigint,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_revoke_capability(uuid,uuid,bigint,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_revoke_capability(uuid,uuid,bigint,text,bytea) TO agentdb_api;

CREATE FUNCTION core.list_capability_grants(p_tenant uuid,p_limit integer,p_after uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 IF p_limit IS NULL OR p_limit<1 OR p_limit>100 THEN PERFORM core.fail_closed('validation_failed','limit'); END IF;
 WITH page AS (SELECT g.* FROM core.capability_grants g WHERE tenant_id=p_tenant
  AND (p_after IS NULL OR grant_id>p_after) ORDER BY grant_id LIMIT p_limit+1),
 selected AS (SELECT * FROM page ORDER BY grant_id LIMIT p_limit)
 SELECT jsonb_build_object('items',COALESCE((SELECT jsonb_agg(core.capability_grant_resource(s::core.capability_grants)
  ORDER BY s.grant_id) FROM selected s),'[]'::jsonb),'nextCursor',CASE WHEN
  (SELECT count(*) FROM page)>p_limit THEN (SELECT grant_id FROM selected ORDER BY grant_id DESC LIMIT 1) ELSE NULL END)
 INTO result;
 RETURN result;
END;
$$;
ALTER FUNCTION core.list_capability_grants(uuid,integer,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.list_capability_grants(uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.list_capability_grants(uuid,integer,uuid) TO agentdb_api;

-- The administrative endpoints are additive. Retain the published worker wire
-- schema 211 and SDK compatibility surface; physical migration 214 is recorded
-- by the migrator and release manifest independently of that worker contract.
UPDATE core.component_versions
 SET version='2ab979c289805927f5a8f319f9ea5688bdd67f5adc71d41ec7786543bf9cd738',
 recorded_at=clock_timestamp() WHERE component='openapi';
UPDATE core.component_versions SET version='7b5b4cc1f3df73a737ad2834547e52e024c7aa4e918f752e4b08d2bdfc19f128',recorded_at=clock_timestamp()
 WHERE component='openapi';
