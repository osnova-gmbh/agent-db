-- pg-boss retry transitions must satisfy the ProcessingItemResource HTTP contract.
-- Keep the generic worker failure response and all queue authority checks unchanged.
CREATE FUNCTION core.queue_fail_processing_attempt(
  p_attempt uuid,p_generation integer,p_token text,p_reason text,p_artifact uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_processing core.processing_items;
BEGIN
  IF p_artifact IS NULL THEN
    PERFORM core.fail_closed('validation_failed','processing evidence required');
  END IF;
  PERFORM core.queue_fail_attempt(p_attempt,p_generation,p_token,p_reason,p_artifact);
  SELECT processing.* INTO v_processing FROM core.processing_items processing
    JOIN core.work_attempts attempt ON attempt.tenant_id=processing.tenant_id
      AND attempt.work_item_id=processing.work_item_id
   WHERE attempt.attempt_id=p_attempt;
  IF v_processing.processing_id IS NULL THEN
    PERFORM core.fail_closed('invalid_transition','managed processing attempt required');
  END IF;
  RETURN core.processing_item_json(v_processing);
END; $$;
ALTER FUNCTION core.queue_fail_processing_attempt(uuid,integer,text,text,uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fail_processing_attempt(uuid,integer,text,text,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.queue_fail_processing_attempt(uuid,integer,text,text,uuid)
  TO agentdb_queue_api;

-- The published schema-194 API contract is unchanged; this enforces its existing response.
