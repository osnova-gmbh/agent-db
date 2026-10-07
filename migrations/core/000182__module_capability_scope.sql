-- Module grants name exactly one approved module. Historical unscoped grants
-- remain unscoped until an authorized operator converts a specific grant.
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.scope ? 'moduleKey'
   AND (jsonb_typeof(g.scope) <> 'object' OR jsonb_typeof(g.scope->'moduleKey') <> 'string'
     OR (g.scope->>'moduleKey') !~ '^[a-z][a-z0-9._-]{1,95}$'
     OR g.scope <> jsonb_build_object('moduleKey',g.scope->>'moduleKey'))) THEN
  PERFORM core.fail_closed('validation_failed','invalid historical module grant scope');
 END IF;
END $$;

ALTER TABLE core.capability_grants ADD CONSTRAINT capability_grants_module_scope_check
 CHECK (jsonb_typeof(scope)='object' AND (NOT (scope ? 'moduleKey') OR
  (jsonb_typeof(scope->'moduleKey')='string'
   AND (scope->>'moduleKey') ~ '^[a-z][a-z0-9._-]{1,95}$'
   AND scope=jsonb_build_object('moduleKey',scope->>'moduleKey'))));

-- Historical duplicate active grants predate the module identity. Keep the
-- oldest grant and record every revocation before enforcing uniqueness.
DO $$
DECLARE duplicate record;
BEGIN
 PERFORM core.adopt_system_context();
 FOR duplicate IN
  SELECT tenant_id,grant_id,principal_id,capability,scope->>'moduleKey' AS module_key,version
  FROM (SELECT g.*,row_number() OVER (
    PARTITION BY tenant_id,principal_id,capability,scope->>'moduleKey'
    ORDER BY created_at,grant_id) AS position
    FROM core.capability_grants g WHERE revoked_at IS NULL AND scope ? 'moduleKey') ranked
  WHERE position>1 ORDER BY tenant_id,principal_id,capability,module_key,grant_id
 LOOP
  UPDATE core.capability_grants SET revoked_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1
   WHERE tenant_id=duplicate.tenant_id AND grant_id=duplicate.grant_id;
  PERFORM core.append_event(duplicate.tenant_id,gen_random_uuid(),'module.grant.changed',
   jsonb_build_object('moduleKey',duplicate.module_key,'grantId',duplicate.grant_id,
    'principalId',duplicate.principal_id,'capability',duplicate.capability,
    'reason','duplicate_active_grant_reconciled','version',duplicate.version+1),
   NULL,NULL,core.tenant_audit_stream_id(duplicate.tenant_id),
   'module-grant-reconcile:'||duplicate.grant_id::text,NULL,NULL);
 END LOOP;
END $$;

CREATE UNIQUE INDEX capability_grants_active_module_unique
 ON core.capability_grants(tenant_id,principal_id,capability,(scope->>'moduleKey'))
 WHERE revoked_at IS NULL AND scope ? 'moduleKey';

CREATE FUNCTION core.migrate_legacy_module_grant(
 p_tenant uuid,p_grant_id uuid,p_module_key text,p_capability text,p_expected_version bigint
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE grant_row core.capability_grants%ROWTYPE; target_version text;
BEGIN
 PERFORM core.adopt_system_context();
 PERFORM core.require_scope('platform');
 PERFORM pg_advisory_xact_lock(1094992433,1);
 IF p_tenant IS NULL OR p_grant_id IS NULL OR p_module_key IS NULL
   OR p_module_key !~ '^[a-z][a-z0-9._-]{1,95}$' OR p_capability IS NULL
   OR p_expected_version IS NULL THEN
  PERFORM core.fail_closed('validation_failed','legacy module grant identity'); END IF;
 SELECT * INTO grant_row FROM core.capability_grants
  WHERE tenant_id=p_tenant AND grant_id=p_grant_id FOR UPDATE;
 IF grant_row.grant_id IS NULL OR grant_row.revoked_at IS NOT NULL
   OR grant_row.scope <> '{}'::jsonb OR grant_row.capability IS DISTINCT FROM p_capability
   OR grant_row.version IS DISTINCT FROM p_expected_version THEN
  PERFORM core.fail_closed('version_conflict','legacy module grant'); END IF;
 PERFORM core.require_active_tenant(p_tenant);
 IF NOT EXISTS(SELECT 1 FROM core.principals p WHERE p.principal_id=grant_row.principal_id
   AND p.status='active') THEN
  PERFORM core.fail_closed('permission_denied','legacy module grant principal'); END IF;
 SELECT t.version INTO target_version FROM core.tenant_modules t
  JOIN core.module_versions v ON v.module_key=t.module_key AND v.version=t.version
   AND v.artifact_sha256=t.artifact_sha256
  JOIN core.modules m ON m.module_key=t.module_key
  WHERE t.tenant_id=p_tenant AND t.module_key=p_module_key AND t.status='installed'
   AND m.publication_authority='approved_first_party';
 IF target_version IS NULL OR NOT EXISTS(
  SELECT 1 FROM core.module_exports e
  WHERE e.module_key=p_module_key AND e.version=target_version
   AND e.registration->>'capability'=p_capability
   AND (e.registration->'callerKinds' ? 'tenant_client' AND EXISTS(
     SELECT 1 FROM core.application_bindings b
      WHERE b.tenant_id=p_tenant AND b.operator_principal_id=grant_row.principal_id)
    OR EXISTS(SELECT 1 FROM core.agent_installations i
      JOIN core.agent_installation_modules a ON a.tenant_id=i.tenant_id
       AND a.installation_id=i.installation_id AND a.module_key=p_module_key
       AND a.version=target_version
      WHERE i.tenant_id=p_tenant AND i.status='active'
       AND i.agent_principal_id=grant_row.principal_id
       AND (e.kind NOT IN('query','command') OR e.registration->>'internal'='true'
        OR e.registration->'callerKinds' ? 'fenced_worker' AND EXISTS(
         SELECT 1 FROM jsonb_array_elements(a.exports) x WHERE x->>'key'=e.export_key
          AND x->>'contractId'=e.contract_id AND x->>'exportVersion'=e.export_version))))) THEN
  PERFORM core.fail_closed('permission_denied','legacy module grant target'); END IF;
 IF EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=p_tenant
   AND g.principal_id=grant_row.principal_id AND g.capability=p_capability
   AND g.scope=jsonb_build_object('moduleKey',p_module_key) AND g.revoked_at IS NULL) THEN
  PERFORM core.fail_closed('idempotency_conflict','module grant already active'); END IF;
 UPDATE core.capability_grants SET scope=jsonb_build_object('moduleKey',p_module_key),
  version=version+1,updated_at=clock_timestamp()
  WHERE tenant_id=p_tenant AND grant_id=p_grant_id;
 PERFORM core.append_event(p_tenant,gen_random_uuid(),'module.grant.changed',
  jsonb_build_object('moduleKey',p_module_key,'grantId',p_grant_id,
   'principalId',grant_row.principal_id,'capability',p_capability,
   'reason','legacy_unscoped_grant_converted','version',p_expected_version+1,
   'migrationRole',session_user),
  NULL,NULL,core.tenant_audit_stream_id(p_tenant),
  'module-grant-migrate:'||p_grant_id::text||':'||(p_expected_version+1)::text,NULL,NULL);
