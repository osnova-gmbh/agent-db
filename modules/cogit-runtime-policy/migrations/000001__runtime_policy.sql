-- Core owns policy versions, admitted pins, evaluation history and grants.
CREATE FUNCTION {{tenantSchema}}.runtime_policy_evaluate(ctx jsonb,p jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE fact jsonb:=p#>'{facts,checkpoint}'; principal uuid;
 reason text:='runtime_policy_allowed'; requirement jsonb; denied boolean:=false;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.runtime-policy','runtime.checkpoint',ARRAY['fenced_worker']);
 SELECT agent_principal_id INTO principal FROM core.agent_installations
 WHERE tenant_id=(ctx->>'tenantId')::uuid AND installation_id=(ctx->>'installationId')::uuid AND status='active';
 IF fact->>'inputSha256' !~ '^[0-9a-f]{64}$' OR fact->>'manifestSha256' !~ '^[0-9a-f]{64}$'
 OR fact#>>'{operation,descriptorSha256}' !~ '^[0-9a-f]{64}$'
 OR fact->>'phase' IN('pre_run','pre_tool') AND fact->>'effectState'<>'not_started'
 OR fact->>'phase' IN('post_run','post_tool') AND fact->>'effectState'='not_started'
 THEN denied:=true;reason:='invalid_checkpoint'; END IF;
 IF EXISTS(SELECT 1 FROM core.run_module_dependencies d CROSS JOIN LATERAL jsonb_array_elements(d.policies) pin
 JOIN core.policy_bindings b ON b.tenant_id=d.tenant_id AND b.binding_id=(pin->>'bindingId')::uuid
 WHERE d.tenant_id=(ctx->>'tenantId')::uuid AND d.run_id=(ctx->>'runId')::uuid
 AND d.module_key='cogit.runtime-policy' AND NOT b.active)
 THEN denied:=true;reason:='policy_binding_revoked'; END IF;
 FOR requirement IN SELECT value FROM jsonb_array_elements(fact#>'{operation,requiredCapabilities}') LOOP
  IF NOT (CASE WHEN requirement->>'moduleScope' IS NULL
   THEN core.module_has_capability((ctx->>'tenantId')::uuid,principal,requirement->>'name')
   ELSE core.module_has_capability((ctx->>'tenantId')::uuid,principal,requirement->>'moduleScope',requirement->>'name') END)
  THEN denied:=true;reason:='required_capability_revoked'; END IF;
 END LOOP;
 IF p#>'{parameters,deniedOperations}' ? (fact#>>'{operation,name}')
 THEN denied:=true;reason:='operation_denied'; END IF;
 IF NOT p#>'{parameters,allowedRisks}' ? (fact#>>'{operation,risk}')
 AND NOT p#>'{parameters,approvalRisks}' ? (fact#>>'{operation,risk}')
 THEN denied:=true;reason:='risk_denied'; END IF;
 IF NOT denied AND fact->>'phase' IN('pre_run','pre_tool')
 AND (p#>'{parameters,approvalRisks}' ? (fact#>>'{operation,risk}') OR fact#>>'{operation,requiresApproval}'='true')
 THEN reason:='requires_approval'; END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN denied THEN 'deny' ELSE 'allow' END,'reason',reason);
END $$;
ALTER FUNCTION {{tenantSchema}}.runtime_policy_evaluate(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.runtime_policy_evaluate(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION {{tenantSchema}}.runtime_policy_checkpoint(ctx jsonb,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE refs jsonb; principal uuid; approval boolean; commitment bytea;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.runtime-policy','runtime.checkpoint',ARRAY['fenced_worker']);
 PERFORM (p->>'requestId')::uuid;
 commitment:=sha256(convert_to(core.rfc8785_jsonb(p),'UTF8'));
 SELECT jsonb_agg(jsonb_build_object('policyVersionId',policy_version_id,'bindingId',binding_id,
  'bindingVersion',binding_version,'evaluationId',evaluation_id,'outcome',outcome,'reasonCode',reason_code)
  ORDER BY evaluation_id),bool_or(reason_code='requires_approval') INTO refs,approval
 FROM core.policy_evaluations WHERE tenant_id=(ctx->>'tenantId')::uuid
 AND execution_id=(ctx->>'executionId')::uuid AND module_key='cogit.runtime-policy'
 AND module_version=ctx->>'moduleVersion' AND enforcement_point='checkpoint.evaluate' AND input_sha256=commitment;
 IF refs IS NULL OR jsonb_array_length(refs)<>1 OR EXISTS(SELECT 1 FROM jsonb_array_elements(refs) x WHERE x->>'outcome'<>'allowed')
 THEN PERFORM core.fail_closed('policy_denied','runtime checkpoint coverage'); END IF;
 SELECT agent_principal_id INTO principal FROM core.agent_installations
 WHERE tenant_id=(ctx->>'tenantId')::uuid AND installation_id=(ctx->>'installationId')::uuid AND status='active';
 RETURN jsonb_build_object('decisionId',p->>'requestId','effect',CASE WHEN approval THEN 'require_approval' ELSE 'allow' END,
  'subject',jsonb_build_object('tenantId',ctx->>'tenantId','principalId',principal,'installationId',ctx->>'installationId',
   'runId',ctx->>'runId','executionId',ctx->>'executionId','attemptId',ctx->>'attemptId','generation',ctx->'generation'),
  'checkpointSha256',encode(sha256(convert_to(core.rfc8785_jsonb(p->'checkpoint'),'UTF8')),'hex'),
  'policyRefs',refs,'reasonCode',CASE WHEN approval THEN 'requires_approval' ELSE 'runtime_policy_allowed' END);
END $$;
ALTER FUNCTION {{tenantSchema}}.runtime_policy_checkpoint(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.runtime_policy_checkpoint(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;
