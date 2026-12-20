-- queue_claim_delivery holds the job's item and attempt locks. Capture the
-- checkpoint before the execution is fenced, in the same broker transaction.
CREATE FUNCTION core.capture_expired_checkpoint() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  item core.work_items;
  cp core.checkpoints;
  body bytea;
  rt jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO item FROM core.work_items WHERE tenant_id=OLD.tenant_id AND run_id=OLD.run_id
    AND work_item_id=OLD.work_item_id AND generation=OLD.generation AND lifecycle='claimed'
    AND job_id IS NOT NULL AND OLD.lease_expires_at<=clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','expired delivery'); END IF;
  IF EXISTS (SELECT FROM core.waits w WHERE w.tenant_id=item.tenant_id AND w.status='waiting'
    AND (w.run_id=item.run_id OR w.case_id=item.case_id OR w.task_id=item.task_id)) THEN
    PERFORM core.fail_closed('invalid_transition','pending wait');
  END IF;
  -- Select before validating. Never fall back to an older checkpoint.
  SELECT * INTO cp FROM core.checkpoints WHERE tenant_id=OLD.tenant_id AND attempt_id=OLD.attempt_id
    ORDER BY created_at DESC,checkpoint_id DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT convert_to(cp.state::text,'UTF8') INTO body FROM core.executions e
    WHERE e.tenant_id=item.tenant_id AND e.run_id=item.run_id AND e.work_item_id=item.work_item_id
      AND e.attempt_id=OLD.attempt_id AND e.generation=item.generation AND e.status='running'
      AND e.execution_id=cp.execution_id AND e.run_id=cp.run_id AND e.work_item_id=cp.work_item_id
      AND e.generation=cp.generation FOR UPDATE;
  rt := cp.state->'runtime';
  IF body IS NULL OR octet_length(body)>65536 OR sha256(body)<>cp.state_sha256 OR cp.format_version<>2
    OR NOT cp.state @> '{"format":"agentdb.checkpoint.v2","resumeFormat":"agentdb.checkpoint.v2"}'
    OR cp.state->'pendingWaits' IS DISTINCT FROM '[]'::jsonb
    OR (rt IS NOT NULL AND NOT rt @> jsonb_build_object('execution_id',cp.execution_id,
      'identity',jsonb_build_object('tenant_id',item.tenant_id,'run_id',item.run_id))) THEN
    PERFORM core.fail_closed('invalid_transition','unverified crash checkpoint');
  END IF;
  IF rt ? 'index' AND NOT EXISTS (SELECT FROM core.artifacts ar
    WHERE ar.tenant_id=item.tenant_id AND ar.run_id=item.run_id AND ar.work_item_id=item.work_item_id
      AND ar.artifact_id=(rt#>>'{index,id}')::uuid AND ar.status='finalized'
      AND ar.metadata->>'executionId'=cp.execution_id::text AND ar.media_type='application/json'
      AND rt->'index' @> jsonb_build_object('size',ar.byte_size,'mime_type',ar.media_type,
        'metadata',jsonb_build_object('hash',encode(ar.content_sha256,'hex')))) THEN
    PERFORM core.fail_closed('not_found','checkpoint journal');
  END IF;
  UPDATE core.work_items SET payload=payload||jsonb_build_object('resume',jsonb_build_object(
    'checkpointId',cp.checkpoint_id,'artifactId',cp.checkpoint_id,'priorExecutionId',cp.execution_id,
    'checkpointFormat','agentdb.checkpoint.v2','sha256',encode(cp.state_sha256,'hex'),
    'byteLength',octet_length(body),'mediaType','application/json','classification','internal',
    'classificationRegistryVersion',1,'delivery',jsonb_build_object('inlineUtf8',cp.state::text)))
    WHERE tenant_id=item.tenant_id AND work_item_id=item.work_item_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION core.capture_expired_checkpoint() FROM PUBLIC;
CREATE TRIGGER capture_expired_checkpoint BEFORE UPDATE OF lifecycle ON core.work_attempts
  FOR EACH ROW WHEN (OLD.lifecycle='active' AND NEW.lifecycle='expired')
  EXECUTE FUNCTION core.capture_expired_checkpoint();