END $$;
ALTER FUNCTION core.migrate_legacy_module_grant(uuid,uuid,text,text,bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.migrate_legacy_module_grant(uuid,uuid,text,text,bigint)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.migrate_legacy_module_grant(uuid,uuid,text,text,bigint)
 TO agentdb_migrator;

-- An old three-argument call must never interpret an unscoped grant as module authority.
CREATE OR REPLACE FUNCTION core.module_has_capability(p_tenant uuid,p_principal uuid,p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT false; $$;
CREATE FUNCTION core.module_has_capability(p_tenant uuid,p_principal uuid,p_module text,p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=p_tenant
  AND g.principal_id=p_principal AND g.capability=p_capability AND g.revoked_at IS NULL
  AND g.scope=jsonb_build_object('moduleKey',p_module));
$$;
ALTER FUNCTION core.module_has_capability(uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_has_capability(uuid,uuid,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;


-- Scoped authority in require_module_context (from 000169__module_dispatch_context.sql).
CREATE OR REPLACE FUNCTION core.require_module_context(ctx jsonb,p_module text,p_capability text,p_callers text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c core.module_dispatch_contexts; a core.work_attempts; principal uuid;
BEGIN
 SELECT * INTO c FROM core.module_dispatch_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND context_id=(ctx->>'contextId')::uuid;
 IF c.context IS DISTINCT FROM ctx OR ctx->>'moduleKey' IS DISTINCT FROM p_module OR NOT(ctx->>'callerKind'=ANY(p_callers)) OR NOT c.coverage_approved OR ctx->>'principalId' IS DISTINCT FROM core.current_principal_id()::text THEN PERFORM core.fail_closed('permission_denied','module context'); END IF;
 PERFORM core.require_active_tenant((ctx->>'tenantId')::uuid);
 principal:=(ctx->>'principalId')::uuid;
 IF ctx->>'callerKind'='fenced_worker' THEN
  a:=core.require_current_attempt((ctx->>'attemptId')::uuid,(ctx->>'generation')::integer);
  PERFORM core.queue_delivery_target(a.attempt_id,core.current_principal_id(),c.attempt_token);
  SELECT agent_principal_id INTO principal FROM core.agent_installations WHERE tenant_id=a.tenant_id AND installation_id=(ctx->>'installationId')::uuid AND status='active';
 ELSE
  PERFORM core.require_scope('tenant');
  IF (ctx->>'tenantId')::uuid IS DISTINCT FROM core.current_tenant_id() THEN PERFORM core.fail_closed('tenant_scope_violation','module context'); END IF;
  IF ctx->>'hookAuthority'='true' THEN
   SELECT agent_principal_id INTO principal FROM core.agent_installations WHERE tenant_id=(ctx->>'tenantId')::uuid AND installation_id=(ctx->>'installationId')::uuid AND status='active';
  END IF;
 END IF;
 IF principal IS NULL OR NOT core.module_has_capability((ctx->>'tenantId')::uuid,principal,p_module,p_capability) THEN PERFORM core.fail_closed('permission_denied','module capability'); END IF;
END $$;


-- Scoped authority in get_module_readiness (from 000171__module_run_pins.sql).
CREATE OR REPLACE FUNCTION core.get_module_readiness(p_install uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; packages jsonb; failures jsonb:='[]'; d core.agent_installation_modules; e jsonb;
BEGIN
 PERFORM core.require_scope('worker');
 SELECT i1.* INTO i FROM core.agent_installations i1 WHERE i1.installation_id=p_install AND i1.status='active' AND EXISTS(SELECT 1 FROM core.agent_deployments deployment JOIN core.pool_workers w USING(pool_id) WHERE deployment.tenant_id=i1.tenant_id AND deployment.installation_id=i1.installation_id AND deployment.status='active' AND w.principal_id=core.current_principal_id() AND w.status='active');
 IF i.installation_id IS NULL THEN PERFORM core.fail_closed('not_found','agent installation'); END IF;
 FOR d IN SELECT * FROM core.agent_installation_modules WHERE tenant_id=i.tenant_id AND installation_id=i.installation_id LOOP
  IF NOT EXISTS(SELECT 1 FROM core.tenant_modules t WHERE t.tenant_id=d.tenant_id AND t.module_key=d.module_key AND t.status='installed' AND (t.version=d.version OR EXISTS(SELECT 1 FROM core.run_module_dependencies p JOIN core.runs r USING(tenant_id,run_id) WHERE p.tenant_id=d.tenant_id AND p.module_key=d.module_key AND p.version=d.version AND r.installation_id=i.installation_id AND r.lifecycle NOT IN('succeeded','failed','cancelled')))) THEN failures:=failures||jsonb_build_array(jsonb_build_object('moduleKey',d.module_key,'code','capability_not_installed','message','required module unavailable')); END IF;
  FOR e IN SELECT value FROM jsonb_array_elements(d.exports) LOOP
   IF NOT EXISTS(SELECT 1 FROM core.module_exports x WHERE x.module_key=d.module_key AND x.version=d.version AND x.export_key=e->>'key' AND x.export_version=e->>'exportVersion' AND x.contract_id=e->>'contractId' AND core.module_has_capability(i.tenant_id,i.agent_principal_id,d.module_key,x.registration->>'capability')) THEN failures:=failures||jsonb_build_array(jsonb_build_object('moduleKey',d.module_key,'code','permission_denied','message','required export or grant unavailable')); END IF;
  END LOOP;
 END LOOP;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,'version',version,'artifactSha256',artifact_sha256,'exports',exports) ORDER BY module_key),'[]') INTO packages FROM core.agent_installation_modules WHERE tenant_id=i.tenant_id AND installation_id=i.installation_id;
 RETURN jsonb_build_object('ready',jsonb_array_length(failures)=0,'databasePackages',packages,'failures',failures);
END $$;


-- Scoped authority in module_catalog (from 000173__module_resource_facade.sql).
CREATE OR REPLACE FUNCTION core.module_catalog() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(core.current_tenant_id());
 RETURN jsonb_build_object('formatVersion',1,'resources',COALESCE((SELECT jsonb_agg(r.registration||jsonb_build_object('moduleKey',r.module_key,'moduleVersion',r.version,'artifactSha256',t.artifact_sha256,'exports',(SELECT jsonb_agg(x.registration-'functionName') FROM core.module_exports x WHERE x.module_key=r.module_key AND x.version=r.version AND x.registration->'callerKinds' ? 'tenant_client' AND core.module_has_capability(t.tenant_id,core.current_principal_id(),r.module_key,x.registration->>'capability')))) FROM core.tenant_modules t JOIN core.module_resources r ON r.module_key=t.module_key AND r.version=t.version WHERE t.tenant_id=core.current_tenant_id() AND t.status='installed' AND EXISTS(SELECT 1 FROM core.module_exports e WHERE e.module_key=r.module_key AND e.version=r.version AND e.export_key=r.registration->>'get' AND core.module_has_capability(t.tenant_id,core.current_principal_id(),r.module_key,e.registration->>'capability'))),'[]'));
END $$;


-- Scoped authority in module_dispatch (from 000180__module_command_exact_replay.sql).
CREATE OR REPLACE FUNCTION core.module_dispatch(p jsonb,p_key text,p_hash bytea,p_material_only boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id(); principal uuid:=core.current_principal_id(); kind text; v_version text; digest text;
 m core.module_versions; e core.module_exports; a core.work_attempts; r core.runs; pin core.run_module_dependencies; c jsonb; schema_name name;
 result jsonb; coverage jsonb:='[]'; invocation uuid; replay core.module_command_invocations; worker_replay core.module_worker_receipts; commitment bytea; denied boolean; registration jsonb; material jsonb; evidence jsonb; validator core.module_exports; q core.module_exports; row jsonb; items jsonb:='[]'; evidence_materials jsonb:='{}'; token text; capability_principal uuid; settings jsonb; settings_revision bigint; settings_source jsonb;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT p ?& ARRAY['moduleKey','exportKey','kind','input'] OR octet_length(p::text)>2097152 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) x WHERE x NOT IN('moduleKey','exportKey','kind','input','moduleVersion','artifactSha256','exportVersion','contractId','attemptId','generation','executionId','attemptToken','workerRequestId','materials','evidenceLoadFailed')) THEN PERFORM core.fail_closed('validation_failed','module envelope'); END IF;
 IF p->>'moduleKey' !~ '^[a-z][a-z0-9._-]{1,95}$' OR p->>'exportKey' !~ '^[a-z][a-z0-9._-]{1,95}$' OR p->>'kind' NOT IN('command','query') OR octet_length((p->'input')::text)>262144 THEN PERFORM core.fail_closed('validation_failed','module envelope'); END IF;
 IF core.current_scope()='worker' THEN
  kind:='fenced_worker'; token:=p->>'attemptToken';
  a:=core.require_current_attempt((p->>'attemptId')::uuid,(p->>'generation')::integer);
  PERFORM core.queue_delivery_target(a.attempt_id,principal,token); tenant:=a.tenant_id;
  SELECT r1.* INTO r FROM core.runs r1 JOIN core.executions x USING(tenant_id,run_id) WHERE x.tenant_id=tenant AND x.execution_id=(p->>'executionId')::uuid AND x.attempt_id=a.attempt_id AND x.lifecycle='running';
  IF r.run_id IS NULL THEN PERFORM core.fail_closed('stale_attempt','module execution'); END IF;
  SELECT * INTO pin FROM core.run_module_dependencies WHERE tenant_id=tenant AND run_id=r.run_id AND module_key=p->>'moduleKey';
  IF pin.module_key IS NULL OR pin.version IS DISTINCT FROM p->>'moduleVersion' OR pin.artifact_sha256 IS DISTINCT FROM p->>'artifactSha256' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(pin.exports) x WHERE x->>'key'=p->>'exportKey' AND x->>'kind'=p->>'kind' AND x->>'exportVersion'=p->>'exportVersion' AND x->>'contractId'=p->>'contractId') THEN PERFORM core.fail_closed('capability_not_installed','pinned module export'); END IF;
  v_version:=pin.version;digest:=pin.artifact_sha256;
  SELECT agent_principal_id INTO capability_principal FROM core.agent_installations WHERE tenant_id=tenant AND installation_id=r.installation_id AND status='active';
 ELSE
  PERFORM core.require_scope('tenant');kind:='tenant_client';capability_principal:=principal;
  SELECT t.version,t.artifact_sha256 INTO v_version,digest FROM core.tenant_modules t WHERE tenant_id=tenant AND module_key=p->>'moduleKey' AND status='installed';
  IF v_version IS NULL THEN PERFORM core.fail_closed('not_found','module'); END IF;
 END IF;
 PERFORM core.require_active_tenant(tenant);
 SELECT * INTO m FROM core.module_versions WHERE module_key=p->>'moduleKey' AND module_versions.version=v_version AND artifact_sha256=digest;
 SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=p->>'exportKey' AND module_exports.kind=p->>'kind';
 IF e.export_key IS NULL OR e.registration->>'internal'='true' OR NOT e.registration->'callerKinds' ? kind OR NOT core.module_has_capability(tenant,capability_principal,m.module_key,e.registration->>'capability') THEN PERFORM core.fail_closed('not_found','registered export'); END IF;
 IF kind='tenant_client' AND (p ? 'attemptId' OR p ? 'executionId' OR p ? 'generation' OR p ? 'attemptToken') THEN PERFORM core.fail_closed('permission_denied','client worker context'); END IF;
 IF kind='tenant_client' AND ((p ? 'moduleVersion' AND p->>'moduleVersion' IS DISTINCT FROM m.version) OR (p ? 'artifactSha256' AND p->>'artifactSha256' IS DISTINCT FROM digest) OR (p ? 'contractId' AND p->>'contractId' IS DISTINCT FROM e.contract_id) OR (p ? 'exportVersion' AND p->>'exportVersion' IS DISTINCT FROM e.export_version)) THEN PERFORM core.fail_closed('version_conflict','module contract'); END IF;
 -- Tenant receipts are interpreted only under their exact immutable contract.
 -- Authority and explicit envelope pins have already been checked above.
 IF kind='tenant_client' AND e.kind='command' THEN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','Idempotency-Key required'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||principal::text||m.module_key||e.export_key||p_key,172));
  -- The lock may wait across committed revocation or installation changes.
  -- Reuse canonical request authority, then refresh the exact installed tuple.
  PERFORM core.begin_request('tenant',tenant,principal,ctx.request_id,ctx.correlation_id,NULL)
   FROM core.request_contexts ctx WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
  IF NOT FOUND THEN PERFORM core.fail_closed('authentication_required','missing request context'); END IF;
  PERFORM core.require_active_tenant(tenant);
  SELECT t.version,t.artifact_sha256 INTO v_version,digest FROM core.tenant_modules t WHERE tenant_id=tenant AND module_key=p->>'moduleKey' AND status='installed';
  IF v_version IS NULL THEN PERFORM core.fail_closed('not_found','module'); END IF;
  SELECT * INTO m FROM core.module_versions WHERE module_key=p->>'moduleKey' AND module_versions.version=v_version AND artifact_sha256=digest;
  SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=p->>'exportKey' AND module_exports.kind=p->>'kind';
  IF e.export_key IS NULL OR e.registration->>'internal'='true' OR NOT e.registration->'callerKinds' ? kind OR NOT core.module_has_capability(tenant,capability_principal,m.module_key,e.registration->>'capability') THEN PERFORM core.fail_closed('not_found','registered export'); END IF;
  IF (p ? 'moduleVersion' AND p->>'moduleVersion' IS DISTINCT FROM m.version) OR (p ? 'artifactSha256' AND p->>'artifactSha256' IS DISTINCT FROM digest) OR (p ? 'contractId' AND p->>'contractId' IS DISTINCT FROM e.contract_id) OR (p ? 'exportVersion' AND p->>'exportVersion' IS DISTINCT FROM e.export_version) THEN PERFORM core.fail_closed('version_conflict','module contract'); END IF;
  commitment:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object('moduleKey',m.module_key,'exportKey',e.export_key,'input',p->'input')),'UTF8'));
  SELECT * INTO replay FROM core.module_command_invocations WHERE tenant_id=tenant AND principal_id=principal AND module_key=m.module_key AND export_key=e.export_key AND idempotency_key=p_key;
  IF replay.invocation_id IS NOT NULL THEN
   IF replay.request_sha256 IS DISTINCT FROM commitment THEN PERFORM core.fail_closed('idempotency_conflict','module invocation'); END IF;
   IF replay.module_version IS DISTINCT FROM m.version OR replay.artifact_sha256 IS DISTINCT FROM digest OR replay.export_version IS DISTINCT FROM e.export_version OR replay.contract_id IS DISTINCT FROM e.contract_id THEN PERFORM core.fail_closed('version_conflict','module replay contract'); END IF;
   IF p_material_only THEN RETURN jsonb_build_object('materials','[]'::jsonb,'maxBytes',1048576); END IF;
   RETURN replay.result;
  END IF;
 END IF;
 PERFORM core.assert_module_value(e.registration->'inputSchema',p->'input');
 SELECT s.schema_name INTO schema_name FROM core.tenant_domain_schemas s WHERE tenant_id=tenant;
 settings:=COALESCE(pin.settings#>'{values}',m.manifest#>'{settings,defaults}','{}');
 IF kind='tenant_client' THEN
  SELECT v.values,s.revision INTO settings_source,settings_revision FROM core.tenant_settings s JOIN core.tenant_settings_versions v USING(tenant_id,settings_version_id) WHERE s.tenant_id=tenant AND s.module_key=m.module_key;
  settings:=core.module_merge_settings(settings,COALESCE(settings_source,'{}'));
 END IF;
 IF m.manifest ? 'settings' THEN PERFORM core.assert_module_value(m.manifest#>'{settings,schema}',settings); END IF;
 c:=jsonb_build_object('contextId',gen_random_uuid(),'tenantId',tenant,'principalId',principal,'callerKind',kind,'moduleKey',m.module_key,'moduleVersion',m.version,'artifactSha256',digest,'exportKey',e.export_key,'exportVersion',e.export_version,'contractId',e.contract_id,'settings',settings,'tenantSettingsRevision',COALESCE(settings_revision,(pin.settings->>'tenantRevision')::bigint,0),'installationSettingsRevision',COALESCE((pin.settings->>'installationRevision')::bigint,0));
 c:=c||jsonb_build_object('settingsSourceRevisions',jsonb_build_object('tenantRevision',COALESCE(settings_revision,(pin.settings->>'tenantRevision')::bigint,0),'legacySettingsRevision',COALESCE((pin.settings->>'legacySettingsRevision')::bigint,0),'installationRevision',COALESCE((pin.settings->>'installationRevision')::bigint,0)));
 IF kind='fenced_worker' THEN c:=c||jsonb_build_object('installationId',r.installation_id,'runId',r.run_id,'executionId',p->>'executionId','attemptId',a.attempt_id,'generation',a.generation); END IF;
 INSERT INTO core.module_dispatch_contexts VALUES(pg_backend_pid(),pg_current_xact_id(),(c->>'contextId')::uuid,c,token,true);
 denied:=p->>'evidenceLoadFailed'='true';denied:=COALESCE(denied,false);
 IF p ? 'materials' AND jsonb_typeof(p->'materials') IS DISTINCT FROM 'array' THEN denied:=true;p:=p||jsonb_build_object('materials','[]'::jsonb); END IF;
 FOR evidence IN SELECT x FROM jsonb_array_elements(COALESCE(m.manifest->'evidence','[]')) x WHERE e.registration->'evidence' ? (x->>'key') LOOP
 BEGIN
  SELECT * INTO q FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=evidence->>'materialQuery' AND module_exports.kind='query';
  material:=core.module_invoke_internal(c,q.export_key,p->'input');
  IF jsonb_typeof(material) IS DISTINCT FROM 'array' THEN denied:=true;CONTINUE; END IF;
  IF jsonb_array_length(material)>(evidence->>'maxItems')::integer THEN denied:=true;CONTINUE; END IF;
  IF (SELECT COALESCE(sum(byte_length),0) FROM (SELECT DISTINCT x->>'artifactId',(x->>'byteLength')::bigint AS byte_length FROM jsonb_array_elements(material) x) refs)>(evidence->>'maxBytes')::bigint THEN denied:=true;CONTINUE; END IF;
  evidence_materials:=jsonb_set(evidence_materials,ARRAY[evidence->>'key'],material,true);
  FOR row IN SELECT value FROM jsonb_array_elements(material) LOOP
   IF NOT EXISTS(SELECT 1 FROM core.artifacts ar WHERE ar.tenant_id=tenant AND ar.artifact_id=(row->>'artifactId')::uuid AND encode(ar.sha256,'hex')=row->>'sha256' AND ar.byte_length=(row->>'byteLength')::bigint AND ar.byte_length<=(evidence->>'maxBytes')::bigint) THEN denied:=true;CONTINUE; END IF;
   IF row->>'purpose' IS NULL OR length(row->>'purpose') NOT BETWEEN 1 AND 128 THEN denied:=true;CONTINUE; END IF;
   PERFORM core.lock_finalized_artifact(tenant,(row->>'artifactId')::uuid,decode(row->>'sha256','hex'));
   items:=items||jsonb_build_array(row||jsonb_build_object('handle',(SELECT storage_uri FROM core.artifacts WHERE tenant_id=tenant AND artifact_id=(row->>'artifactId')::uuid)));
  END LOOP;
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 END LOOP;
 IF (SELECT count(DISTINCT x->>'artifactId') FROM jsonb_array_elements(items) x)>16 OR (SELECT COALESCE(sum(byte_length),0) FROM (SELECT DISTINCT x->>'artifactId',(x->>'byteLength')::bigint AS byte_length FROM jsonb_array_elements(items) x) refs)>1048576 THEN denied:=true; END IF;
 IF p_material_only THEN DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid; RETURN jsonb_build_object('materials',items,'maxBytes',1048576); END IF;
 IF p ? 'materials' AND (jsonb_typeof(p->'materials') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'materials')>16 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'materials') loaded WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(items) expected WHERE expected->>'artifactId'=loaded->>'artifactId' AND expected->>'sha256'=loaded->>'sha256' AND expected->>'byteLength'=loaded->>'byteLength')) OR (SELECT count(*) FROM jsonb_array_elements(p->'materials'))<>(SELECT count(DISTINCT x->>'artifactId') FROM jsonb_array_elements(p->'materials') x)) THEN denied:=true; END IF;
 -- All commitments and the entire loaded envelope are checked before any validator
 -- sees bytes. Purpose comes from the registered material query, never the caller.
 FOR evidence IN SELECT x FROM jsonb_array_elements(COALESCE(m.manifest->'evidence','[]')) x WHERE e.registration->'evidence' ? (x->>'key') LOOP
  material:=evidence_materials->(evidence->>'key');
  IF material IS NULL THEN denied:=true;CONTINUE; END IF;
  FOR row IN SELECT value FROM jsonb_array_elements(material) LOOP
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(p->'materials','[]')) loaded WHERE loaded->>'artifactId'=row->>'artifactId' AND loaded->>'sha256'=row->>'sha256' AND loaded->>'byteLength'=row->>'byteLength' AND jsonb_typeof(loaded->'text')='string' AND sha256(convert_to(loaded->>'text','UTF8'))=decode(row->>'sha256','hex') AND octet_length(convert_to(loaded->>'text','UTF8'))=(row->>'byteLength')::bigint) THEN denied:=true; END IF;
  END LOOP;
 END LOOP;
 IF NOT denied THEN
  FOR evidence IN SELECT x FROM jsonb_array_elements(COALESCE(m.manifest->'evidence','[]')) x WHERE e.registration->'evidence' ? (x->>'key') LOOP
   BEGIN
    SELECT * INTO validator FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=evidence->>'validator' AND module_exports.kind='evidence';
    material:=evidence_materials->(evidence->>'key');
    result:=core.module_invoke_internal(c,validator.export_key,jsonb_build_object('input',p->'input','materials',(SELECT COALESCE(jsonb_agg(expected||jsonb_build_object('text',loaded->'text')),'[]') FROM jsonb_array_elements(material) expected JOIN jsonb_array_elements(COALESCE(p->'materials','[]')) loaded ON expected->>'artifactId'=loaded->>'artifactId')));
    IF result->>'outcome' IS DISTINCT FROM 'allow' THEN denied:=true; END IF;
   EXCEPTION WHEN OTHERS THEN denied:=true; END;
  END LOOP;
 END IF;
 IF e.kind='command' THEN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','Idempotency-Key required'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||principal::text||m.module_key||e.export_key||p_key,172));
  commitment:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object('moduleKey',m.module_key,'exportKey',e.export_key,'input',p->'input')),'UTF8'));
  IF kind='fenced_worker' THEN
   IF p->>'workerRequestId' IS NULL OR length(p->>'workerRequestId') NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','worker request identity'); END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||r.run_id::text||m.module_key||e.export_key||(p->>'workerRequestId'),172));
   SELECT * INTO worker_replay FROM core.module_worker_receipts WHERE tenant_id=tenant AND run_id=r.run_id AND module_key=m.module_key AND export_key=e.export_key AND worker_request_id=p->>'workerRequestId';
   IF worker_replay.worker_request_id IS NOT NULL THEN
    IF worker_replay.request_sha256 IS DISTINCT FROM commitment THEN PERFORM core.fail_closed('idempotency_conflict','worker module invocation'); END IF;
    DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid; RETURN worker_replay.result;
   END IF;
  END IF;
  SELECT * INTO replay FROM core.module_command_invocations WHERE tenant_id=tenant AND principal_id=principal AND module_key=m.module_key AND export_key=e.export_key AND idempotency_key=p_key;
  IF replay.invocation_id IS NOT NULL THEN
   IF replay.request_sha256 IS DISTINCT FROM commitment THEN PERFORM core.fail_closed('idempotency_conflict','module invocation'); END IF;
   DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid; RETURN replay.result;
  END IF;
  IF kind='tenant_client' THEN invocation:=gen_random_uuid(); END IF;
  coverage:=core.module_policy_coverage(c,p->'input',invocation);
  IF denied THEN coverage:=coverage||jsonb_build_array(jsonb_build_object('kind','evidence','outcome','deny','reason','required_evidence_invalid')); END IF;
  denied:=denied OR EXISTS(SELECT 1 FROM jsonb_array_elements(coverage) x WHERE x->>'outcome'='deny');
  IF denied THEN result:=jsonb_build_object('error','policy_denied','coverage',coverage);
  ELSE EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING c,p->'input'; PERFORM core.assert_module_value(e.registration->'outputSchema',result); END IF;
  IF kind='tenant_client' THEN
   INSERT INTO core.module_command_invocations(tenant_id,invocation_id,principal_id,module_key,module_version,artifact_sha256,export_key,export_version,contract_id,idempotency_key,request_sha256,context,outcome,result)
    VALUES(tenant,invocation,principal,m.module_key,m.version,digest,e.export_key,e.export_version,e.contract_id,p_key,commitment,c,CASE WHEN denied THEN 'denied' ELSE 'allowed' END,result);
  ELSE INSERT INTO core.module_worker_receipts VALUES(tenant,r.run_id,m.module_key,e.export_key,p->>'workerRequestId',commitment,(p->>'executionId')::uuid,result);
  END IF;
  PERFORM core.append_event(tenant,gen_random_uuid(),CASE WHEN denied THEN 'module.command.denied' ELSE 'module.command.succeeded' END,jsonb_build_object('moduleKey',m.module_key,'moduleVersion',m.version,'exportKey',e.export_key,'invocationId',invocation,'coverage',coverage),NULL,NULL,core.tenant_audit_stream_id(tenant),p_key,NULL,NULL);
 ELSE IF denied THEN PERFORM core.fail_closed('policy_denied','query evidence denied'); END IF; EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING c,p->'input'; PERFORM core.assert_module_value(e.registration->'outputSchema',result);
 END IF;
 DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid;
 RETURN result;
