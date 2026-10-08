-- D14: expose opted-in package semantics beside structural resource shapes.
-- Visibility follows the existing scoped tenant-client capability predicate.
-- The private executor uses a subtransaction to restore transaction_read_only
-- and discard any package-local effects before normal dispatcher cleanup.
CREATE FUNCTION core.module_execute_read_only(
 p_schema name,p_function name,p_context jsonb,p_input jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; completed boolean:=false;
BEGIN
 BEGIN
  PERFORM set_config('transaction_read_only','on',true);
  EXECUTE format('SELECT %I.%I($1,$2)',p_schema,p_function)
   INTO result USING p_context,p_input;
  completed:=true;
  RAISE EXCEPTION USING ERRCODE='PZ184', MESSAGE='internal validation rollback';
 EXCEPTION WHEN SQLSTATE 'PZ184' THEN
  IF NOT completed THEN RAISE; END IF;
 END;
 RETURN result;
END $$;

ALTER FUNCTION core.module_execute_read_only(name,name,jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_execute_read_only(name,name,jsonb,jsonb) FROM PUBLIC,agentdb_api;

CREATE OR REPLACE FUNCTION core.module_catalog() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');
 PERFORM core.require_active_tenant(core.current_tenant_id());
 RETURN jsonb_build_object(
  'formatVersion',1,
  'resources',COALESCE((
   SELECT jsonb_agg(r.registration||jsonb_build_object(
    'moduleKey',r.module_key,'moduleVersion',r.version,
    'artifactSha256',t.artifact_sha256,
    'exports',(
     SELECT jsonb_agg(x.registration-'functionName')
     FROM core.module_exports x
     WHERE x.module_key=r.module_key AND x.version=r.version
      AND x.registration->'callerKinds' ? 'tenant_client'
      AND core.module_has_capability(t.tenant_id,core.current_principal_id(),r.module_key,x.registration->>'capability')
    )
   ))
   FROM core.tenant_modules t
   JOIN core.module_resources r ON r.module_key=t.module_key AND r.version=t.version
   WHERE t.tenant_id=core.current_tenant_id() AND t.status='installed'
    AND EXISTS(
     SELECT 1 FROM core.module_exports e
     WHERE e.module_key=r.module_key AND e.version=r.version
      AND e.export_key=r.registration->>'get'
      AND core.module_has_capability(t.tenant_id,core.current_principal_id(),r.module_key,e.registration->>'capability')
    )
  ),'[]'::jsonb),
  'packageContracts',COALESCE((
   SELECT jsonb_agg(jsonb_build_object(
    'moduleKey',t.module_key,'moduleVersion',t.version,
    'artifactSha256',t.artifact_sha256,
    'contractKind','package_semantic_v1',
    'structuralDialect','agentdb-assertion-v1',
    'semanticContract',v.contract_bundle#>'{catalog,semanticContract}'
   ) ORDER BY t.module_key)
   FROM core.tenant_modules t
   JOIN core.module_versions v ON v.module_key=t.module_key AND v.version=t.version
    AND v.artifact_sha256=t.artifact_sha256
   WHERE t.tenant_id=core.current_tenant_id() AND t.status='installed'
    AND v.contract_bundle#>'{catalog,semanticContract}' IS NOT NULL
    AND EXISTS(
     SELECT 1 FROM core.module_exports e
     WHERE e.module_key=t.module_key AND e.version=t.version
      AND e.registration->'callerKinds' ? 'tenant_client'
      AND e.registration->>'internal' IS DISTINCT FROM 'true'
      AND core.module_has_capability(t.tenant_id,core.current_principal_id(),t.module_key,e.registration->>'capability')
    )
  ),'[]'::jsonb)
 );
END $$;
ALTER FUNCTION core.module_catalog() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.module_catalog() TO agentdb_api;

-- Preserve the latest scoped dispatcher, adding only the registered validation path.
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
 ELSE
  IF denied THEN PERFORM core.fail_closed('policy_denied','query evidence denied'); END IF;
  IF m.contract_bundle#>>'{catalog,semanticContract,validationQuery,exportKey}'=e.export_key THEN
   result:=core.module_execute_read_only(schema_name,e.registration->>'functionName',c,p->'input');
  ELSE
   EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING c,p->'input';
  END IF;
  PERFORM core.assert_module_value(e.registration->'outputSchema',result);
 END IF;
 DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid;
 RETURN result;
END $$;

-- Keep live claim compatibility and the installed component ledger aligned with
-- the schema and generated contract surfaces introduced by this migration.
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.4',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
UPDATE core.component_versions SET version='000184__module_semantic_catalog',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.4',
  recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
  SET version='005dbf2b0235ec88aa35f58bcab4725a38440a90c747dd22e3ee63a4e4190b2d',
      recorded_at=clock_timestamp() WHERE component='openapi';
