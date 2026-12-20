-- Only the request host resolves action identity and the complete binding set.
-- The public command accepts neither authority nor policy facts.
CREATE FUNCTION {{tenantSchema}}.protected_action_evaluate(ctx jsonb, p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  facts jsonb := nullif(current_setting('agentdb.protected_action',true),'')::jsonb;
  subject jsonb := facts->'subject';
  requirements jsonb := facts->'requirements';
  evaluations jsonb;
  observed timestamptz := clock_timestamp();
  decision uuid := gen_random_uuid();
BEGIN
  PERFORM core.require_module_context(ctx,'cogit.universal-policy','universal.policy.evaluate',ARRAY['fenced_worker']);
  IF subject->>'actionId' IS DISTINCT FROM p->>'actionId'
    OR subject->>'tenantId' IS DISTINCT FROM ctx->>'tenantId'
    OR subject->>'installationId' IS DISTINCT FROM ctx->>'installationId'
    OR facts->>'attemptId' IS DISTINCT FROM current_setting('agentdb.attempt_id',true)
    OR jsonb_typeof(requirements) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'permission_denied';
  END IF;
  -- This cohort supports only unconditional organization denials. Missing,
  -- unknown or excessive coverage must never become an empty allow.
  IF jsonb_array_length(requirements)>1000 OR EXISTS (
    SELECT FROM jsonb_array_elements(requirements) r
    WHERE r->>'scope' IS DISTINCT FROM 'organization'
      OR r->>'evaluatorKey' IS DISTINCT FROM 'deny.v1'
      OR r->>'evaluatorVersion' IS DISTINCT FROM '1'
  ) THEN RAISE EXCEPTION 'policy_denied'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'bindingId',r->'bindingId','policyVersionId',r->'policyVersionId',
    'evaluationId',gen_random_uuid(),'outcome','deny','evidenceId',NULL,
    'observedAt',observed,'expiresAt',NULL) ORDER BY r->>'bindingId'),'[]')
    INTO evaluations FROM jsonb_array_elements(requirements) r;
  RETURN jsonb_build_object(
    'contractVersion',p->>'contractVersion','operationId',facts->'operationId','decisionId',decision,
    'outcome',CASE WHEN evaluations='[]' THEN 'allow' ELSE 'deny' END,
    'applicability',CASE WHEN requirements='[]' THEN 'no_applicable_policy' ELSE 'policies' END,
    'subject',subject,'factsRevision',encode(sha256(convert_to(subject::text,'UTF8')),'hex'),
    'policySet',jsonb_build_object('revision',facts->'revision','requirements',requirements,
      'sha256',encode(sha256(convert_to(requirements::text,'UTF8')),'hex')),
    'evaluations',evaluations,'reviews','[]'::jsonb,'evaluatedAt',observed,'expiresAt',NULL);
END $$;
ALTER FUNCTION {{tenantSchema}}.protected_action_evaluate(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION {{tenantSchema}}.protected_action_evaluate(jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;