END $$;


-- Scoped authority in require_action_capability (from 000054__m4_helpers.sql).
CREATE OR REPLACE FUNCTION core.require_action_capability(p_provider text, p_operation text)
RETURNS core.provider_operations
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_op core.provider_operations%ROWTYPE;
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  SELECT * INTO v_op
    FROM core.provider_operations
   WHERE provider = p_provider AND operation = p_operation;
  IF v_op.provider IS NULL THEN
    PERFORM core.fail_closed('capability_not_installed', p_operation);
  END IF;
  IF NOT v_op.idempotent AND NOT v_op.has_status_lookup THEN
    PERFORM core.fail_closed('capability_not_installed', 'status lookup required');
  END IF;
  IF core.current_scope() = 'tenant' AND NOT EXISTS (
    SELECT 1 FROM core.capability_grants g
     WHERE g.tenant_id = v_tenant AND g.principal_id = v_actor
       AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability = 'action.execute'
  ) THEN
    PERFORM core.fail_closed('capability_not_installed', 'action.execute');
  END IF;
  RETURN v_op;
END;
$$;


-- Scoped authority in timeline_classification_ceiling (from 000083__event_timeline_projection.sql).
CREATE OR REPLACE FUNCTION core.timeline_classification_ceiling(
  p_scope_kind text DEFAULT NULL,
  p_scope_id uuid DEFAULT NULL,
  p_purpose text DEFAULT NULL
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE GREATEST(COALESCE(max(clearance.rank), 1), 1)
    WHEN 4 THEN 'restricted'
    WHEN 3 THEN 'confidential'
    WHEN 2 THEN 'internal'
    ELSE 'public'
  END
    FROM (
      SELECT CASE m.role_name
        WHEN 'tenant_admin' THEN 4
        WHEN 'member' THEN 3
        WHEN 'viewer' THEN 2
        ELSE 1
      END AS rank
        FROM core.memberships m
       WHERE m.tenant_id = core.current_tenant_id()
         AND m.principal_id = core.current_principal_id()
         AND m.revoked_at IS NULL
         AND m.valid_from <= core.now()
         AND (m.valid_until IS NULL OR m.valid_until > core.now())
      UNION ALL
      SELECT core.classification_rank(COALESCE(g.scope ->> 'maxClassification', 'restricted'))
        FROM core.capability_grants g
       WHERE p_scope_kind = 'object'
         AND g.tenant_id = core.current_tenant_id()
         AND g.principal_id = core.current_principal_id()
         AND g.revoked_at IS NULL
         AND NOT (g.scope ? 'moduleKey') AND g.capability IN ('object.read', 'object.events.read')
         AND g.scope ->> 'objectId' = p_scope_id::text
         AND (
           NOT (g.scope ? 'purpose')
           OR (p_purpose IS NOT NULL AND g.scope ->> 'purpose' = p_purpose)
         )
         AND (
           NOT (g.scope ? 'validFrom')
           OR CASE WHEN pg_input_is_valid(g.scope ->> 'validFrom', 'timestamptz')
                THEN (g.scope ->> 'validFrom')::timestamptz <= core.now() ELSE false END
         )
         AND (
           NOT (g.scope ? 'validUntil')
           OR CASE WHEN pg_input_is_valid(g.scope ->> 'validUntil', 'timestamptz')
                THEN (g.scope ->> 'validUntil')::timestamptz > core.now() ELSE false END
         )
    ) AS clearance;
$$;


-- Scoped authority in object_event_visible_before_discovery (from 000083__event_timeline_projection.sql).
CREATE OR REPLACE FUNCTION core.object_event_visible_before_discovery(
  p_object_id uuid,
  p_event_classification text,
  p_purpose text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_principal uuid := core.current_principal_id();
  v_type text;
  v_case uuid;
  v_run uuid;
  v_object_purpose text;
  v_object_classification text;
BEGIN
  SELECT type_key INTO v_type
    FROM core.objects
   WHERE tenant_id = v_tenant AND object_id = p_object_id;
  IF v_type IS NULL THEN RETURN false; END IF;

  IF v_type = 'case' THEN
    RETURN EXISTS (
      SELECT 1 FROM core.case_participants p
       WHERE p.tenant_id = v_tenant AND p.case_id = p_object_id
         AND p.principal_id = v_principal AND p.removed_at IS NULL
    );
  ELSIF v_type = 'task' THEN
    SELECT case_id INTO v_case FROM core.tasks
     WHERE tenant_id = v_tenant AND task_id = p_object_id;
    RETURN EXISTS (
      SELECT 1 FROM core.case_participants p
       WHERE p.tenant_id = v_tenant AND p.case_id = v_case
         AND p.principal_id = v_principal AND p.removed_at IS NULL
    );
  ELSIF v_type = 'run' THEN
    RETURN EXISTS (
      SELECT 1 FROM core.run_access_grants g
       WHERE g.tenant_id = v_tenant AND g.run_id = p_object_id
         AND g.principal_id = v_principal AND g.revoked_at IS NULL
         AND 'run.events' = ANY (g.permissions)
    );
  ELSIF v_type = 'execution' THEN
    SELECT run_id INTO v_run FROM core.executions
     WHERE tenant_id = v_tenant AND execution_id = p_object_id;
    RETURN EXISTS (
      SELECT 1 FROM core.run_access_grants g
       WHERE g.tenant_id = v_tenant AND g.run_id = v_run
         AND g.principal_id = v_principal AND g.revoked_at IS NULL
         AND 'run.events' = ANY (g.permissions)
    );
  ELSIF v_type = 'context_manifest' THEN
    SELECT case_id, purpose, max_classification
      INTO v_case, v_object_purpose, v_object_classification
      FROM core.context_manifests
     WHERE tenant_id = v_tenant AND manifest_id = p_object_id;
    IF v_case IS NOT NULL
       AND (v_object_purpose IS NULL OR v_object_purpose = p_purpose)
       AND EXISTS (
         SELECT 1 FROM core.case_participants p
          WHERE p.tenant_id = v_tenant AND p.case_id = v_case
            AND p.principal_id = v_principal AND p.removed_at IS NULL
       )
       AND core.classification_rank(v_object_classification)
             <= core.classification_rank(core.timeline_classification_ceiling()) THEN
      RETURN true;
    END IF;
  ELSIF v_type = 'context_item' THEN
    SELECT purpose, classification INTO v_object_purpose, v_object_classification
      FROM core.context_items
     WHERE tenant_id = v_tenant AND item_id = p_object_id
     ORDER BY item_version DESC LIMIT 1;
  ELSIF v_type = 'artifact' THEN
    SELECT classification INTO v_object_classification
      FROM core.artifacts
     WHERE tenant_id = v_tenant AND artifact_id = p_object_id;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM core.capability_grants g
     WHERE g.tenant_id = v_tenant
       AND g.principal_id = v_principal
       AND g.revoked_at IS NULL
       AND NOT (g.scope ? 'moduleKey') AND g.capability IN ('object.read', 'object.events.read')
       AND g.scope ->> 'objectId' = p_object_id::text
       AND (
         NOT (g.scope ? 'purpose')
         OR (p_purpose IS NOT NULL AND g.scope ->> 'purpose' = p_purpose)
       )
       AND (
         NOT (g.scope ? 'validFrom')
         OR CASE WHEN pg_input_is_valid(g.scope ->> 'validFrom', 'timestamptz')
              THEN (g.scope ->> 'validFrom')::timestamptz <= core.now() ELSE false END
       )
       AND (
         NOT (g.scope ? 'validUntil')
         OR CASE WHEN pg_input_is_valid(g.scope ->> 'validUntil', 'timestamptz')
              THEN (g.scope ->> 'validUntil')::timestamptz > core.now() ELSE false END
       )
       AND core.classification_rank(COALESCE(g.scope ->> 'maxClassification', 'restricted'))
             >= core.classification_rank(p_event_classification)
       AND (
         v_object_classification IS NULL
         OR core.classification_rank(COALESCE(g.scope ->> 'maxClassification', 'restricted'))
              >= core.classification_rank(v_object_classification)
       )
       AND (v_object_purpose IS NULL OR v_object_purpose = p_purpose)
  );
END;
$$;


-- Scoped authority in cmd_prepare_action (from 000114__provider_dispatch_authority.sql).
CREATE OR REPLACE FUNCTION core.cmd_prepare_action(
  p_action_id uuid,p_provider text,p_credential_account text,p_operation text,p_action_key text,
  p_input_sha256 text,p_case_id uuid,p_execution_id uuid,p_compensates_action_id uuid,p_generation integer,
  p_idempotency_key text,p_request_hash bytea,p_input_artifact_id uuid DEFAULT NULL,p_input_attachments jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_scope text:=core.current_scope(); v_exec core.executions%ROWTYPE;
  v_art core.artifacts%ROWTYPE; v_refs jsonb; v_ref jsonb; v_result jsonb; v_action core.actions%ROWTYPE;
BEGIN
  IF v_scope='worker' THEN
    SELECT * INTO v_exec FROM core.executions WHERE execution_id=p_execution_id;
    IF v_exec.execution_id IS NULL OR NOT EXISTS (SELECT 1 FROM core.request_contexts
      WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND attempt_id=v_exec.attempt_id)
      THEN PERFORM core.fail_closed('stale_attempt','action execution'); END IF;
    PERFORM core.require_current_attempt(v_exec.attempt_id,p_generation);
    IF v_exec.lifecycle<>'running' THEN PERFORM core.fail_closed('stale_attempt','action execution'); END IF;
    v_tenant:=v_exec.tenant_id;
    IF NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_tenant AND principal_id=core.current_principal_id() AND NOT (scope ? 'moduleKey') AND capability='action.execute' AND revoked_at IS NULL) THEN PERFORM core.fail_closed('capability_not_installed','action.execute'); END IF;
  ELSIF v_scope<>'tenant' THEN PERFORM core.fail_closed('permission_denied','scope'); END IF;
  IF p_input_artifact_id IS NULL AND p_input_attachments<>'[]'::jsonb THEN
    PERFORM core.fail_closed('validation_failed','action manifest required'); END IF;
  IF p_input_artifact_id IS NOT NULL THEN
    UPDATE core.request_contexts SET scope='tenant',tenant_id=v_tenant
      WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
    v_refs:=core.validate_input_attachments(p_input_attachments);
    PERFORM core.lock_finalized_artifact(v_tenant,p_input_artifact_id);
    SELECT * INTO v_art FROM core.artifacts WHERE tenant_id=v_tenant AND artifact_id=p_input_artifact_id;
    IF v_art.sha256 IS DISTINCT FROM core.require_sha256(p_input_sha256)
      OR v_art.media_type<>'application/json' OR v_art.byte_length>1000000 THEN
      PERFORM core.fail_closed('validation_failed','action manifest commitment'); END IF;
    UPDATE core.request_contexts SET scope=v_scope,tenant_id=CASE WHEN v_scope='worker' THEN NULL ELSE v_tenant END
      WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
    IF v_scope='worker' THEN
      FOR v_ref IN SELECT value FROM jsonb_array_elements(v_refs || jsonb_build_array(jsonb_build_object('artifactId',p_input_artifact_id))) LOOP
        IF NOT EXISTS (SELECT 1 FROM core.artifact_links l WHERE l.tenant_id=v_tenant
          AND l.object_id=v_exec.run_id AND l.artifact_id=(v_ref->>'artifactId')::uuid
          AND l.rel IN ('input','input_attachment','evidence')) THEN
          PERFORM core.fail_closed('not_found','action artifact authority'); END IF;
      END LOOP;
    END IF;
  ELSE v_refs:='[]'::jsonb; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text||p_provider||p_credential_account||p_operation||p_action_key,1));
  v_result:=core.prepare_action_without_artifacts(p_action_id,p_provider,p_credential_account,p_operation,p_action_key,
    p_input_sha256,p_case_id,p_execution_id,p_compensates_action_id,p_generation,p_idempotency_key,p_request_hash);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_tenant AND action_id=(v_result->>'actionId')::uuid FOR UPDATE;
  IF v_action.input_artifact_id IS NOT NULL AND (v_action.input_artifact_id IS DISTINCT FROM p_input_artifact_id
    OR v_action.input_attachments IS DISTINCT FROM v_refs) THEN PERFORM core.fail_closed('idempotency_conflict','action artifacts'); END IF;
  IF v_action.input_artifact_id IS NULL AND p_input_artifact_id IS NOT NULL THEN
    IF v_action.action_id<>p_action_id THEN PERFORM core.fail_closed('idempotency_conflict','action manifest binding'); END IF;
    UPDATE core.actions SET input_artifact_id=p_input_artifact_id,input_attachments=v_refs
      WHERE tenant_id=v_tenant AND action_id=v_action.action_id RETURNING * INTO v_action;
  END IF;
  IF p_input_artifact_id IS NOT NULL THEN
    INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) SELECT v_tenant,gen_random_uuid(),(j->>'artifactId')::uuid,v_action.action_id,'input' FROM jsonb_array_elements(v_refs || jsonb_build_array(jsonb_build_object('artifactId',p_input_artifact_id))) j ON CONFLICT DO NOTHING;
  END IF;
  IF v_scope='worker' THEN INSERT INTO core.action_work_bindings VALUES(v_tenant,v_action.action_id,v_exec.work_item_id) ON CONFLICT DO NOTHING; END IF;
  RETURN core.action_json(v_action);
