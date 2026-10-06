-- Registered compatibility hooks preserve legacy APIs without selecting business SQL in Core.
-- Every target comes from an immutable, operator-approved manifest and protected schema mapping.
CREATE OR REPLACE FUNCTION core.module_legacy_registration(p_tenant uuid,p_installation uuid,p_hook text,p_selector jsonb,p_run uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; h jsonb; selected jsonb; result jsonb; matches integer:=0; target_key text; target_kind text; e core.module_exports;
BEGIN
 IF p_hook NOT IN('settings.validate','mailbox.map','policy.evaluate','governance.validate','action.prepare','specialization') OR p_selector IS NULL THEN PERFORM core.fail_closed('validation_failed','module hook identity'); END IF;
 FOR m IN SELECT DISTINCT v.* FROM core.module_versions v JOIN (
  SELECT d.module_key,d.version,d.artifact_sha256 FROM core.agent_installation_modules d JOIN core.tenant_modules t USING(tenant_id,module_key)
   WHERE p_run IS NULL AND d.tenant_id=p_tenant AND (d.installation_id=p_installation OR p_installation IS NULL AND p_hook='action.prepare') AND t.status='installed' AND t.admission_hold IS NULL AND t.version=d.version AND t.artifact_sha256=d.artifact_sha256
  UNION ALL
  SELECT d.module_key,d.version,d.artifact_sha256 FROM core.run_module_dependencies d JOIN core.runs r USING(tenant_id,run_id)
   JOIN core.tenant_modules t USING(tenant_id,module_key)
   WHERE p_run IS NOT NULL AND d.tenant_id=p_tenant AND d.run_id=p_run AND r.installation_id=p_installation AND t.status='installed'
 ) d USING(module_key,version,artifact_sha256) LOOP
  h:=m.manifest->'hooks'; selected:=NULL; target_key:=NULL;target_kind:=NULL;
  IF p_hook IN('settings.validate','mailbox.map','governance.validate') AND h#>>'{settings,schemaKey}'=p_selector->>'schemaKey' AND (NOT p_selector ? 'settingsKey' OR h#>>'{settings,key}'=p_selector->>'settingsKey') THEN
   IF p_hook='settings.validate' THEN selected:=h->'settings';target_key:=selected->>'validate';target_kind:='validator';
   ELSIF p_hook='mailbox.map' THEN selected:=h->'settings';target_key:=selected->>'mailbox';target_kind:='query';
   ELSE selected:=h->'governance';target_key:=selected->>'validate';target_kind:='evidence'; END IF;
  ELSIF p_hook='action.prepare' AND h#>>'{governance,action,provider}'=p_selector->>'provider' AND h#>'{governance,action,operations}' ? (p_selector->>'operation') THEN
   selected:=h->'governance';target_key:=selected->>'validate';target_kind:='evidence';
  ELSIF p_hook='policy.evaluate' THEN
   SELECT x INTO selected FROM jsonb_array_elements(COALESCE(h->'legacyPolicies','[]')) x WHERE x->>'evaluatorKey'=p_selector->>'evaluatorKey' AND x->>'evaluatorVersion'=p_selector->>'evaluatorVersion' AND x->>'enforcementPoint'=p_selector->>'enforcementPoint';
   target_key:=selected->>'evaluate';target_kind:='evaluator';
  ELSIF p_hook='specialization' AND h#>>'{specialization,legacyKey}'=p_selector->>'legacyKey' THEN selected:=h->'specialization'; END IF;
  IF selected IS NULL OR (p_hook<>'specialization' AND target_key IS NULL) THEN CONTINUE; END IF;
  IF p_hook<>'specialization' THEN
   SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND version=m.version AND export_key=target_key AND kind=target_kind;
   IF e.export_key IS NULL OR e.registration->>'functionName' !~ '^[a-z][a-z0-9_]{1,62}$' THEN PERFORM core.fail_closed('capability_not_installed','module hook export'); END IF;
  END IF;
  matches:=matches+1;
  result:=jsonb_build_object('moduleKey',m.module_key,'moduleVersion',m.version,'artifactSha256',m.artifact_sha256,'hook',selected,'exportKey',target_key,'exportKind',target_kind,'factsSchemaKey',h#>>'{governance,factsSchemaKey}');
 END LOOP;
 IF matches>1 THEN PERFORM core.fail_closed('validation_failed','ambiguous module hook'); END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.module_hook_call(p_tenant uuid,p_installation uuid,p_hook text,p_selector jsonb,p_input jsonb,p_execution uuid DEFAULT NULL,p_generation integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hook_registration jsonb; c jsonb; e core.module_exports; schema_name name; execution core.executions; run uuid; a core.work_attempts; token text; caller text; result jsonb; pinned_settings jsonb;
BEGIN
 PERFORM core.require_active_tenant(p_tenant);
 IF p_execution IS NOT NULL THEN
  execution:=core.governance_active_execution(p_execution,p_generation);
  IF execution.tenant_id IS DISTINCT FROM p_tenant OR NOT EXISTS(SELECT 1 FROM core.runs WHERE tenant_id=p_tenant AND run_id=execution.run_id AND installation_id=p_installation) THEN PERFORM core.fail_closed('stale_attempt','module hook execution'); END IF;
  run:=execution.run_id;a:=core.require_current_attempt(execution.attempt_id,p_generation);
  SELECT attempt_token INTO token FROM core.request_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND scope='worker' AND principal_id=core.current_principal_id() AND attempt_id=a.attempt_id;
  IF token IS NULL THEN PERFORM core.fail_closed('authentication_required','module hook attempt token'); END IF;
  PERFORM core.queue_delivery_target(a.attempt_id,core.current_principal_id(),token);caller:='fenced_worker';
 ELSE
  PERFORM core.require_scope('tenant');
  IF p_tenant IS DISTINCT FROM core.current_tenant_id() OR NOT EXISTS(SELECT 1 FROM core.agent_installations WHERE tenant_id=p_tenant AND installation_id=p_installation AND status='active') OR p_hook NOT IN('settings.validate','mailbox.map') THEN PERFORM core.fail_closed('permission_denied','module hook tenant'); END IF;
  caller:='tenant_client';
 END IF;
 hook_registration:=core.module_legacy_registration(p_tenant,p_installation,p_hook,p_selector,run);
 IF hook_registration IS NULL THEN PERFORM core.fail_closed('capability_not_installed','module hook hook_registration'); END IF;
 SELECT * INTO e FROM core.module_exports WHERE module_key=hook_registration->>'moduleKey' AND version=hook_registration->>'moduleVersion' AND export_key=hook_registration->>'exportKey' AND kind=hook_registration->>'exportKind';
 IF NOT e.registration->'callerKinds' ? caller THEN PERFORM core.fail_closed('permission_denied','module hook caller'); END IF;
 SELECT s.schema_name INTO schema_name FROM core.tenant_domain_schemas s WHERE tenant_id=p_tenant;
 IF schema_name IS NULL THEN PERFORM core.fail_closed('capability_not_installed','module hook schema'); END IF;
 c:=jsonb_build_object('contextId',gen_random_uuid(),'tenantId',p_tenant,'principalId',core.current_principal_id(),'callerKind',caller,'moduleKey',e.module_key,'moduleVersion',e.version,'artifactSha256',hook_registration->>'artifactSha256','exportKey',e.export_key,'exportVersion',e.export_version,'contractId',e.contract_id,'installationId',p_installation,'settings',COALESCE(p_input->'settings',p_input->'values','{}'));
 IF caller='fenced_worker' THEN
  SELECT settings INTO pinned_settings FROM core.run_module_dependencies WHERE tenant_id=p_tenant AND run_id=run AND module_key=e.module_key AND version=e.version AND artifact_sha256=hook_registration->>'artifactSha256';
  IF pinned_settings IS NULL OR p_input ? 'settings' AND p_input->'settings' IS DISTINCT FROM pinned_settings->'values' THEN PERFORM core.fail_closed('version_conflict','module hook settings snapshot'); END IF;
  c:=c||jsonb_build_object('runId',run,'executionId',p_execution,'attemptId',a.attempt_id,'generation',a.generation,'settings',pinned_settings->'values','settingsSourceRevisions',pinned_settings-'values');
 ELSE c:=c||jsonb_build_object('hookAuthority',true); END IF;
 INSERT INTO core.module_dispatch_contexts VALUES(pg_backend_pid(),pg_current_xact_id(),(c->>'contextId')::uuid,c,token,true);
 PERFORM core.assert_module_value(e.registration->'inputSchema',p_input);
 EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING c,p_input;
 PERFORM core.assert_module_value(e.registration->'outputSchema',result);
 DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.module_mailbox_mapping(v core.agent_settings_versions) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE selector jsonb:=jsonb_build_object('schemaKey',v.schema_key,'settingsKey',v.settings_key); result jsonb;
BEGIN
 IF core.module_legacy_registration(v.tenant_id,v.installation_id,'mailbox.map',selector) IS NULL THEN RETURN NULL; END IF;
 result:=core.module_hook_call(v.tenant_id,v.installation_id,'mailbox.map',selector,jsonb_build_object('values',v.values));
 IF jsonb_typeof(result->'source') IS DISTINCT FROM 'string' OR length(result->>'source') NOT BETWEEN 1 AND 512 OR jsonb_typeof(result->'namespace') IS DISTINCT FROM 'string' OR length(result->>'namespace') NOT BETWEEN 1 AND 128 OR jsonb_typeof(result->'checkpointKey') IS DISTINCT FROM 'string' OR length(result->>'checkpointKey') NOT BETWEEN 1 AND 256 OR jsonb_typeof(result->'boundaryRequired') IS DISTINCT FROM 'boolean' THEN PERFORM core.fail_closed('validation_failed','mailbox hook identity'); END IF;
 PERFORM core.assert_jsonb_int_range(result->'pollIntervalSeconds',60,86400,'pollIntervalSeconds');
 PERFORM core.assert_jsonb_int_range(result->'scanGeneration',1,2147483647,'scanGeneration');
 IF result->'pollIntervalSeconds' IS NULL OR result->'scanGeneration' IS NULL OR NOT result ? 'startAfterEpochSeconds' THEN PERFORM core.fail_closed('validation_failed','mailbox hook cadence'); END IF;
 IF result->'startAfterEpochSeconds'<>'null'::jsonb THEN PERFORM core.assert_jsonb_int_range(result->'startAfterEpochSeconds',0,4102444800,'startAfterEpochSeconds'); END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.module_mailbox_settings(p_tenant uuid,p_source text,p_namespace text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions; mapping jsonb; result jsonb;
BEGIN
 FOR v IN SELECT sv.* FROM core.agent_settings st JOIN core.agent_settings_versions sv USING(tenant_id,settings_version_id) WHERE st.tenant_id=p_tenant LOOP
  mapping:=core.module_mailbox_mapping(v);
  IF mapping->>'source'=p_source AND mapping->>'namespace'=p_namespace THEN
   IF result IS NOT NULL THEN PERFORM core.fail_closed('validation_failed','ambiguous mailbox settings'); END IF;
   result:=mapping||jsonb_build_object('installationId',v.installation_id,'settingsVersionId',v.settings_version_id);
  END IF;
 END LOOP;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.activate_mailbox_settings() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions; prev core.agent_settings_versions; mailbox core.mailbox_queue_sources; mapping jsonb; previous_mapping jsonb; boundary_changed boolean; old_state jsonb;
BEGIN
 SELECT * INTO v FROM core.agent_settings_versions WHERE tenant_id=NEW.tenant_id AND settings_version_id=NEW.settings_version_id;
 mapping:=core.module_mailbox_mapping(v); IF mapping IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO mailbox FROM core.mailbox_queue_sources WHERE tenant_id=NEW.tenant_id AND source=mapping->>'source' AND namespace=mapping->>'namespace' FOR UPDATE;
 IF mailbox.source_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN SELECT * INTO prev FROM core.agent_settings_versions WHERE tenant_id=OLD.tenant_id AND settings_version_id=OLD.settings_version_id; previous_mapping:=core.module_mailbox_mapping(prev); END IF;
 SELECT state INTO old_state FROM core.discovery_checkpoints WHERE tenant_id=NEW.tenant_id AND namespace=mailbox.namespace AND checkpoint_key='mailbox-start:'||mailbox.checkpoint_key;
 boundary_changed:=COALESCE(previous_mapping->'startAfterEpochSeconds',old_state->'start_after_epoch_seconds') IS DISTINCT FROM mapping->'startAfterEpochSeconds';
 IF boundary_changed AND (EXISTS(SELECT 1 FROM core.mailbox_delivery_claims c JOIN pgboss.job j ON j.id=c.job_id WHERE c.tenant_id=NEW.tenant_id AND c.source_id=mailbox.source_id AND c.kind='scan' AND j.state='active') OR EXISTS(SELECT 1 FROM core.discovery_checkpoints c WHERE c.tenant_id=NEW.tenant_id AND c.namespace=mailbox.namespace AND c.checkpoint_key=mailbox.checkpoint_key AND c.state->'source_artifact' IS NOT NULL AND c.state->'source_artifact'<>'null'::jsonb)) THEN PERFORM core.fail_closed('invalid_transition','mailbox boundary scan must drain'); END IF;
 UPDATE core.mailbox_queue_sources SET poll_interval_seconds=(mapping->>'pollIntervalSeconds')::integer,scan_generation=(mapping->>'scanGeneration')::bigint WHERE tenant_id=mailbox.tenant_id AND source_id=mailbox.source_id;
 IF boundary_changed THEN
  UPDATE core.discovery_checkpoints SET version=version+1,state=jsonb_build_object('pending_messages','[]'::jsonb,'next_page_token',NULL,'message_metadata',NULL,'pending_attachments','[]'::jsonb,'source_artifact',NULL,'last_error',NULL,'failure_count',0) WHERE tenant_id=mailbox.tenant_id AND namespace=mailbox.namespace AND checkpoint_key=mailbox.checkpoint_key;
 END IF;
 IF (mapping->>'boundaryRequired')::boolean THEN
  INSERT INTO core.discovery_checkpoints(tenant_id,namespace,checkpoint_key,version,state) VALUES(mailbox.tenant_id,mailbox.namespace,'mailbox-start:'||mailbox.checkpoint_key,1,jsonb_build_object('source',mapping->>'source','checkpoint_key',mailbox.checkpoint_key,'start_after_epoch_seconds',mapping->'startAfterEpochSeconds'))
  ON CONFLICT(tenant_id,namespace,checkpoint_key) DO UPDATE SET version=core.discovery_checkpoints.version+1,state=EXCLUDED.state WHERE core.discovery_checkpoints.state IS DISTINCT FROM EXCLUDED.state;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION core.registered_mailbox_settings() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE mapping jsonb;
BEGIN
 mapping:=core.module_mailbox_settings(NEW.tenant_id,NEW.source,NEW.namespace);
 IF mapping IS NOT NULL THEN NEW.poll_interval_seconds:=(mapping->>'pollIntervalSeconds')::integer;NEW.scan_generation:=(mapping->>'scanGeneration')::bigint; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION core.mailbox_scan_cadence(p_source uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; mapping jsonb;
BEGIN
 s:=core.require_mailbox_scanner(p_source);
 mapping:=core.module_mailbox_settings(s.tenant_id,s.source,s.namespace);
 RETURN jsonb_build_object('managed',mapping IS NOT NULL,'pollIntervalSeconds',s.poll_interval_seconds,'due',mapping IS NULL OR s.scan_not_before IS NULL OR clock_timestamp()>=s.scan_not_before,'notBefore',s.scan_not_before);
END $$;

CREATE OR REPLACE FUNCTION core.ensure_module_legacy_policy_bindings(p_tenant uuid,p_installation uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; h jsonb; e core.module_exports; pv core.policy_versions; b core.policy_bindings; pid uuid; ver bigint; actor uuid:=core.current_principal_id(); document jsonb;
BEGIN
 FOR m IN SELECT v.* FROM core.agent_installation_modules d JOIN core.tenant_modules t USING(tenant_id,module_key) JOIN core.module_versions v ON v.module_key=d.module_key AND v.version=d.version AND v.artifact_sha256=d.artifact_sha256 WHERE d.tenant_id=p_tenant AND d.installation_id=p_installation AND t.status='installed' AND t.version=d.version AND t.artifact_sha256=d.artifact_sha256 LOOP
  FOR h IN SELECT value FROM jsonb_array_elements(COALESCE(m.manifest#>'{hooks,legacyPolicies}','[]')) LOOP
   SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND version=m.version AND export_key=h->>'evaluate' AND kind='evaluator';
   IF e.export_key IS NULL THEN PERFORM core.fail_closed('capability_not_installed','legacy policy export'); END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||(h->>'evaluatorKey'),149));
   INSERT INTO core.policies(tenant_id,policy_key) VALUES(p_tenant,h->>'evaluatorKey') ON CONFLICT DO NOTHING;
   SELECT policy_id INTO pid FROM core.policies WHERE tenant_id=p_tenant AND policy_key=h->>'evaluatorKey';
   SELECT * INTO pv FROM core.policy_versions WHERE tenant_id=p_tenant AND policy_id=pid AND module_key=m.module_key AND module_version=m.version AND evaluator_export=e.export_key AND evaluator_export_version=e.export_version AND enforcement_point=h->>'enforcementPoint' AND evaluator_key=h->>'evaluatorKey' AND evaluator_version=(h->>'evaluatorVersion')::integer AND parameters='{}'::jsonb ORDER BY version DESC LIMIT 1;
   IF pv.policy_version_id IS NULL THEN
    SELECT COALESCE(max(version),0)+1 INTO ver FROM core.policy_versions WHERE tenant_id=p_tenant AND policy_id=pid;
    document:=jsonb_build_object('evaluatorKey',h->>'evaluatorKey','evaluatorVersion',h->'evaluatorVersion','enforcementPoint',h->>'enforcementPoint','parameters','{}'::jsonb,'moduleKey',m.module_key,'moduleVersion',m.version,'evaluatorExport',e.export_key,'evaluatorExportVersion',e.export_version);
    INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version)
    VALUES(p_tenant,pid,ver,h->>'evaluatorKey',(h->>'evaluatorVersion')::integer,h->>'enforcementPoint','{}',sha256(convert_to(core.rfc8785_jsonb(document),'UTF8')),actor,m.module_key,m.version,e.export_key,e.export_version) RETURNING * INTO pv;
    PERFORM core.append_event(p_tenant,gen_random_uuid(),'policy.published',document||jsonb_build_object('policyId',pid,'policyVersionId',pv.policy_version_id,'version',ver,'actorPrincipalId',actor),NULL,NULL,NULL,NULL,NULL,NULL);
   END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||p_installation::text||pid::text,149));
   SELECT * INTO b FROM core.policy_bindings WHERE tenant_id=p_tenant AND installation_id=p_installation AND policy_id=pid FOR UPDATE;
   IF b.binding_id IS NULL OR b.policy_version_id IS DISTINCT FROM pv.policy_version_id OR NOT b.required OR NOT b.active THEN
    INSERT INTO core.policy_bindings(tenant_id,installation_id,policy_id,policy_version_id,version,required,active,module_key) VALUES(p_tenant,p_installation,pid,pv.policy_version_id,COALESCE(b.version,0)+1,true,true,m.module_key)
    ON CONFLICT(tenant_id,installation_id,policy_id) DO UPDATE SET policy_version_id=EXCLUDED.policy_version_id,version=EXCLUDED.version,required=true,active=true,module_key=EXCLUDED.module_key RETURNING * INTO b;
    INSERT INTO core.policy_binding_versions VALUES(p_tenant,b.binding_id,b.version,pv.policy_version_id,true,true,actor,clock_timestamp());
    PERFORM core.append_event(p_tenant,gen_random_uuid(),'policy.binding.changed',jsonb_build_object('installationId',p_installation,'bindingId',b.binding_id,'policyVersionId',pv.policy_version_id,'version',b.version,'required',true,'active',true,'actorPrincipalId',actor),NULL,NULL,NULL,NULL,NULL,NULL);
   END IF;
  END LOOP;
 END LOOP;
END $$;

-- Resolve mandatory identity by the reserved policy key, never by caller-selected evaluator.
CREATE OR REPLACE FUNCTION core.module_required_policy_registration(p_tenant uuid,p_installation uuid,p_policy_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; h jsonb; e core.module_exports; result jsonb; matches integer:=0; reserved boolean;
BEGIN
 -- Modern policy definitions belong to the package installer. The legacy API cannot
 -- replace their shared tenant policy identity, including retained bound versions.
 IF EXISTS(SELECT 1 FROM core.module_versions v JOIN (
  SELECT module_key,version,artifact_sha256 FROM core.tenant_modules WHERE tenant_id=p_tenant AND status='installed'
  UNION
  SELECT module_key,version,artifact_sha256 FROM core.agent_installation_modules WHERE tenant_id=p_tenant
 ) d USING(module_key,version,artifact_sha256)
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(v.manifest->'policies','[]')) policy
 WHERE policy->>'key'=p_policy_key) THEN RETURN jsonb_build_object('kind','modern'); END IF;
 SELECT EXISTS(SELECT 1 FROM core.module_versions v JOIN (
  SELECT module_key,version,artifact_sha256 FROM core.tenant_modules WHERE tenant_id=p_tenant AND status='installed'
  UNION
  SELECT module_key,version,artifact_sha256 FROM core.agent_installation_modules WHERE tenant_id=p_tenant
 ) d USING(module_key,version,artifact_sha256)
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(v.manifest#>'{hooks,legacyPolicies}','[]')) policy
 WHERE policy->>'evaluatorKey'=p_policy_key) INTO reserved;
 FOR m IN SELECT v.* FROM core.agent_installation_modules d JOIN core.tenant_modules t USING(tenant_id,module_key)
  JOIN core.module_versions v ON v.module_key=d.module_key AND v.version=d.version AND v.artifact_sha256=d.artifact_sha256
  WHERE d.tenant_id=p_tenant AND d.installation_id=p_installation AND t.status='installed' AND t.admission_hold IS NULL AND t.version=d.version AND t.artifact_sha256=d.artifact_sha256 LOOP
  FOR h IN SELECT value FROM jsonb_array_elements(COALESCE(m.manifest#>'{hooks,legacyPolicies}','[]')) WHERE value->>'evaluatorKey'=p_policy_key LOOP
   SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND version=m.version AND export_key=h->>'evaluate' AND kind='evaluator';
   IF e.export_key IS NULL THEN PERFORM core.fail_closed('capability_not_installed','required policy export'); END IF;
   matches:=matches+1;
   result:=jsonb_build_object('kind','legacy','moduleKey',m.module_key,'moduleVersion',m.version,'evaluatorKey',h->>'evaluatorKey','evaluatorVersion',h->'evaluatorVersion','enforcementPoint',h->>'enforcementPoint','evaluatorExport',e.export_key,'evaluatorExportVersion',e.export_version,'parameters','{}'::jsonb);
  END LOOP;
 END LOOP;
 IF matches>1 THEN PERFORM core.fail_closed('validation_failed','ambiguous required policy'); END IF;
 -- A different installation cannot publish/bind a replacement for another
 -- installation's reserved tenant policy identity.
 IF reserved AND result IS NULL THEN RETURN jsonb_build_object('kind','reserved'); END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_publish_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid; actor uuid:=core.current_principal_id(); pid uuid; v core.policy_versions; ver bigint; result jsonb; hook_registration jsonb; required_registration jsonb; e core.module_exports; parameter_schema jsonb;
BEGIN
 tenant:=core.require_settings_authority((p->>'installationId')::uuid,true);
 result:=core.claim_idempotency(tenant,actor,'policy.publish',p_key,p_hash);IF result IS NOT NULL THEN RETURN result;END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','policyKey','evaluatorKey','evaluatorVersion','enforcementPoint','parameters']);
 IF p->>'policyKey' IS NULL OR p->>'policyKey' !~ '^[a-z][a-z0-9._-]{0,127}$' OR jsonb_typeof(p->'evaluatorVersion') IS DISTINCT FROM 'number' THEN PERFORM core.fail_closed('validation_failed','policy identity'); END IF;
 required_registration:=core.module_required_policy_registration(tenant,(p->>'installationId')::uuid,p->>'policyKey');
 IF required_registration->>'kind' IN('modern','reserved') OR required_registration IS NOT NULL AND
  (p->>'evaluatorKey' IS DISTINCT FROM required_registration->>'evaluatorKey' OR p->'evaluatorVersion' IS DISTINCT FROM required_registration->'evaluatorVersion' OR p->>'enforcementPoint' IS DISTINCT FROM required_registration->>'enforcementPoint' OR p->'parameters' IS DISTINCT FROM required_registration->'parameters') THEN PERFORM core.fail_closed('invalid_transition','required module policy identity'); END IF;
 hook_registration:=core.module_legacy_registration(tenant,(p->>'installationId')::uuid,'policy.evaluate',jsonb_build_object('evaluatorKey',p->>'evaluatorKey','evaluatorVersion',p->'evaluatorVersion','enforcementPoint',p->>'enforcementPoint'));
 IF hook_registration IS NULL THEN PERFORM core.fail_closed('capability_not_installed','policy evaluator module'); END IF;
 -- Registered legacy safeguards retain immutable empty parameters; their settings carry business limits.
 SELECT * INTO e FROM core.module_exports WHERE module_key=hook_registration->>'moduleKey' AND version=hook_registration->>'moduleVersion' AND export_key=hook_registration->>'exportKey';
 IF required_registration IS NOT NULL AND (e.module_key IS DISTINCT FROM required_registration->>'moduleKey' OR e.version IS DISTINCT FROM required_registration->>'moduleVersion' OR e.export_key IS DISTINCT FROM required_registration->>'evaluatorExport' OR e.export_version IS DISTINCT FROM required_registration->>'evaluatorExportVersion') THEN PERFORM core.fail_closed('invalid_transition','required module policy provenance'); END IF;
 parameter_schema:=e.registration#>'{inputSchema,properties,policy,properties,parameters}';
 IF parameter_schema IS NULL THEN PERFORM core.fail_closed('validation_failed','unregistered policy parameter schema'); END IF;
 PERFORM core.assert_module_value(parameter_schema,p->'parameters');
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||(p->>'policyKey'),149));
 INSERT INTO core.policies(tenant_id,policy_key) VALUES(tenant,p->>'policyKey') ON CONFLICT DO NOTHING;
 SELECT policy_id INTO pid FROM core.policies WHERE tenant_id=tenant AND policy_key=p->>'policyKey';
 SELECT COALESCE(max(version),0)+1 INTO ver FROM core.policy_versions WHERE tenant_id=tenant AND policy_id=pid;
 INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version)
 VALUES(tenant,pid,ver,p->>'evaluatorKey',(p->>'evaluatorVersion')::integer,p->>'enforcementPoint',p->'parameters',sha256(convert_to(core.rfc8785_jsonb((p-'installationId')||hook_registration),'UTF8')),actor,e.module_key,e.version,e.export_key,e.export_version) RETURNING * INTO v;
 result:=jsonb_build_object('policyId',pid,'policyKey',p->>'policyKey','policyVersionId',v.policy_version_id,'version',ver,'evaluatorKey',v.evaluator_key,'evaluatorVersion',v.evaluator_version,'enforcementPoint',v.enforcement_point,'parameters',v.parameters,'contentSha256',encode(v.content_sha256,'hex'));
 PERFORM core.append_event(tenant,gen_random_uuid(),'policy.published',result||jsonb_build_object('actorPrincipalId',actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'policy.publish',p_key,201,result,'policy',v.policy_version_id);RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_bind_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid; install uuid:=(p->>'installationId')::uuid; pv core.policy_versions; b core.policy_bindings; result jsonb; hook_registration jsonb; required_registration jsonb; policy_key text; actor uuid:=core.current_principal_id();
BEGIN
 tenant:=core.require_settings_authority(install,true);
 result:=core.claim_idempotency(tenant,actor,'policy.bind',p_key,p_hash);IF result IS NOT NULL THEN RETURN result;END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','policyVersionId','expectedVersion','required','active']);
 IF p->'expectedVersion' IS NULL OR jsonb_typeof(p->'required') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' THEN PERFORM core.fail_closed('validation_failed','binding fields');END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedVersion',0,2147483646,'expectedVersion');
 SELECT * INTO pv FROM core.policy_versions WHERE tenant_id=tenant AND policy_version_id=(p->>'policyVersionId')::uuid;
 IF pv.policy_version_id IS NULL THEN PERFORM core.fail_closed('not_found','policy version');END IF;
 SELECT pol.policy_key INTO policy_key FROM core.policies pol WHERE pol.tenant_id=tenant AND pol.policy_id=pv.policy_id;
 required_registration:=core.module_required_policy_registration(tenant,install,policy_key);
 IF required_registration->>'kind' IN('modern','reserved') OR required_registration IS NOT NULL AND
  ((p->>'required')::boolean IS NOT TRUE OR (p->>'active')::boolean IS NOT TRUE OR pv.evaluator_key IS DISTINCT FROM required_registration->>'evaluatorKey' OR to_jsonb(pv.evaluator_version) IS DISTINCT FROM required_registration->'evaluatorVersion' OR pv.enforcement_point IS DISTINCT FROM required_registration->>'enforcementPoint' OR pv.parameters IS DISTINCT FROM required_registration->'parameters' OR pv.module_key IS DISTINCT FROM required_registration->>'moduleKey' OR pv.module_version IS DISTINCT FROM required_registration->>'moduleVersion' OR pv.evaluator_export IS DISTINCT FROM required_registration->>'evaluatorExport' OR pv.evaluator_export_version IS DISTINCT FROM required_registration->>'evaluatorExportVersion') THEN PERFORM core.fail_closed('invalid_transition','required module safeguards'); END IF;
 hook_registration:=core.module_legacy_registration(tenant,install,'policy.evaluate',jsonb_build_object('evaluatorKey',pv.evaluator_key,'evaluatorVersion',pv.evaluator_version,'enforcementPoint',pv.enforcement_point));
 IF hook_registration IS NULL OR hook_registration->>'moduleKey' IS DISTINCT FROM pv.module_key OR hook_registration->>'moduleVersion' IS DISTINCT FROM pv.module_version OR hook_registration->>'exportKey' IS DISTINCT FROM pv.evaluator_export THEN PERFORM core.fail_closed('capability_not_installed','policy module version');END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||install::text||pv.policy_id::text,149));
 SELECT * INTO b FROM core.policy_bindings WHERE tenant_id=tenant AND installation_id=install AND policy_id=pv.policy_id FOR UPDATE;
 IF COALESCE(b.version,0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','policy binding');END IF;
 INSERT INTO core.policy_bindings(tenant_id,installation_id,policy_id,policy_version_id,version,required,active,module_key) VALUES(tenant,install,pv.policy_id,pv.policy_version_id,COALESCE(b.version,0)+1,(p->>'required')::boolean,(p->>'active')::boolean,pv.module_key)
 ON CONFLICT(tenant_id,installation_id,policy_id) DO UPDATE SET policy_version_id=EXCLUDED.policy_version_id,version=EXCLUDED.version,required=EXCLUDED.required,active=EXCLUDED.active,module_key=EXCLUDED.module_key RETURNING * INTO b;
 INSERT INTO core.policy_binding_versions VALUES(tenant,b.binding_id,b.version,b.policy_version_id,b.required,b.active,actor,clock_timestamp());
 result:=jsonb_build_object('installationId',install,'bindingId',b.binding_id,'policyVersionId',b.policy_version_id,'version',b.version,'required',b.required,'active',b.active);
 PERFORM core.append_event(tenant,gen_random_uuid(),'policy.binding.changed',result||jsonb_build_object('actorPrincipalId',actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'policy.bind',p_key,200,result,'policy_binding',b.binding_id);RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.assert_governance_material(p_execution uuid,p_generation integer,p_point text,p_input_artifact uuid,p_input_sha text,p_evidence_artifact uuid,p_evidence_sha text,p_facts jsonb,p_manifest_text text,p_evidence_text text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.executions; s core.governance_snapshots; hook_registration jsonb; schema jsonb; judged jsonb; art core.artifacts; ref uuid; expected_hash bytea; material_text text;
BEGIN
 e:=core.governance_active_execution(p_execution,p_generation);
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap USING(tenant_id,snapshot_id) WHERE b.tenant_id=e.tenant_id AND b.run_id=e.run_id;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','pinned governance snapshot');END IF;
 hook_registration:=core.module_legacy_registration(e.tenant_id,s.installation_id,'governance.validate',jsonb_build_object('schemaKey',s.payload#>>'{settings,schemaKey}','settingsKey',s.payload#>>'{settings,settingsKey}'),e.run_id);
 IF hook_registration IS NULL THEN PERFORM core.fail_closed('capability_not_installed','governance module');END IF;
 SELECT registration#>'{inputSchema,properties,facts}' INTO schema FROM core.module_exports WHERE module_key=hook_registration->>'moduleKey' AND version=hook_registration->>'moduleVersion' AND export_key=hook_registration->>'exportKey';
 IF schema IS NULL THEN PERFORM core.fail_closed('validation_failed','registered governance facts');END IF;
 PERFORM core.assert_module_value(schema,p_facts);
 FOREACH ref IN ARRAY ARRAY[p_input_artifact,p_evidence_artifact] LOOP
  expected_hash:=core.require_sha256(CASE WHEN ref=p_evidence_artifact THEN p_evidence_sha ELSE p_input_sha END);
  material_text:=CASE WHEN ref=p_evidence_artifact THEN p_evidence_text ELSE p_manifest_text END;
  SELECT * INTO art FROM core.artifacts WHERE tenant_id=e.tenant_id AND artifact_id=ref;
  IF art.artifact_id IS NULL OR art.media_type IS DISTINCT FROM 'application/json' OR art.byte_length>65536 OR art.sha256 IS DISTINCT FROM expected_hash OR material_text IS NULL OR octet_length(material_text) IS DISTINCT FROM art.byte_length OR sha256(convert_to(material_text,'UTF8')) IS DISTINCT FROM expected_hash OR NOT EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=e.tenant_id AND object_id=e.run_id AND artifact_id=ref AND rel IN('input','input_attachment','evidence')) THEN PERFORM core.fail_closed('validation_failed','governance material commitment');END IF;
  PERFORM core.lock_finalized_artifact(e.tenant_id,ref,art.sha256);
 END LOOP;
 IF p_input_artifact=p_evidence_artifact AND (p_input_sha IS DISTINCT FROM p_evidence_sha OR p_manifest_text IS DISTINCT FROM p_evidence_text) THEN PERFORM core.fail_closed('validation_failed','shared governance material commitment');END IF;
 judged:=core.module_hook_call(e.tenant_id,s.installation_id,'governance.validate',jsonb_build_object('schemaKey',s.payload#>>'{settings,schemaKey}','settingsKey',s.payload#>>'{settings,settingsKey}'),jsonb_build_object('executionId',p_execution,'generation',p_generation,'enforcementPoint',p_point,'inputArtifactId',p_input_artifact,'inputSha256',p_input_sha,'evidenceArtifactId',p_evidence_artifact,'evidenceSha256',p_evidence_sha,'facts',p_facts,'manifestJson',p_manifest_text,'evidenceJson',p_evidence_text),p_execution,p_generation);
 IF judged->>'outcome' IS DISTINCT FROM 'allow' THEN PERFORM core.fail_closed('policy_denied','governance evidence validator');END IF;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_put_agent_settings(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid; install uuid:=(p->>'installationId')::uuid; actor uuid:=core.current_principal_id(); current core.agent_settings; previous core.agent_settings_versions; v core.agent_settings_versions; result jsonb; schema jsonb; judged jsonb; hook_registration jsonb;
BEGIN
 tenant:=core.require_settings_authority(install,true);
 result:=core.claim_idempotency(tenant,actor,'agent.settings.put',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','settingsKey','schemaKey','values','expectedVersion']);
 IF p->>'settingsKey' IS NULL OR p->>'settingsKey' !~ '^[a-z][a-z0-9._-]{0,127}$' OR jsonb_typeof(p->'values') IS DISTINCT FROM 'object' OR octet_length((p->'values')::text)>65536 OR p->'expectedVersion' IS NULL THEN PERFORM core.fail_closed('validation_failed','agent settings'); END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedVersion',0,2147483646,'expectedVersion');
 hook_registration:=core.module_legacy_registration(tenant,install,'settings.validate',jsonb_build_object('schemaKey',p->>'schemaKey','settingsKey',p->>'settingsKey'));
 IF hook_registration IS NULL THEN PERFORM core.fail_closed('capability_not_installed','settings module'); END IF;
 SELECT registration#>'{inputSchema,properties,values}' INTO schema FROM core.module_exports WHERE module_key=hook_registration->>'moduleKey' AND version=hook_registration->>'moduleVersion' AND export_key=hook_registration->>'exportKey';
 IF schema IS NULL THEN PERFORM core.fail_closed('validation_failed','unregistered settings contract'); END IF;
 PERFORM core.assert_module_value(schema,p->'values');
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||install::text||(p->>'settingsKey'),147));
 SELECT * INTO current FROM core.agent_settings WHERE tenant_id=tenant AND installation_id=install AND settings_key=p->>'settingsKey' FOR UPDATE;
 IF COALESCE(current.version,0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','agent settings revision'); END IF;
 IF current.version IS NOT NULL THEN
  SELECT * INTO previous FROM core.agent_settings_versions WHERE tenant_id=tenant AND settings_version_id=current.settings_version_id;
  IF previous.schema_key IS DISTINCT FROM p->>'schemaKey' THEN PERFORM core.fail_closed('invalid_transition','settings schema identity'); END IF;
 END IF;
 judged:=core.module_hook_call(tenant,install,'settings.validate',jsonb_build_object('schemaKey',p->>'schemaKey','settingsKey',p->>'settingsKey'),jsonb_build_object('values',p->'values')||CASE WHEN previous.settings_version_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('previousValues',previous.values) END);
 IF judged->>'outcome' IS DISTINCT FROM 'allow' THEN PERFORM core.fail_closed('validation_failed','settings validator denied'); END IF;
 INSERT INTO core.agent_settings_versions(tenant_id,installation_id,settings_key,version,schema_key,values,content_sha256,actor_principal_id)
 VALUES(tenant,install,p->>'settingsKey',COALESCE(current.version,0)+1,p->>'schemaKey',p->'values',sha256(convert_to(core.rfc8785_jsonb(p->'values'),'UTF8')),actor) RETURNING * INTO v;
 INSERT INTO core.agent_settings VALUES(tenant,install,p->>'settingsKey',v.settings_version_id,v.version) ON CONFLICT(tenant_id,installation_id,settings_key) DO UPDATE SET settings_version_id=EXCLUDED.settings_version_id,version=EXCLUDED.version;
 result:=core.agent_settings_version_json(v);
 PERFORM core.append_event(tenant,gen_random_uuid(),'agent.settings.changed',jsonb_build_object('installationId',install,'settingsKey',v.settings_key,'settingsVersionId',v.settings_version_id,'previousVersion',COALESCE(current.version,0),'version',v.version,'contentSha256',encode(v.content_sha256,'hex'),'actorPrincipalId',actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'agent.settings.put',p_key,200,result,'settings',v.settings_version_id); RETURN result;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('module_legacy_registration','module_required_policy_registration','module_hook_call') LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator',f);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION core.evaluate_execution_policies(p_execution uuid,p_generation integer,p_point text,p_input_artifact uuid,p_input_sha text,p_evidence uuid,p_evidence_sha text,p_facts jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.executions; s core.governance_snapshots; policy jsonb; ev core.policy_evaluations; result jsonb:='[]'; judged jsonb; fhash bytea; inputhash bytea:=core.require_sha256(p_input_sha); evidencehash bytea:=core.require_sha256(p_evidence_sha); art core.artifacts; schema jsonb; v_ref uuid; hook_registration jsonb; policy_registration jsonb; pv core.policy_versions;
BEGIN
 e:=core.governance_active_execution(p_execution,p_generation);
 SELECT sn.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots sn ON sn.tenant_id=b.tenant_id AND sn.snapshot_id=b.snapshot_id WHERE b.tenant_id=e.tenant_id AND b.run_id=e.run_id;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','pinned governance snapshot'); END IF;
 hook_registration:=core.module_legacy_registration(e.tenant_id,s.installation_id,'governance.validate',jsonb_build_object('schemaKey',s.payload#>>'{settings,schemaKey}','settingsKey',s.payload#>>'{settings,settingsKey}'),e.run_id);
 IF hook_registration IS NULL OR p_point IS NULL OR p_point !~ '^[a-z][a-z0-9._-]{1,95}$' THEN PERFORM core.fail_closed('capability_not_installed','registered governance point'); END IF;
 SELECT registration#>'{inputSchema,properties,facts}' INTO schema FROM core.module_exports WHERE module_key=hook_registration->>'moduleKey' AND version=hook_registration->>'moduleVersion' AND export_key=hook_registration->>'exportKey'; PERFORM core.assert_module_value(schema,p_facts);
 fhash:=sha256(convert_to(core.rfc8785_jsonb(p_facts),'UTF8'));
 FOREACH v_ref IN ARRAY ARRAY[p_input_artifact,p_evidence] LOOP
  SELECT * INTO art FROM core.artifacts WHERE tenant_id=e.tenant_id AND artifact_id=v_ref;
  IF art.artifact_id IS NULL OR art.media_type IS DISTINCT FROM 'application/json' OR art.byte_length>65536 OR art.sha256 IS DISTINCT FROM (CASE WHEN v_ref=p_evidence THEN evidencehash ELSE inputhash END) OR NOT EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=e.tenant_id AND object_id=e.run_id AND artifact_id=v_ref AND rel IN ('input','input_attachment','evidence')) THEN PERFORM core.fail_closed('validation_failed','policy evidence commitment'); END IF;
  PERFORM core.lock_finalized_artifact(e.tenant_id,v_ref,art.sha256);
 END LOOP;
 FOR policy IN SELECT value FROM jsonb_array_elements(s.payload->'policies') WHERE value->>'enforcementPoint'=p_point LOOP
  policy_registration:=core.module_legacy_registration(e.tenant_id,s.installation_id,'policy.evaluate',jsonb_build_object('evaluatorKey',policy->>'evaluatorKey','evaluatorVersion',policy->'evaluatorVersion','enforcementPoint',p_point),e.run_id);
  SELECT * INTO pv FROM core.policy_versions WHERE tenant_id=e.tenant_id AND policy_version_id=(policy->>'policyVersionId')::uuid;
  IF policy_registration IS NULL OR pv.module_key IS DISTINCT FROM policy_registration->>'moduleKey' OR pv.module_version IS DISTINCT FROM policy_registration->>'moduleVersion' OR pv.evaluator_export IS DISTINCT FROM policy_registration->>'exportKey' THEN PERFORM core.fail_closed('policy_denied','pinned policy evaluator'); END IF;
  judged:=core.module_hook_call(e.tenant_id,s.installation_id,'policy.evaluate',jsonb_build_object('evaluatorKey',policy->>'evaluatorKey','evaluatorVersion',policy->'evaluatorVersion','enforcementPoint',p_point),jsonb_build_object('policy',policy,'settings',s.payload#>'{settings,values}','facts',p_facts),p_execution,p_generation);
  IF judged->>'outcome' IS NULL OR judged->>'outcome' NOT IN('allowed','denied','not_applicable') OR judged->>'reasonCode' IS NULL OR length(judged->>'reasonCode') NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('policy_denied','invalid module policy decision'); END IF;
  INSERT INTO core.policy_evaluations(tenant_id,snapshot_id,run_id,execution_id,binding_id,binding_version,policy_version_id,enforcement_point,input_sha256,facts_sha256,input_artifact_id,evidence_artifact_id,evidence_sha256,evaluator_key,evaluator_version,outcome,reason_code,actor_principal_id)
  VALUES(e.tenant_id,s.snapshot_id,e.run_id,e.execution_id,(policy->>'bindingId')::uuid,(policy->>'bindingVersion')::bigint,(policy->>'policyVersionId')::uuid,p_point,inputhash,fhash,p_input_artifact,p_evidence,evidencehash,policy->>'evaluatorKey',(policy->>'evaluatorVersion')::integer,judged->>'outcome',judged->>'reasonCode',core.current_principal_id()) ON CONFLICT DO NOTHING RETURNING * INTO ev;
  IF FOUND THEN
   PERFORM core.append_event(e.tenant_id,gen_random_uuid(),'policy.evaluated',jsonb_build_object('evaluationId',ev.evaluation_id,'snapshotId',s.snapshot_id,'runId',e.run_id,'executionId',e.execution_id,'policyVersionId',ev.policy_version_id,'bindingId',ev.binding_id,'enforcementPoint',p_point,'inputSha256',p_input_sha,'factsSha256',encode(fhash,'hex'),'evidenceArtifactId',p_evidence,'evidenceSha256',p_evidence_sha,'evaluatorKey',ev.evaluator_key,'evaluatorVersion',ev.evaluator_version,'outcome',ev.outcome,'reasonCode',ev.reason_code),e.run_id,'subject',NULL,NULL,NULL,NULL);
  ELSE
   SELECT * INTO ev FROM core.policy_evaluations WHERE tenant_id=e.tenant_id AND snapshot_id=s.snapshot_id AND run_id=e.run_id AND binding_id=(policy->>'bindingId')::uuid AND enforcement_point=p_point AND input_sha256=inputhash;
   IF ev.facts_sha256 IS DISTINCT FROM fhash OR ev.input_artifact_id IS DISTINCT FROM p_input_artifact OR ev.evidence_artifact_id IS DISTINCT FROM p_evidence OR ev.evidence_sha256 IS DISTINCT FROM evidencehash OR ev.outcome IS DISTINCT FROM judged->>'outcome' THEN PERFORM core.fail_closed('idempotency_conflict','policy evidence reused'); END IF;
  END IF;
  result:=result||jsonb_build_array(jsonb_build_object('evaluationId',ev.evaluation_id,'bindingId',ev.binding_id,'policyVersionId',ev.policy_version_id,'evaluatorKey',ev.evaluator_key,'evaluatorVersion',ev.evaluator_version,'outcome',ev.outcome,'reasonCode',ev.reason_code));
 END LOOP;
 RETURN jsonb_build_object('snapshotId',s.snapshot_id,'enforcementPoint',p_point,'inputSha256',p_input_sha,'evaluations',result);
END; $$;

-- Legacy settings views and module dispatch share the same immutable effective values.
-- A stale precreated snapshot is rejected at admission; historical snapshots are never rewritten.
CREATE OR REPLACE FUNCTION core.cmd_create_governance_snapshot(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid; actor uuid:=core.current_principal_id(); v core.agent_settings_versions; s core.governance_snapshots; policies jsonb; result jsonb; hook_registration jsonb; effective jsonb; settings_view jsonb;
BEGIN
 tenant:=core.require_settings_authority((p->>'installationId')::uuid);
 result:=core.claim_idempotency(tenant,actor,'governance.snapshot',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','settingsKey','expectedSettingsVersion']);
 IF p->'expectedSettingsVersion' IS NULL THEN PERFORM core.fail_closed('validation_failed','settings version required'); END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedSettingsVersion',1,2147483647,'settings version');
 SELECT sv.* INTO v FROM core.agent_settings a JOIN core.agent_settings_versions sv ON sv.tenant_id=a.tenant_id AND sv.settings_version_id=a.settings_version_id WHERE a.tenant_id=tenant AND a.installation_id=(p->>'installationId')::uuid AND a.settings_key=p->>'settingsKey' FOR SHARE OF a;
 IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found','settings'); END IF;
 IF v.version IS DISTINCT FROM (p->>'expectedSettingsVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','settings snapshot'); END IF;
 hook_registration:=core.module_legacy_registration(tenant,v.installation_id,'settings.validate',jsonb_build_object('schemaKey',v.schema_key,'settingsKey',v.settings_key));
 IF hook_registration IS NULL THEN PERFORM core.fail_closed('capability_not_installed','settings snapshot module'); END IF;
 effective:=core.module_settings_snapshot(tenant,v.installation_id,hook_registration->>'moduleKey',hook_registration->>'moduleVersion');
 PERFORM 1 FROM core.policy_bindings WHERE tenant_id=tenant AND installation_id=v.installation_id FOR SHARE;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('bindingId',b.binding_id,'bindingVersion',b.version,'policyVersionId',pv.policy_version_id,'policyKey',pol.policy_key,'enforcementPoint',pv.enforcement_point,'evaluatorKey',pv.evaluator_key,'evaluatorVersion',pv.evaluator_version,'parameters',pv.parameters,'required',b.required) ORDER BY pol.policy_key),'[]'::jsonb) INTO policies
 FROM core.policy_bindings b JOIN core.policy_versions pv ON pv.tenant_id=b.tenant_id AND pv.policy_version_id=b.policy_version_id JOIN core.policies pol ON pol.tenant_id=pv.tenant_id AND pol.policy_id=pv.policy_id WHERE b.tenant_id=tenant AND b.installation_id=v.installation_id AND b.active;
 IF jsonb_array_length(policies)>64 THEN PERFORM core.fail_closed('validation_failed','policy binding limit'); END IF;
 settings_view:=core.agent_settings_version_json(v)||jsonb_build_object('values',effective->'values','sourceContentSha256',encode(v.content_sha256,'hex'),'contentSha256',encode(sha256(convert_to(core.rfc8785_jsonb(effective->'values'),'UTF8')),'hex'));
 result:=jsonb_build_object('settings',settings_view,'policies',policies,'moduleSettings',(effective-'values')||jsonb_build_object('moduleKey',hook_registration->>'moduleKey','moduleVersion',hook_registration->>'moduleVersion','artifactSha256',hook_registration->>'artifactSha256'));
 INSERT INTO core.governance_snapshots(tenant_id,installation_id,settings_version_id,payload,content_sha256,actor_principal_id) VALUES(tenant,v.installation_id,v.settings_version_id,result,sha256(convert_to(core.rfc8785_jsonb(result),'UTF8')),actor) RETURNING * INTO s;
 result:=core.governance_snapshot_json(s);
 PERFORM core.append_event(tenant,gen_random_uuid(),'governance.snapshot.created',jsonb_build_object('snapshotId',s.snapshot_id,'installationId',s.installation_id,'settingsVersionId',s.settings_version_id,'contentSha256',encode(s.content_sha256,'hex'),'actorPrincipalId',actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'governance.snapshot',p_key,201,result,'governance_snapshot',s.snapshot_id); RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.assert_module_governance_snapshot(p_tenant uuid,p_installation uuid,p_run uuid,p_snapshot uuid,p_configuration bytea) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots; d core.run_module_dependencies; effective_hash bytea; snapshot_policies jsonb; admitted_policies jsonb;
BEGIN
 SELECT * INTO s FROM core.governance_snapshots WHERE tenant_id=p_tenant AND snapshot_id=p_snapshot AND installation_id=p_installation;
 SELECT dep.* INTO d FROM core.run_module_dependencies dep JOIN core.runs r USING(tenant_id,run_id) WHERE dep.tenant_id=p_tenant AND dep.run_id=p_run AND r.installation_id=p_installation AND dep.module_key=s.payload#>>'{moduleSettings,moduleKey}' AND dep.version=s.payload#>>'{moduleSettings,moduleVersion}' AND dep.artifact_sha256=s.payload#>>'{moduleSettings,artifactSha256}';
 effective_hash:=sha256(convert_to(core.rfc8785_jsonb(d.settings->'values'),'UTF8'));
 IF s.snapshot_id IS NULL OR d.module_key IS NULL OR s.payload#>'{settings,values}' IS DISTINCT FROM d.settings->'values' OR (s.payload->'moduleSettings')-ARRAY['moduleKey','moduleVersion','artifactSha256'] IS DISTINCT FROM d.settings-'values' OR s.payload#>>'{settings,contentSha256}' IS DISTINCT FROM encode(effective_hash,'hex') OR p_configuration IS DISTINCT FROM effective_hash THEN PERFORM core.fail_closed('version_conflict','governance settings snapshot changed'); END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('bindingId',x->'bindingId','bindingVersion',x->'bindingVersion','policyVersionId',x->'policyVersionId','required',x->'required') ORDER BY x->>'bindingId'),'[]'::jsonb) INTO snapshot_policies FROM jsonb_array_elements(s.payload->'policies') x;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('bindingId',x->'bindingId','bindingVersion',x->'bindingVersion','policyVersionId',x->'policyVersionId','required',x->'required') ORDER BY x->>'bindingId'),'[]'::jsonb) INTO admitted_policies FROM core.run_module_dependencies dep CROSS JOIN LATERAL jsonb_array_elements(dep.policies) x WHERE dep.tenant_id=p_tenant AND dep.run_id=p_run AND x->>'active'='true';
 IF snapshot_policies IS DISTINCT FROM admitted_policies THEN PERFORM core.fail_closed('version_conflict','governance policy snapshot changed'); END IF;
END $$;
ALTER FUNCTION core.assert_module_governance_snapshot(uuid,uuid,uuid,uuid,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_module_governance_snapshot(uuid,uuid,uuid,uuid,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.guard_governed_processing_admission() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE installation uuid; s core.governance_snapshots; authority core.governance_admission_authorities;
BEGIN
 SELECT installation_id INTO installation FROM core.runs WHERE tenant_id=NEW.tenant_id AND run_id=NEW.run_id;
 IF NOT EXISTS(SELECT 1 FROM core.run_module_dependencies d JOIN core.module_versions m USING(module_key,version,artifact_sha256) WHERE d.tenant_id=NEW.tenant_id AND d.run_id=NEW.run_id AND m.manifest#>'{hooks,governance}' IS NOT NULL) THEN RETURN NEW; END IF;
 SELECT * INTO authority FROM core.governance_admission_authorities WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND tenant_id=NEW.tenant_id AND source_artifact_id=NEW.source_artifact_id;
 SELECT * INTO s FROM core.governance_snapshots WHERE tenant_id=NEW.tenant_id AND snapshot_id=authority.snapshot_id AND installation_id=installation;
 PERFORM core.assert_module_governance_snapshot(NEW.tenant_id,installation,NEW.run_id,s.snapshot_id,NEW.configuration_sha256);
 INSERT INTO core.governance_run_snapshots VALUES(NEW.tenant_id,NEW.run_id,s.snapshot_id);
 PERFORM core.append_event(NEW.tenant_id,gen_random_uuid(),'governance.run.bound',jsonb_build_object('snapshotId',s.snapshot_id,'runId',NEW.run_id,'installationId',installation,'settingsVersionId',s.settings_version_id),NEW.run_id,'subject',NULL,NULL,NULL,NULL);
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION core.inspect_governance_coverage(p_tenant uuid,p_run uuid,p_point text,p_input_sha text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots; policy jsonb; ev core.policy_evaluations; pv core.policy_versions; hook_registration jsonb; dependency core.run_module_dependencies; h jsonb; pinned jsonb; registered boolean; expected_count integer:=0; required_count integer:=0; missing jsonb:='[]'; denied jsonb:='[]'; entries jsonb:='[]'; unknown jsonb:='[]';
BEGIN
 IF p_point IS NULL OR p_point !~ '^[a-z][a-z0-9._-]{1,95}$' THEN PERFORM core.fail_closed('validation_failed','enforcement point');END IF;
 PERFORM core.require_sha256(p_input_sha);
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap USING(tenant_id,snapshot_id) WHERE b.tenant_id=p_tenant AND b.run_id=p_run;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','pinned snapshot');END IF;
 SELECT EXISTS(SELECT 1 FROM core.run_module_dependencies d JOIN core.module_versions m ON m.module_key=d.module_key AND m.version=d.version AND m.artifact_sha256=d.artifact_sha256 WHERE d.tenant_id=p_tenant AND d.run_id=p_run AND (m.manifest#>>'{hooks,governance,action,enforcementPoint}'=p_point OR m.manifest#>'{hooks,governance,action,prerequisitePoints}' ? p_point OR EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(m.manifest#>'{hooks,legacyPolicies}','[]')) x WHERE x->>'enforcementPoint'=p_point))) INTO registered;
 IF NOT registered THEN PERFORM core.fail_closed('capability_not_installed','registered policy point');END IF;
 FOR dependency IN SELECT * FROM core.run_module_dependencies WHERE tenant_id=p_tenant AND run_id=p_run LOOP
  FOR h IN SELECT x FROM core.module_versions m CROSS JOIN LATERAL jsonb_array_elements(COALESCE(m.manifest#>'{hooks,legacyPolicies}','[]')) x WHERE m.module_key=dependency.module_key AND m.version=dependency.version AND x->>'enforcementPoint'=p_point LOOP
   expected_count:=expected_count+1;
   SELECT x INTO pinned FROM jsonb_array_elements(dependency.policies) x JOIN core.policy_versions v ON v.tenant_id=p_tenant AND v.policy_version_id=(x->>'policyVersionId')::uuid JOIN core.policies p ON p.tenant_id=v.tenant_id AND p.policy_id=v.policy_id WHERE v.module_key=dependency.module_key AND v.module_version=dependency.version AND p.policy_key=h->>'evaluatorKey' AND v.enforcement_point=p_point;
   IF pinned IS NOT NULL AND (pinned->>'required')::boolean AND (pinned->>'active')::boolean AND EXISTS(SELECT 1 FROM jsonb_array_elements(s.payload->'policies') x WHERE x->>'bindingId'=pinned->>'bindingId' AND x->>'bindingVersion'=pinned->>'bindingVersion' AND x->>'policyVersionId'=pinned->>'policyVersionId' AND x->>'required'='true') THEN required_count:=required_count+1;
   ELSIF pinned IS NOT NULL THEN missing:=missing||jsonb_build_array(pinned->'bindingId');END IF;
  END LOOP;
 END LOOP;
 FOR policy IN SELECT value FROM jsonb_array_elements(s.payload->'policies') WHERE value->>'enforcementPoint'=p_point LOOP
  hook_registration:=core.module_legacy_registration(p_tenant,s.installation_id,'policy.evaluate',jsonb_build_object('evaluatorKey',policy->>'evaluatorKey','evaluatorVersion',policy->'evaluatorVersion','enforcementPoint',p_point),p_run);
  SELECT * INTO pv FROM core.policy_versions WHERE tenant_id=p_tenant AND policy_version_id=(policy->>'policyVersionId')::uuid;
  IF hook_registration IS NULL OR pv.module_key IS DISTINCT FROM hook_registration->>'moduleKey' OR pv.module_version IS DISTINCT FROM hook_registration->>'moduleVersion' OR pv.evaluator_export IS DISTINCT FROM hook_registration->>'exportKey' THEN unknown:=unknown||jsonb_build_array(policy->'bindingId');END IF;
  SELECT * INTO ev FROM core.policy_evaluations WHERE tenant_id=p_tenant AND run_id=p_run AND snapshot_id=s.snapshot_id AND binding_id=(policy->>'bindingId')::uuid AND binding_version=(policy->>'bindingVersion')::bigint AND policy_version_id=(policy->>'policyVersionId')::uuid AND enforcement_point=p_point AND input_sha256=core.require_sha256(p_input_sha);
  IF ev.evaluation_id IS NULL AND (policy->>'required')::boolean THEN missing:=missing||jsonb_build_array(policy->'bindingId');ELSIF ev.outcome='denied' THEN denied:=denied||jsonb_build_array(policy->'bindingId');END IF;
  entries:=entries||jsonb_build_array(jsonb_build_object('bindingId',policy->'bindingId','policyVersionId',policy->'policyVersionId','required',policy->'required','outcome',COALESCE(ev.outcome,'missing'),'reasonCode',ev.reason_code,'evaluationId',ev.evaluation_id));
 END LOOP;
 RETURN jsonb_build_object('snapshotId',s.snapshot_id,'enforcementPoint',p_point,'inputSha256',p_input_sha,'complete',jsonb_array_length(missing)=0 AND jsonb_array_length(unknown)=0 AND required_count=expected_count,'allowed',jsonb_array_length(missing)=0 AND jsonb_array_length(unknown)=0 AND jsonb_array_length(denied)=0 AND required_count=expected_count,'missingBindingIds',missing,'deniedBindingIds',denied,'unknownBindingIds',unknown,'policies',entries);
END $$;

CREATE OR REPLACE FUNCTION core.guard_governed_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE install uuid; run uuid; hook_registration jsonb; prepared core.governance_action_preparations; coverage jsonb;
BEGIN
 SELECT r.installation_id,e.run_id INTO install,run FROM core.executions e JOIN core.runs r USING(tenant_id,run_id) WHERE e.tenant_id=NEW.tenant_id AND e.execution_id=NEW.execution_id;
 IF install IS NULL THEN SELECT installation_id INTO install FROM core.agent_installations WHERE tenant_id=NEW.tenant_id AND agent_principal_id=NEW.principal_id AND status='active';END IF;
 hook_registration:=core.module_legacy_registration(NEW.tenant_id,install,'action.prepare',jsonb_build_object('provider',NEW.provider,'operation',NEW.operation),run);
 IF hook_registration IS NULL THEN
  -- Tenant protection exists independently of agent requirements and admission holds.
  -- Retained package versions also reserve their governed action identities.
  IF EXISTS(SELECT 1 FROM core.module_versions v JOIN (
   SELECT module_key,version,artifact_sha256 FROM core.tenant_modules WHERE tenant_id=NEW.tenant_id AND status='installed'
   UNION
   SELECT d.module_key,d.version,d.artifact_sha256 FROM core.agent_installation_modules d JOIN core.tenant_modules t USING(tenant_id,module_key) WHERE d.tenant_id=NEW.tenant_id AND t.status='installed'
   UNION
   SELECT d.module_key,d.version,d.artifact_sha256 FROM core.run_module_dependencies d JOIN core.tenant_modules t USING(tenant_id,module_key) WHERE d.tenant_id=NEW.tenant_id AND t.status='installed'
   UNION
   SELECT d.module_key,d.target_version,d.artifact_sha256 FROM core.module_installation_runs d JOIN core.tenant_modules t USING(tenant_id,module_key) WHERE d.tenant_id=NEW.tenant_id AND d.status='installed' AND t.status='installed'
   UNION
   SELECT d.module_key,d.base_version,v.artifact_sha256 FROM core.module_installation_runs d JOIN core.tenant_modules t USING(tenant_id,module_key) JOIN core.module_versions v ON v.module_key=d.module_key AND v.version=d.base_version WHERE d.tenant_id=NEW.tenant_id AND d.status='installed' AND t.status='installed'
  ) refs USING(module_key,version,artifact_sha256)
   WHERE v.manifest#>>'{hooks,governance,action,provider}'=NEW.provider AND v.manifest#>'{hooks,governance,action,operations}' ? NEW.operation
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(v.manifest->'legacyActionReservations','[]')) a WHERE a->>'provider'=NEW.provider AND a->'operations' ? NEW.operation))
  THEN PERFORM core.fail_closed('permission_denied','governed action execution required');END IF;
  RETURN NEW;
 END IF;
 IF install IS NULL OR run IS NULL THEN PERFORM core.fail_closed('permission_denied','governed action execution required');END IF;
 SELECT * INTO prepared FROM core.governance_action_preparations WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id AND run_id=run AND input_sha256=NEW.input_sha256;
 IF prepared.action_id IS NULL THEN PERFORM core.fail_closed('permission_denied','governed action preparation required');END IF;
 coverage:=core.inspect_governance_coverage(NEW.tenant_id,run,hook_registration#>>'{hook,action,enforcementPoint}',encode(NEW.input_sha256,'hex'));
 IF coverage->>'allowed' IS DISTINCT FROM 'true' OR coverage->>'snapshotId' IS DISTINCT FROM prepared.snapshot_id::text THEN PERFORM core.fail_closed('permission_denied','incomplete module policy coverage');END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_prepare_governed_action(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.executions; s core.governance_snapshots; hook_registration jsonb; coverage jsonb; judged jsonb; result jsonb; id uuid; prep core.governance_action_preparations; stage text; point text; action jsonb;
BEGIN
 e:=core.governance_active_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap USING(tenant_id,snapshot_id) WHERE b.tenant_id=e.tenant_id AND b.run_id=e.run_id;
 IF s.snapshot_id IS NULL OR s.snapshot_id::text IS DISTINCT FROM p->>'governanceSnapshotId' THEN PERFORM core.fail_closed('validation_failed','governed action snapshot');END IF;
 hook_registration:=core.module_legacy_registration(e.tenant_id,s.installation_id,'action.prepare',jsonb_build_object('provider',p->>'provider','operation',p->>'operation'),e.run_id);
 IF hook_registration IS NULL THEN PERFORM core.fail_closed('capability_not_installed','governed action module');END IF;
 point:=hook_registration#>>'{hook,action,enforcementPoint}';
 PERFORM core.assert_governance_material(e.execution_id,(p->>'generation')::integer,point,(p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'governanceFacts',p->>'manifestJson',p->>'evidenceJson');
 action:=jsonb_build_object('provider',p->>'provider','operation',p->>'operation','credentialAccount',p->>'credentialAccount','inputAttachments',p->'inputAttachments')||CASE WHEN p ? 'caseId' THEN jsonb_build_object('caseId',p->'caseId') ELSE '{}'::jsonb END;
 judged:=core.module_hook_call(e.tenant_id,s.installation_id,'governance.validate',jsonb_build_object('schemaKey',s.payload#>>'{settings,schemaKey}','settingsKey',s.payload#>>'{settings,settingsKey}'),jsonb_build_object('executionId',e.execution_id,'generation',p->'generation','enforcementPoint',point,'inputArtifactId',p->'inputArtifactId','inputSha256',p->'inputSha256','evidenceArtifactId',p->'evidenceArtifactId','evidenceSha256',p->'evidenceSha256','facts',p->'governanceFacts','manifestJson',p->>'manifestJson','evidenceJson',p->>'evidenceJson','action',action),e.execution_id,(p->>'generation')::integer);
 IF judged->>'outcome' IS DISTINCT FROM 'allow' THEN PERFORM core.fail_closed('policy_denied','committed action intent');END IF;
 FOR stage IN SELECT jsonb_array_elements_text(hook_registration#>'{hook,action,prerequisitePoints}') LOOP
  coverage:=core.inspect_governance_coverage(e.tenant_id,e.run_id,stage,p->>'evidenceSha256');
  IF coverage->>'allowed' IS DISTINCT FROM 'true' THEN PERFORM core.fail_closed('permission_denied','earlier policy coverage missing or denied');END IF;
 END LOOP;
 PERFORM core.evaluate_execution_policies(e.execution_id,(p->>'generation')::integer,point,(p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'governanceFacts');
 coverage:=core.inspect_governance_coverage(e.tenant_id,e.run_id,point,p->>'inputSha256');
 IF coverage->>'allowed' IS DISTINCT FROM 'true' THEN PERFORM core.fail_closed('permission_denied','policy denied or incomplete');END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.tenant_id::text||(p->>'provider')||(p->>'credentialAccount')||(p->>'operation')||(p->>'actionKey'),1));
 SELECT action_id INTO id FROM core.actions WHERE tenant_id=e.tenant_id AND provider=p->>'provider' AND credential_account=p->>'credentialAccount' AND operation=p->>'operation' AND idempotency_key=p->>'actionKey';id:=COALESCE(id,gen_random_uuid());
 INSERT INTO core.governance_action_preparations VALUES(e.tenant_id,id,s.snapshot_id,e.run_id,core.require_sha256(p->>'inputSha256'),sha256(convert_to(core.rfc8785_jsonb(p->'governanceFacts'),'UTF8')),(p->>'evidenceArtifactId')::uuid) ON CONFLICT DO NOTHING;
 SELECT * INTO prep FROM core.governance_action_preparations WHERE tenant_id=e.tenant_id AND action_id=id;
 IF prep.snapshot_id IS DISTINCT FROM s.snapshot_id OR prep.run_id IS DISTINCT FROM e.run_id OR prep.input_sha256 IS DISTINCT FROM core.require_sha256(p->>'inputSha256') OR prep.facts_sha256 IS DISTINCT FROM sha256(convert_to(core.rfc8785_jsonb(p->'governanceFacts'),'UTF8')) THEN PERFORM core.fail_closed('idempotency_conflict','action governance immutable');END IF;
 result:=core.cmd_prepare_action(id,p->>'provider',p->>'credentialAccount',p->>'operation',p->>'actionKey',p->>'inputSha256',(p->>'caseId')::uuid,e.execution_id,(p->>'compensatesActionId')::uuid,(p->>'generation')::integer,p_key,p_hash,(p->>'inputArtifactId')::uuid,p->'inputAttachments');
 RETURN result||jsonb_build_object('governanceSnapshotId',s.snapshot_id);
END $$;

-- New private helpers cannot be called by application or queue credentials.
DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('module_legacy_registration','module_hook_call','module_mailbox_mapping','module_mailbox_settings','ensure_module_legacy_policy_bindings') LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator',f);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_put_agent_specialization(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
 v_installation uuid; v_previous core.agent_specializations; v_version core.agent_specialization_versions;
 v_schema name; v_result jsonb; v_contract jsonb; f jsonb; hook_registration jsonb; v_names text[]:='{}';
BEGIN
 PERFORM core.domain_assert_request(p,ARRAY['installationId','specializationKey','moduleKey','expectedVersion','extensionFields'],ARRAY['installationId','specializationKey','moduleKey','expectedVersion','extensionFields']);
 v_installation:=(p->>'installationId')::uuid;
 PERFORM core.require_specialization_admin(v_installation);
 v_result:=core.claim_idempotency(v_tenant,v_actor,'specializations.put',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 IF p->>'moduleKey' !~ '^[a-z][a-z0-9._-]{1,95}$' OR p->>'specializationKey' !~ '^[a-z][a-z0-9._-]{1,95}$'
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
 hook_registration:=core.module_legacy_registration(v_tenant,v_installation,'specialization',jsonb_build_object('legacyKey',p->>'moduleKey'));
 SELECT schema_name INTO v_schema FROM core.tenant_domain_schemas WHERE tenant_id=v_tenant;
 IF hook_registration IS NULL OR v_schema IS NULL THEN PERFORM core.fail_closed('capability_not_installed','installed specialization module'); END IF;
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
