-- Restores the capability administration, message recipient authority and operator
-- bootstrap functions the clean baseline dropped while the API and the operator script
-- still call them. Ported from the final pre-baseline definitions and adapted to the
-- baseline model:
--   * agent installations are keyed by principal_id and carry lifecycle (not status);
--   * tenant modules are core.tenant_module_installations with exports in the approved
--     module_versions manifest and per-installation approved_exports;
--   * audit events are core.events rows written by core.record_tenant_event, attributed
--     to the acting principal (no per-tenant audit stream, outbox fan-out or failpoints);
--   * no seeded administrator exists, and identities carry a key id and PQ algorithm.

CREATE FUNCTION core.capability_grant_resource(g core.capability_grants) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('tenantId',g.tenant_id,'grantId',g.grant_id,
  'principalId',g.principal_id,'capability',g.capability,'scope',g.scope,
  'version',g.version,'createdAt',g.created_at,'updatedAt',g.updated_at,'revokedAt',g.revoked_at);
$$;
ALTER FUNCTION core.capability_grant_resource(core.capability_grants) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capability_grant_resource(core.capability_grants) FROM PUBLIC;

-- Only an active platform administrator in platform scope administers grants.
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

-- The target is an active tenant member or the principal of an active installation.
CREATE FUNCTION core.resolve_grant_target(p_tenant uuid,p_principal uuid,p_installation uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE target uuid;
BEGIN
 IF (p_principal IS NULL)=(p_installation IS NULL) THEN
  PERFORM core.fail_closed('validation_failed','exactly one grant target'); END IF;
 IF p_installation IS NOT NULL THEN
  SELECT principal_id INTO target FROM core.agent_installations
   WHERE tenant_id=p_tenant AND installation_id=p_installation AND lifecycle='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','installation'); END IF;
  IF (SELECT count(*) FROM core.agent_installations WHERE tenant_id=p_tenant
    AND principal_id=target AND lifecycle='active')>1 THEN
   PERFORM core.fail_closed('validation_failed','shared principal requires explicit principal target'); END IF;
 ELSE target:=p_principal;
  PERFORM 1 FROM core.memberships WHERE tenant_id=p_tenant
   AND principal_id=target AND revoked_at IS NULL AND valid_from<=clock_timestamp()
   AND (valid_until IS NULL OR valid_until>clock_timestamp()) FOR SHARE;
  IF NOT FOUND THEN
   PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
    AND principal_id=target AND lifecycle='active' FOR SHARE;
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

-- Invocation scopes: unscoped, or one approved first-party module export the target
-- installation is bound to. The baseline has no application operator bindings, so a
-- module-scoped grant always targets an active agent installation principal.
CREATE FUNCTION core.validate_invocation_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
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
 IF NOT EXISTS(SELECT 1 FROM core.tenant_module_installations t
  JOIN core.modules m ON m.module_key=t.module_key AND m.publication_authority='approved_first_party'
  JOIN core.module_versions v ON v.module_key=t.module_key AND v.version=t.module_version
   AND v.artifact_sha256=t.artifact_sha256
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v.manifest->'exports')='array'
   THEN v.manifest->'exports' ELSE '[]'::jsonb END) e
  JOIN core.agent_installations i ON i.tenant_id=t.tenant_id AND i.principal_id=p_principal
   AND i.lifecycle='active'
  JOIN core.agent_installation_modules a ON a.tenant_id=i.tenant_id
   AND a.installation_id=i.installation_id AND a.module_key=t.module_key
  WHERE t.tenant_id=p_tenant AND t.module_key=p_scope->>'moduleKey' AND t.status='active'
   AND e->>'capability'=p_capability
   AND (e->>'kind' NOT IN('query','command') OR e->>'internal'='true'
    OR (e->'callerKinds' ? 'fenced_worker' AND a.approved_exports @> jsonb_build_array(
     jsonb_build_object('key',e->>'key','kind',e->>'kind','exportVersion',e->>'version',
      'contractId',e->>'contractId'))))) THEN
  PERFORM core.fail_closed('permission_denied','module grant target or export'); END IF;
