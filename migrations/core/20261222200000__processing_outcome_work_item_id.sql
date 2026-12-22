-- Follow-up 3: core.processing_apply_outcome read core.work_attempts.item_id, but the attempt
-- table keys its queue row as work_item_id, so every processing settlement failed. The
-- function is replaced with that one column name changed; ownership and grants are kept.
-- Released files stay unchanged (append-only).
SET LOCAL check_function_bodies = off;
CREATE OR REPLACE FUNCTION core.processing_apply_outcome(a core.work_attempts, p_outcome text, p_reason text, p_artifact uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE q core.queue; art core.artifacts; next_state text; exhausted boolean;
BEGIN
  SELECT * INTO q FROM core.queue WHERE tenant_id = a.tenant_id AND item_id = a.work_item_id FOR UPDATE;
  IF q.item_id IS NULL OR q.kind <> 'intake' THEN PERFORM core.fail_closed('not_found', 'processing item'); END IF;
  IF q.state <> 'claimed' OR q.generation <> a.generation THEN
    PERFORM core.fail_closed('stale_attempt', 'processing attempt'); END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('completed', 'retry', 'review_required', 'paused')
     OR coalesce(char_length(p_reason), 0) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'processing outcome'); END IF;
  SELECT * INTO art FROM core.artifacts WHERE tenant_id = a.tenant_id AND artifact_id = p_artifact AND status = 'finalized';
  IF art.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'result artifact'); END IF;
  exhausted := p_outcome = 'retry' AND q.attempt_count >= q.max_attempts;
  next_state := CASE p_outcome WHEN 'completed' THEN 'done' WHEN 'paused' THEN 'parked'
    WHEN 'review_required' THEN 'held' ELSE CASE WHEN exhausted THEN 'dead' ELSE 'ready' END END;
  UPDATE core.work_attempts SET lifecycle = CASE WHEN p_outcome = 'completed' THEN 'completed'
        WHEN p_outcome = 'paused' THEN 'parked' ELSE 'failed' END,
      error_code = CASE WHEN p_outcome = 'completed' THEN NULL ELSE p_reason END, finished_at = clock_timestamp()
   WHERE tenant_id = a.tenant_id AND attempt_id = a.attempt_id;
  UPDATE core.queue SET state = next_state, generation = generation + CASE WHEN next_state = 'ready' THEN 1 ELSE 0 END,
      available_at = CASE WHEN next_state = 'ready'
        THEN clock_timestamp() + make_interval(secs => (payload->>'retryDelaySeconds')::integer) ELSE available_at END,
      attempt_count = attempt_count - CASE WHEN next_state = 'parked' AND attempt_count > 0 THEN 1 ELSE 0 END,
      hold_reason = CASE WHEN next_state = 'held' THEN p_reason END,
      dead_reason = CASE WHEN next_state = 'dead' THEN 'attempts_exhausted' END,
      dead_at = CASE WHEN next_state = 'dead' THEN clock_timestamp() END,
      payload = (payload - 'hold') || jsonb_build_object('reasonCode', p_reason, 'resultArtifactId', art.artifact_id)
        || CASE WHEN next_state = 'held' THEN jsonb_build_object('hold',
             jsonb_build_object('at', clock_timestamp())) ELSE '{}'::jsonb END, updated_at = clock_timestamp()
   WHERE tenant_id = q.tenant_id AND item_id = q.item_id RETURNING * INTO q;
  UPDATE core.runs SET lifecycle = CASE next_state WHEN 'done' THEN 'succeeded' WHEN 'ready' THEN 'queued'
        WHEN 'parked' THEN 'waiting' ELSE 'failed' END,
      finished_at = CASE WHEN next_state IN ('done', 'dead', 'held') THEN clock_timestamp() END,
      output = CASE WHEN next_state = 'done' THEN jsonb_build_object('artifactId', art.artifact_id,
        'sha256', encode(art.content_sha256, 'hex')) ELSE output END, version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = a.tenant_id AND run_id = a.run_id;
  PERFORM core.record_tenant_event(q.tenant_id, 'processing.outcome', core.processing_item_json(q)
    || jsonb_build_object('attemptId', a.attempt_id, 'outcome', p_outcome));
  IF next_state = 'dead' THEN
    PERFORM core.record_tenant_event(q.tenant_id, 'queue.dead_lettered', jsonb_build_object(
      'itemId', q.item_id, 'definitionId', q.definition_id, 'deadReason', q.dead_reason));
  END IF;
  RETURN core.processing_item_json(q);
END $$;
