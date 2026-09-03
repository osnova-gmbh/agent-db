-- SECURITY DEFINER attempt credential lookup for HTTP edge binding without tenant leakage.

CREATE FUNCTION core.verify_attempt_credential(
  p_worker_principal_id uuid,
  p_token_hex text,
  p_attempt_id uuid,
  p_execution_id uuid
)
RETURNS TABLE (attempt_id uuid, generation integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt_id uuid := p_attempt_id;
  v_token bytea;
  v_attempt core.work_attempts%ROWTYPE;
BEGIN
  IF p_token_hex IS NULL OR length(trim(p_token_hex)) <> 64 THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  BEGIN
    v_token := decode(trim(p_token_hex), 'hex');
  EXCEPTION WHEN OTHERS THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END;
  IF octet_length(v_token) <> 32 THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  IF v_attempt_id IS NULL AND p_execution_id IS NOT NULL THEN
    SELECT e.attempt_id INTO v_attempt_id
      FROM core.executions e
     WHERE e.execution_id = p_execution_id;
  END IF;
  IF v_attempt_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  SELECT * INTO v_attempt
    FROM core.work_attempts
   WHERE work_attempts.attempt_id = v_attempt_id;
  IF v_attempt.attempt_id IS NULL
     OR v_attempt.worker_principal_id IS DISTINCT FROM p_worker_principal_id
     OR v_attempt.lifecycle <> 'active'
     OR v_attempt.token_hash IS DISTINCT FROM v_token
     OR NOT EXISTS (
       SELECT 1 FROM core.work_items w
        WHERE w.tenant_id = v_attempt.tenant_id
          AND w.work_item_id = v_attempt.work_item_id
          AND w.current_attempt_id = v_attempt_id
     ) THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  attempt_id := v_attempt_id;
  generation := v_attempt.generation;
  RETURN NEXT;
END;
$$;
ALTER FUNCTION core.verify_attempt_credential(uuid, text, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.verify_attempt_credential(uuid, text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.verify_attempt_credential(uuid, text, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000066__attempt_credential_lookup',
       recorded_at = now()
 WHERE component = 'schema';

UPDATE core.component_versions
   SET version = 'd566560adaaf372256edabab67f5a89236781a06ce73ee395e6ff9effa6231dd',
       recorded_at = now()
 WHERE component = 'openapi';
