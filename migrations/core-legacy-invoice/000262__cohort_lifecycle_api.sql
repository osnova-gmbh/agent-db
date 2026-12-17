-- Additive publication identity compatibility; do not rewrite prior migrations.
ALTER TABLE core.agent_definitions DROP CONSTRAINT agent_definitions_key_check;
ALTER TABLE core.agent_definitions ADD CONSTRAINT agent_definitions_key_check
  CHECK (stable_key = lower(btrim(stable_key)) AND
    (stable_key ~ '^[a-z][a-z0-9-]{1,62}$' OR
     stable_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'));

-- Match existing publication authority. Workers and tenant credentials do not
-- acquire owner-only transition privileges; only this fenced command is public.
CREATE FUNCTION core.cmd_transition_agent_cohort(
  p_tenant uuid, p_installation uuid, p_deployment uuid, p_transition text,
  p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_actor uuid := core.current_principal_id();
  v_command text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  PERFORM core.require_active_tenant(p_tenant);
  IF p_transition IS NULL OR p_transition NOT IN ('retain','retire') THEN
    PERFORM core.fail_closed('validation_failed','cohort transition');
  END IF;
  v_command := 'admin.cohorts.' || p_transition;
  v_result := core.claim_idempotency(
    p_tenant,v_actor,v_command,p_idempotency_key,p_request_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  -- Existing functions lock the exact tenant/cohort rows, serialize admission,
  -- preserve immutable version/digest pins, and reject unsafe unfinished work.
  IF p_transition='retain' THEN
    v_result := core.retain_agent_cohort(p_tenant,p_installation,p_deployment);
  ELSE
    v_result := core.retire_agent_cohort(p_tenant,p_installation,p_deployment);
  END IF;
  PERFORM core.finish_idempotency(
    p_tenant,v_actor,v_command,p_idempotency_key,200,v_result,'installation',p_installation);
  RETURN v_result;
END $$;
ALTER FUNCTION core.cmd_transition_agent_cohort(uuid,uuid,uuid,text,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_agent_cohort(uuid,uuid,uuid,text,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_agent_cohort(uuid,uuid,uuid,text,text,bytea)
  TO agentdb_api;

-- Additive API contract; preserve the current schema compatibility surface.
UPDATE core.component_versions SET version='4382a64c05fdd12f0e58288234d66a349d35e49641bc64cac486200dcd0e6c21', recorded_at=clock_timestamp() WHERE component='openapi';
