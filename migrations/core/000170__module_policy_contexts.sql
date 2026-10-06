ALTER TABLE core.policy_versions DROP CONSTRAINT policy_versions_enforcement_point_check;
ALTER TABLE core.policy_versions ADD CONSTRAINT policy_versions_enforcement_point_check CHECK(enforcement_point ~ '^[a-z][a-z0-9._-]{1,95}$');
ALTER TABLE core.policy_versions ADD COLUMN module_key text,ADD COLUMN module_version text,ADD COLUMN evaluator_export text,ADD COLUMN evaluator_export_version text;
ALTER TABLE core.policy_versions ADD FOREIGN KEY(module_key,module_version,evaluator_export) REFERENCES core.module_exports(module_key,version,export_key);
ALTER TABLE core.policy_bindings ALTER COLUMN installation_id DROP NOT NULL;
ALTER TABLE core.policy_bindings ADD COLUMN scope_kind text NOT NULL DEFAULT 'installation' CHECK(scope_kind IN('installation','tenant_module')),ADD COLUMN module_key text;
ALTER TABLE core.policy_bindings ADD CHECK((scope_kind='installation' AND installation_id IS NOT NULL) OR (scope_kind='tenant_module' AND installation_id IS NULL AND module_key IS NOT NULL));
CREATE UNIQUE INDEX policy_bindings_tenant_module_uidx ON core.policy_bindings(tenant_id,module_key,policy_id) WHERE scope_kind='tenant_module';
ALTER TABLE core.policy_evaluations ALTER COLUMN snapshot_id DROP NOT NULL,ALTER COLUMN run_id DROP NOT NULL,ALTER COLUMN execution_id DROP NOT NULL,
 ALTER COLUMN input_artifact_id DROP NOT NULL,ALTER COLUMN evidence_artifact_id DROP NOT NULL,ALTER COLUMN evidence_sha256 DROP NOT NULL,
 ALTER COLUMN binding_id DROP NOT NULL,ALTER COLUMN binding_version DROP NOT NULL,ALTER COLUMN policy_version_id DROP NOT NULL;
