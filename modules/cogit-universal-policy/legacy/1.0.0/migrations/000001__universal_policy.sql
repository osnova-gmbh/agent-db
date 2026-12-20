-- This versioned module resolves the authoritative complete set; callers never choose policy refs.
CREATE FUNCTION {{tenantSchema}}.universal_policy_evaluate(ctx jsonb,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a core.actions;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.universal-policy','universal.policy.evaluate',ARRAY['tenant_client','fenced_worker']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' THEN PERFORM core.fail_closed('validation_failed','universal policy contract');END IF;
 SELECT * INTO a FROM core.actions WHERE tenant_id=(ctx->>'tenantId')::uuid AND action_id=(p->>'actionId')::uuid FOR SHARE;
 IF a.action_id IS NULL THEN PERFORM core.fail_closed('not_found','action');END IF;
 IF ctx->>'callerKind'='fenced_worker' THEN
  IF a.execution_id IS DISTINCT FROM (ctx->>'executionId')::uuid THEN PERFORM core.fail_closed('permission_denied','action execution subject');END IF;
 ELSE PERFORM core.require_action_access(a.action_id);END IF;
 RETURN core.evaluate_universal_policy_action(a);
END $$;
ALTER FUNCTION {{tenantSchema}}.universal_policy_evaluate(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.universal_policy_evaluate(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;