END;
$$;
ALTER FUNCTION core.validate_invocation_grant_scope(uuid,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_invocation_grant_scope(uuid,uuid,text,jsonb) FROM PUBLIC;

-- Effect scopes: installation settings and object reads. The baseline has no object
-- registry or context tables, so an object scope names an artifact of the tenant.
CREATE FUNCTION core.validate_grant_scope_before_messages(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE field text; stamp timestamptz;
BEGIN
 IF p_scope IS NULL OR jsonb_typeof(p_scope)<>'object' OR p_capability IS NULL THEN
  PERFORM core.fail_closed('validation_failed','capability or supported scope'); END IF;
 IF p_scope ? 'installationId' THEN
  IF p_capability NOT IN ('agent.settings.read','agent.settings.write')
   OR jsonb_typeof(p_scope->'installationId') IS DISTINCT FROM 'string'
   OR p_scope->>'installationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR p_scope<>jsonb_build_object('installationId',p_scope->>'installationId') THEN
   PERFORM core.fail_closed('validation_failed','installation settings scope'); END IF;
  PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
   AND installation_id=(p_scope->>'installationId')::uuid AND lifecycle='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','settings installation'); END IF;
  RETURN;
 END IF;
 IF NOT (p_scope ? 'objectId') THEN
  PERFORM core.validate_invocation_grant_scope(p_tenant,p_principal,p_capability,p_scope);
  RETURN;
 END IF;
 IF p_capability NOT IN ('object.read','object.events.read')
  OR jsonb_typeof(p_scope->'objectId') IS DISTINCT FROM 'string'
  OR p_scope->>'objectId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_scope) k
   WHERE k NOT IN ('objectId','purpose','maxClassification','validFrom','validUntil'))
  OR (p_scope ? 'purpose' AND (jsonb_typeof(p_scope->'purpose') IS DISTINCT FROM 'string'
   OR p_scope->>'purpose' !~ '^[a-z][a-z0-9._:-]{0,127}$'))
  OR (p_scope ? 'maxClassification' AND (jsonb_typeof(p_scope->'maxClassification') IS DISTINCT FROM 'string'
   OR p_scope->>'maxClassification' NOT IN ('public','internal','confidential','restricted'))) THEN
  PERFORM core.fail_closed('validation_failed','object effect scope'); END IF;
 FOREACH field IN ARRAY ARRAY['validFrom','validUntil'] LOOP
  IF p_scope ? field THEN
   IF jsonb_typeof(p_scope->field) IS DISTINCT FROM 'string'
    OR p_scope->>field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
    OR NOT pg_input_is_valid(p_scope->>field,'timestamptz') THEN
    PERFORM core.fail_closed('validation_failed','canonical UTC object validity'); END IF;
   stamp:=(p_scope->>field)::timestamptz;
   IF to_char(stamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>p_scope->>field THEN
    PERFORM core.fail_closed('validation_failed','canonical UTC object validity'); END IF;
  END IF;
 END LOOP;
 IF p_scope ? 'validFrom' AND p_scope ? 'validUntil'
  AND (p_scope->>'validFrom')::timestamptz >= (p_scope->>'validUntil')::timestamptz THEN
  PERFORM core.fail_closed('validation_failed','object validity interval'); END IF;
 PERFORM 1 FROM core.artifacts WHERE tenant_id=p_tenant
  AND artifact_id=(p_scope->>'objectId')::uuid FOR SHARE;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','effect object'); END IF;
END;
$$;
ALTER FUNCTION core.validate_grant_scope_before_messages(uuid,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_grant_scope_before_messages(uuid,uuid,text,jsonb) FROM PUBLIC;

-- Message authority is only ever recipient-scoped: require_message_capability and the
-- native read path match the exact recipient, so an unscoped message grant is refused.
CREATE FUNCTION core.validate_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_scope ? 'recipientId' OR p_capability IN('messages.send','messages.read','messages.cancel') THEN
  IF p_capability NOT IN('messages.send','messages.read','messages.cancel')
   OR jsonb_typeof(p_scope->'recipientId') IS DISTINCT FROM 'string'
   OR length(p_scope->>'recipientId') NOT BETWEEN 1 AND 256
   OR p_scope<>jsonb_build_object('recipientId',p_scope->>'recipientId') THEN
   PERFORM core.fail_closed('validation_failed','message recipient scope'); END IF;
 ELSE PERFORM core.validate_grant_scope_before_messages(p_tenant,p_principal,p_capability,p_scope);
 END IF;
END; $$;
ALTER FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) FROM PUBLIC;

CREATE FUNCTION core.record_capability_grant_change(g core.capability_grants,p_type text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.record_tenant_event(g.tenant_id,p_type,core.capability_grant_resource(g));
END;
$$;
ALTER FUNCTION core.record_capability_grant_change(core.capability_grants,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_capability_grant_change(core.capability_grants,text) FROM PUBLIC;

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
 PERFORM core.record_capability_grant_change(g,'capability.granted');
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
 PERFORM core.record_capability_grant_change(g,'capability.revoked');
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

-- Sending, reading and cancelling need an active member holding an unrevoked grant
-- for exactly this recipient in the request tenant.
CREATE FUNCTION core.require_message_capability(p_recipient text,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF p_action NOT IN('send','read','cancel') THEN PERFORM core.fail_closed('permission_denied','message action'); END IF;
 PERFORM g.grant_id FROM core.principals x JOIN core.memberships m ON m.principal_id=x.principal_id
  JOIN core.capability_grants g ON g.principal_id=x.principal_id AND g.tenant_id=m.tenant_id
  WHERE x.principal_id=p AND x.status='active' AND m.tenant_id=t AND m.revoked_at IS NULL
   AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
   AND g.capability='messages.'||p_action AND g.revoked_at IS NULL
   AND g.scope=jsonb_build_object('recipientId',p_recipient) FOR SHARE OF g,m,x;
 IF NOT FOUND THEN
  PERFORM core.fail_closed('permission_denied','message recipient');
 END IF;
END; $$;
ALTER FUNCTION core.require_message_capability(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_message_capability(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_message_capability(text,text) TO agentdb_api,agentdb_queue_api;

-- Explicit operator-only initial authority binding; never called by service startup.
-- An untouched baseline holds no principals, identities, tenants, memberships or
-- publishers. Platform scope is set only while the forced-RLS emptiness checks run so
-- they see every tenant row; the caller's scope is restored before returning.
CREATE FUNCTION core.bootstrap_operator(p_issuer text, p_subject text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_receipt core.operator_bootstrap%ROWTYPE;
  v_admin constant uuid := '11111111-1111-1111-1111-111111111111';
  v_identity uuid := gen_random_uuid();
  v_scope text := current_setting('agentdb.scope', true);
  v_untouched boolean;
BEGIN
  IF p_issuer IS NULL OR p_subject IS NULL OR p_issuer<>lower(btrim(p_issuer))
     OR p_issuer !~ '^https://[^/@?#[:space:]]+(:[0-9]+)?(/[^?#[:space:]]*)?$'
     OR char_length(p_issuer)>512 OR char_length(p_subject) NOT BETWEEN 1 AND 512
     OR p_subject<>btrim(p_subject) THEN
    PERFORM core.fail_closed('validation_failed', 'invalid bootstrap binding');
  END IF;
  -- Serialize retries and fence concurrent authority/provisioning changes.
  LOCK TABLE core.operator_bootstrap, core.tenants, core.principals,
    core.principal_identities, core.memberships, core.publishers IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO v_receipt FROM core.operator_bootstrap WHERE bootstrap_key='singleton';
  IF FOUND THEN
    IF v_receipt.issuer<>p_issuer OR v_receipt.subject<>p_subject OR NOT EXISTS (
      SELECT 1 FROM core.principal_identities i JOIN core.principals p USING (principal_id)
      WHERE i.issuer=p_issuer AND i.subject=p_subject
        AND i.principal_id=v_receipt.principal_id AND i.revoked_at IS NULL
        AND p.kind='platform_admin' AND p.status='active'
    ) THEN
      PERFORM core.fail_closed('version_conflict', 'bootstrap binding differs or is revoked');
    END IF;
    RETURN jsonb_build_object('principalId',v_receipt.principal_id,'completedAt',v_receipt.completed_at);
  END IF;
  PERFORM set_config('agentdb.scope', 'platform', true);
  v_untouched := NOT EXISTS (SELECT 1 FROM core.tenants) AND NOT EXISTS (SELECT 1 FROM core.memberships)
     AND NOT EXISTS (SELECT 1 FROM core.publishers) AND NOT EXISTS (SELECT 1 FROM core.principals)
     AND NOT EXISTS (SELECT 1 FROM core.principal_identities);
  PERFORM set_config('agentdb.scope', COALESCE(v_scope, ''), true);
  IF NOT v_untouched THEN
    PERFORM core.fail_closed('invalid_transition', 'bootstrap requires an untouched installation');
  END IF;
  INSERT INTO core.principals(principal_id,kind,display_name,status)
    VALUES(v_admin,'platform_admin','Platform operator','active');
  INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject,key_id,key_algorithm)
    VALUES(v_identity,v_admin,p_issuer,p_subject,'bootstrap:'||v_identity::text,'ML-DSA-65');
  INSERT INTO core.operator_bootstrap(bootstrap_key,principal_id,issuer,subject,key_algorithm)
    VALUES('singleton',v_admin,p_issuer,p_subject,'ML-DSA-65')
    RETURNING * INTO v_receipt;
  RETURN jsonb_build_object('principalId',v_receipt.principal_id,'completedAt',v_receipt.completed_at);
END;
$$;
ALTER FUNCTION core.bootstrap_operator(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bootstrap_operator(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bootstrap_operator(text,text) TO agentdb_migrator;