ALTER TABLE core.policy_evaluations ADD COLUMN invocation_id uuid,ADD COLUMN module_key text,ADD COLUMN module_version text,ADD COLUMN evaluator_export_version text;
ALTER TABLE core.policy_evaluations ADD CONSTRAINT policy_evaluations_invocation_fk FOREIGN KEY(tenant_id,invocation_id) REFERENCES core.module_command_invocations(tenant_id,invocation_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE core.policy_evaluations ADD CHECK((invocation_id IS NOT NULL AND execution_id IS NULL AND run_id IS NULL AND snapshot_id IS NULL) OR (invocation_id IS NULL AND execution_id IS NOT NULL AND run_id IS NOT NULL));
CREATE FUNCTION core.module_policy_coverage(ctx jsonb,p_input jsonb,p_invocation uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE m core.module_versions; e core.module_exports; p jsonb; pv core.policy_versions; b core.policy_bindings;
 eval core.module_exports; schema_name name; decision jsonb; report jsonb:='[]'; required text[]; policies jsonb; p_hash bytea; pinned jsonb; bv core.policy_binding_versions;
BEGIN
 SELECT * INTO m FROM core.module_versions WHERE module_key=ctx->>'moduleKey' AND version=ctx->>'moduleVersion';
 SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND version=m.version AND export_key=ctx->>'exportKey';
 SELECT s.schema_name INTO schema_name FROM core.tenant_domain_schemas s WHERE tenant_id=(ctx->>'tenantId')::uuid;
 required:=ARRAY(SELECT jsonb_array_elements_text(e.registration->'requiredPolicies'));
 IF EXISTS(SELECT 1 FROM unnest(required) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(m.manifest->'policies') x WHERE x->>'key'=k AND x->'enforcementPoints' ? e.export_key)) THEN PERFORM core.fail_closed('policy_denied','missing policy registration'); END IF;
 policies:=m.manifest->'policies';
 FOR p IN SELECT value FROM jsonb_array_elements(policies) x WHERE x->'enforcementPoints' ? e.export_key LOOP
  SELECT v.* INTO pv FROM core.policy_versions v JOIN core.policies q ON q.tenant_id=v.tenant_id AND q.policy_id=v.policy_id
   WHERE v.tenant_id=(ctx->>'tenantId')::uuid AND q.policy_key=p->>'key' AND v.module_key=m.module_key AND v.module_version=m.version AND v.enforcement_point=p#>>'{enforcementPoints,0}';
  SELECT * INTO b FROM core.policy_bindings WHERE tenant_id=pv.tenant_id AND policy_id=pv.policy_id AND policy_version_id=pv.policy_version_id AND
   ((ctx->>'callerKind'='tenant_client' AND scope_kind='tenant_module' AND module_key=m.module_key) OR (ctx->>'callerKind'='fenced_worker' AND scope_kind='installation' AND installation_id=(ctx->>'installationId')::uuid));
  IF ctx->>'callerKind'='fenced_worker' THEN
   SELECT x INTO pinned FROM core.run_module_dependencies d CROSS JOIN LATERAL jsonb_array_elements(d.policies) x WHERE d.tenant_id=(ctx->>'tenantId')::uuid AND d.run_id=(ctx->>'runId')::uuid AND d.module_key=m.module_key AND x->>'policyVersionId'=pv.policy_version_id::text;
   SELECT * INTO bv FROM core.policy_binding_versions WHERE tenant_id=pv.tenant_id AND binding_id=(pinned->>'bindingId')::uuid AND version=(pinned->>'bindingVersion')::bigint AND policy_version_id=pv.policy_version_id;
   SELECT * INTO b FROM core.policy_bindings WHERE tenant_id=bv.tenant_id AND binding_id=bv.binding_id;
   b.version:=bv.version;b.policy_version_id:=bv.policy_version_id;b.active:=bv.active;b.required:=bv.required;
  END IF;
  SELECT * INTO eval FROM core.module_exports WHERE module_key=m.module_key AND version=m.version AND export_key=p->>'evaluator' AND kind='evaluator';
  decision:=jsonb_build_object('outcome','deny','reason','required_policy_coverage_missing');
  IF pv.policy_version_id IS NOT NULL AND b.binding_id IS NOT NULL AND b.active AND (b.required OR NOT (p->>'mandatory')::boolean AND NOT p->>'key'=ANY(required)) AND eval.export_key IS NOT NULL THEN
   BEGIN
    PERFORM core.assert_module_value(p->'factsSchema',p_input);
    decision:=core.module_invoke_internal(ctx,eval.export_key,jsonb_build_object('parameters',pv.parameters,'facts',p_input));
    PERFORM core.assert_module_value(eval.registration->'outputSchema',decision);
    IF jsonb_typeof(decision) IS DISTINCT FROM 'object' OR jsonb_typeof(decision->'outcome') IS DISTINCT FROM 'string' OR decision->>'outcome' IS NULL OR decision->>'outcome' NOT IN('allow','deny','inapplicable') OR jsonb_typeof(decision->'reason') IS DISTINCT FROM 'string' OR length(decision->>'reason') NOT BETWEEN 1 AND 256 OR decision->>'outcome'='inapplicable' AND (jsonb_typeof(decision->'applicability') IS DISTINCT FROM 'string' OR length(decision->>'applicability') NOT BETWEEN 1 AND 256) THEN decision:=jsonb_build_object('outcome','deny','reason','invalid_policy_evaluation'); END IF;
   EXCEPTION WHEN OTHERS THEN decision:=jsonb_build_object('outcome','deny','reason','invalid_policy_evaluation'); END;
  END IF;
  p_hash:=sha256(convert_to(core.rfc8785_jsonb(p_input),'UTF8'));
  INSERT INTO core.policy_evaluations(tenant_id,snapshot_id,run_id,execution_id,binding_id,binding_version,policy_version_id,enforcement_point,input_sha256,facts_sha256,evaluator_key,evaluator_version,outcome,reason_code,actor_principal_id,invocation_id,module_key,module_version,evaluator_export_version)
  VALUES((ctx->>'tenantId')::uuid,NULL,(ctx->>'runId')::uuid,(ctx->>'executionId')::uuid,b.binding_id,b.version,pv.policy_version_id,e.export_key,p_hash,p_hash,COALESCE(eval.export_key,p->>'evaluator'),1,
   CASE decision->>'outcome' WHEN 'allow' THEN 'allowed' WHEN 'deny' THEN 'denied' ELSE 'not_applicable' END,decision->>'reason',core.current_principal_id(),p_invocation,m.module_key,m.version,COALESCE(eval.export_version,p->>'version'));
  report:=report||jsonb_build_array(jsonb_build_object('policyKey',p->>'key','policyVersionId',pv.policy_version_id,'bindingId',b.binding_id,'bindingVersion',b.version,'outcome',decision->>'outcome','reason',decision->>'reason','applicability',decision->'applicability'));
 END LOOP;
 RETURN report;
END $$;
ALTER FUNCTION core.module_policy_coverage(jsonb,jsonb,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_policy_coverage(jsonb,jsonb,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;