END; $$;




-- Scoped authority in require_provider_authority (from 000127__provider_queue_guard.sql).
CREATE OR REPLACE FUNCTION core.require_provider_authority(p_attempt uuid,p_token text)
RETURNS core.action_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_auth core.provider_dispatch_authorities%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id
    AND action_id=v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt FOR UPDATE;
  IF v_auth.attempt_id IS NULL
    OR v_auth.token_hash<>sha256(convert_to(p_token,'UTF8')) THEN
    PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  IF v_attempt.lifecycle<>'active' OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
    OR v_auth.expires_at<=clock_timestamp()
    OR v_action.lifecycle NOT IN ('dispatching','reconciliation_required') THEN
    PERFORM core.fail_closed('stale_attempt','provider authority'); END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS(SELECT 1 FROM core.principals WHERE principal_id=v_action.principal_id
    AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','provider principal'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.capability_grants
    WHERE tenant_id=v_action.tenant_id AND principal_id=v_action.principal_id
      AND NOT (scope ? 'moduleKey') AND capability='action.execute' AND revoked_at IS NULL) THEN
    PERFORM core.fail_closed('permission_denied','provider capability'); END IF;
  PERFORM core.queue_action_delivery_target(p_attempt);
  RETURN v_attempt;
END; $$;


-- Scoped authority in cmd_transition_action_before_recovery_fence (from 000130__action_review_resolution.sql).
CREATE OR REPLACE FUNCTION core.cmd_transition_action_before_recovery_fence(
  p_action uuid,p_version bigint,p_lifecycle text,p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_action core.actions%ROWTYPE; v_replay jsonb; v_result jsonb;
BEGIN
  IF p_lifecycle IN ('approved','rejected') THEN
    PERFORM core.require_scope('tenant');
    IF NOT EXISTS(SELECT 1 FROM core.principals p
      JOIN core.memberships m ON m.principal_id=p.principal_id
        AND m.tenant_id=v_tenant
      JOIN core.capability_grants g ON g.principal_id=p.principal_id
        AND g.tenant_id=v_tenant
      WHERE p.principal_id=v_actor AND p.status='active'
        AND m.revoked_at IS NULL AND m.valid_from<=core.now()
        AND (m.valid_until IS NULL OR m.valid_until>core.now())
        AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability='action.approve') THEN
      PERFORM core.fail_closed('permission_denied','action approver');
    END IF;
  END IF;
  IF p_lifecycle='reconciliation_required' THEN
    PERFORM core.require_scope('tenant');
    SELECT * INTO v_action FROM core.actions
      WHERE tenant_id=v_tenant AND action_id=p_action;
    IF v_action.lifecycle='review_required' THEN
      IF NOT EXISTS(SELECT 1 FROM core.memberships m
        WHERE m.tenant_id=v_tenant AND m.principal_id=v_actor
          AND m.role_name='tenant_admin' AND m.revoked_at IS NULL
          AND m.valid_from<=core.now()
          AND (m.valid_until IS NULL OR m.valid_until>core.now())) THEN
        PERFORM core.fail_closed('permission_denied','tenant administrator required');
      END IF;
      v_replay:=core.claim_idempotency(v_tenant,v_actor,'actions.transition',p_key,p_hash);
      IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
      SELECT * INTO v_action FROM core.actions
        WHERE tenant_id=v_tenant AND action_id=p_action FOR UPDATE;
      IF v_action.lifecycle<>'review_required'
        OR v_action.version IS DISTINCT FROM p_version THEN
        PERFORM core.fail_closed('version_conflict','review resolution'); END IF;
      UPDATE core.actions SET lifecycle='reconciliation_required',
        version=version+1,updated_at=core.now()
        WHERE tenant_id=v_tenant AND action_id=p_action RETURNING * INTO v_action;
      PERFORM core.append_event(v_tenant,gen_random_uuid(),
        'action.reconciliation_required',
        jsonb_build_object('actionId',p_action,'lifecycle','reconciliation_required',
          'reason','authorized_review_resolution'),
        p_action,'subject',NULL,p_key,NULL,NULL);
      PERFORM core.write_outbox_dest(v_tenant,'action.reconcile',
        jsonb_build_object('kind','action.reconcile','actionId',p_action));
      v_result:=core.action_json(v_action);
      PERFORM core.finish_idempotency(v_tenant,v_actor,'actions.transition',
        p_key,200,v_result,'action',p_action);
      RETURN v_result;
    END IF;
  END IF;
  v_result:=core.transition_action_without_processing_wake(
    p_action,p_version,p_lifecycle,p_key,p_hash);
  PERFORM core.wake_processing_for_action(v_tenant,p_action);
  RETURN v_result;
END; $$;


-- Scoped authority in require_action_approver (from 000132__action_review_delivery.sql).
CREATE OR REPLACE FUNCTION core.require_action_approver() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id();
  v_actor uuid:=core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  IF NOT EXISTS(SELECT 1 FROM core.principals p
      JOIN core.memberships m ON m.principal_id=p.principal_id
        AND m.tenant_id=v_tenant
      JOIN core.capability_grants g ON g.principal_id=p.principal_id
        AND g.tenant_id=v_tenant
      WHERE p.principal_id=v_actor AND p.status='active'
        AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
        AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability='action.approve') THEN
    PERFORM core.fail_closed('permission_denied','action approver');
  END IF;
  RETURN v_tenant;
END; $$;


-- Scoped authority in require_mailbox_scanner (from 000135__mailbox_queue_sources.sql).
CREATE OR REPLACE FUNCTION core.require_mailbox_scanner(p_source uuid)
RETURNS core.mailbox_queue_sources LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_source core.mailbox_queue_sources%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  SELECT * INTO v_source FROM core.mailbox_queue_sources
    WHERE tenant_id=v_tenant AND source_id=p_source AND active FOR UPDATE;
  IF v_source.source_id IS NULL OR v_source.scanner_principal_id<>v_actor THEN
    PERFORM core.fail_closed('permission_denied','mailbox scanner'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.principals p
    JOIN core.memberships m ON m.principal_id=p.principal_id AND m.tenant_id=v_tenant
    JOIN core.capability_grants g ON g.principal_id=p.principal_id AND g.tenant_id=v_tenant
    WHERE p.principal_id=v_actor AND p.status='active'
      AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
      AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability='discovery.scan') THEN
    PERFORM core.fail_closed('permission_denied','mailbox scanner'); END IF;
  RETURN v_source;
END; $$;


-- Scoped authority in register_mailbox_queue_source_before_recovery_fence (from 000135__mailbox_queue_sources.sql).
CREATE OR REPLACE FUNCTION core.register_mailbox_queue_source_before_recovery_fence(
  p_source_id uuid,p_source text,p_namespace text,p_checkpoint_key text,
  p_scanner uuid,p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_source core.mailbox_queue_sources%ROWTYPE; v_created boolean;
  v_replay jsonb; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
  IF NOT EXISTS(SELECT 1 FROM core.memberships m WHERE m.tenant_id=v_tenant
    AND m.principal_id=v_actor AND m.role_name='tenant_admin'
    AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
    AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied','tenant administrator'); END IF;
  v_replay:=core.claim_idempotency(v_tenant,v_actor,'mailbox.register',p_key,p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay||jsonb_build_object('created',false); END IF;
  IF p_source !~ '^gmail:[0-9a-f]{64}$' OR length(p_namespace) NOT BETWEEN 1 AND 128
    OR length(p_checkpoint_key) NOT BETWEEN 1 AND 256 THEN
    PERFORM core.fail_closed('validation_failed','mailbox source identity'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.principals p
    JOIN core.memberships m ON m.principal_id=p.principal_id AND m.tenant_id=v_tenant
    JOIN core.capability_grants g ON g.principal_id=p.principal_id AND g.tenant_id=v_tenant
    WHERE p.principal_id=p_scanner AND p.status='active'
      AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
      AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
      AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability='discovery.scan') THEN
    PERFORM core.fail_closed('permission_denied','scanner registration'); END IF;
  INSERT INTO core.mailbox_queue_sources(tenant_id,source_id,source,namespace,
    checkpoint_key,scanner_principal_id)
    VALUES(v_tenant,p_source_id,p_source,p_namespace,p_checkpoint_key,p_scanner)
    ON CONFLICT (tenant_id,source) DO NOTHING;
  v_created:=FOUND;
  SELECT * INTO v_source FROM core.mailbox_queue_sources
    WHERE tenant_id=v_tenant AND source=p_source FOR UPDATE;
  IF v_source.source_id IS DISTINCT FROM p_source_id
    OR v_source.namespace IS DISTINCT FROM p_namespace
    OR v_source.checkpoint_key IS DISTINCT FROM p_checkpoint_key
    OR v_source.scanner_principal_id IS DISTINCT FROM p_scanner
    OR NOT v_source.active THEN
    PERFORM core.fail_closed('idempotency_conflict','mailbox source immutable'); END IF;
  v_result:=jsonb_build_object('sourceId',v_source.source_id,'source',v_source.source,
    'namespace',v_source.namespace,'checkpointKey',v_source.checkpoint_key,
    'scanQueue','agentdb.discovery.scan.'||v_tenant::text||'.'||p_source_id::text,
    'attachmentQueue','agentdb.discovery.attachment.'||v_tenant::text||'.'||p_source_id::text,
    'created',v_created);
  PERFORM core.finish_idempotency(v_tenant,v_actor,'mailbox.register',p_key,
    201,v_result,'mailbox_source',p_source_id);
  RETURN v_result;
END; $$;


-- Scoped authority in require_settings_authority (from 000148__agent_settings_commands.sql).
CREATE OR REPLACE FUNCTION core.require_settings_authority(p_installation uuid,p_write boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id(); v_agent uuid;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 SELECT agent_principal_id INTO v_agent FROM core.agent_installations WHERE tenant_id=v_tenant AND installation_id=p_installation AND status='active';
 IF v_agent IS NULL THEN PERFORM core.fail_closed('not_found','agent installation'); END IF;
 IF EXISTS(SELECT 1 FROM core.memberships WHERE tenant_id=v_tenant AND principal_id=v_actor AND role_name='tenant_admin' AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp())) THEN RETURN v_tenant; END IF;
 IF (NOT p_write AND v_agent=v_actor) OR EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_tenant AND principal_id=v_actor AND revoked_at IS NULL
   AND NOT (scope ? 'moduleKey') AND capability=CASE WHEN p_write THEN 'agent.settings.write' ELSE 'agent.settings.read' END AND scope->>'installationId'=p_installation::text) THEN RETURN v_tenant; END IF;
 PERFORM core.fail_closed('permission_denied','agent settings authority'); RETURN NULL;
END; $$;


-- Scoped authority in object_event_visible (from 000166__discovery_event_visibility.sql).
CREATE OR REPLACE FUNCTION core.object_event_visible(p_object_id uuid,p_event_classification text,
  p_purpose text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id(); v_type text;
BEGIN
  SELECT type_key INTO v_type FROM core.objects WHERE tenant_id=v_tenant AND object_id=p_object_id;
  IF v_type IN ('discovery_checkpoint','mailbox_source') AND EXISTS(
    SELECT 1 FROM core.memberships m JOIN core.principals p ON p.principal_id=m.principal_id
    JOIN core.tenants t ON t.tenant_id=m.tenant_id
    WHERE m.tenant_id=v_tenant AND m.principal_id=v_actor AND m.revoked_at IS NULL
      AND m.valid_from<=core.now() AND (m.valid_until IS NULL OR m.valid_until>core.now())
      AND p.status='active' AND t.lifecycle='active'
      AND (m.role_name='tenant_admin' OR (
        EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=v_tenant
          AND g.principal_id=v_actor AND NOT (g.scope ? 'moduleKey') AND g.capability='discovery.scan' AND g.revoked_at IS NULL)
        AND (v_type='discovery_checkpoint' OR EXISTS(SELECT 1 FROM core.mailbox_queue_sources s
          WHERE s.tenant_id=v_tenant AND s.source_id=p_object_id AND s.scanner_principal_id=v_actor AND s.active)))))
    AND core.classification_rank(p_event_classification)<=core.classification_rank(core.timeline_classification_ceiling()) THEN
    RETURN true;
  END IF;
  RETURN core.object_event_visible_before_discovery(p_object_id,p_event_classification,p_purpose);
END; $$;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.2',
  'claimPayloadVersion',1);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
UPDATE core.component_versions SET version='000182__module_capability_scope',recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.2',recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions SET version='1ffe903511c662baa2aa3ea6b4ca14edda295e6191820d4243c0088e6d030b72',recorded_at=clock_timestamp() WHERE component='openapi';
