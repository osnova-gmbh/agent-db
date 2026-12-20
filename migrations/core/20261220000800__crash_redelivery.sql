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
  IF rt IS NOT NULL AND rt->>'original_work_id' IS DISTINCT FROM coalesce(item.root_work_item_id,item.work_item_id)::text THEN
    PERFORM core.fail_closed('invalid_transition','checkpoint lineage');
  END IF;
  IF rt->>'format'='cogit.runtime.continuation.v2' AND
    (jsonb_typeof(rt->'artifacts') IS DISTINCT FROM 'array' OR NOT rt ? 'index') THEN
    PERFORM core.fail_closed('invalid_transition','missing journal');
  END IF;
  IF rt ? 'index' AND NOT EXISTS (SELECT FROM core.artifacts ar
    WHERE ar.tenant_id=item.tenant_id AND ar.run_id=item.run_id AND ar.work_item_id=item.work_item_id
      AND ar.artifact_id::text=rt#>>'{index,id}' AND ar.status='finalized'
      AND ar.metadata->>'executionId'=cp.execution_id::text AND ar.media_type='application/json' AND ar.byte_size BETWEEN 1 AND 1048576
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

-- A retry reuses the work item. Do not let that widen the claim to every
-- upload from a failed execution. Keep parked parent reads pipeline-only.
CREATE OR REPLACE FUNCTION core.cmd_get_claim_artifact(p_attempt uuid, p_artifact uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT core.artifact_resource(ar)||jsonb_build_object('handle',ar.storage_handle) INTO result
    FROM core.work_attempts wa JOIN core.work_items i USING(tenant_id,work_item_id,run_id,generation)
    JOIN core.artifacts ar USING(tenant_id,run_id)
    LEFT JOIN core.executions e ON e.tenant_id=i.tenant_id AND e.run_id=i.run_id AND e.work_item_id=ar.work_item_id
      AND e.execution_id::text=ar.metadata->>'executionId'
    LEFT JOIN core.checkpoints cp ON cp.tenant_id=i.tenant_id AND cp.run_id=i.run_id AND cp.work_item_id=ar.work_item_id
      AND cp.checkpoint_id=(i.payload#>>'{resume,checkpointId}')::uuid AND cp.execution_id=e.execution_id
      AND cp.execution_id::text=i.payload#>>'{resume,priorExecutionId}' AND cp.attempt_id=e.attempt_id AND cp.generation=e.generation
    CROSS JOIN LATERAL (SELECT jsonb_build_object('id',ar.artifact_id,'size',ar.byte_size,'mime_type',ar.media_type,
      'metadata',jsonb_build_object('hash',encode(ar.content_sha256,'hex'))) AS ref) evidence
    WHERE wa.tenant_id=core.current_tenant_id() AND wa.attempt_id=p_attempt AND ar.artifact_id=p_artifact
      AND ar.status='finalized' AND wa.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,wa.worker_id)
      AND ((ar.work_item_id=i.work_item_id AND (e.attempt_id=wa.attempt_id OR
        ar.artifact_id::text IN (i.payload#>>'{input,artifactId}',i.payload#>>'{context,snapshot,artifactId}')))
        OR (ar.work_item_id=i.parent_work_item_id AND EXISTS (SELECT FROM jsonb_path_query(cp.state,
          'strict $.runtime.pipelines.*.steps.* ? (@.phase == "completed").result','{}',true) step WHERE step @> ref))
        OR (ar.work_item_id=i.work_item_id AND e.status='failed' AND e.generation<wa.generation AND (
          cp.state#>'{runtime,index}' @> ref OR (cp.state#>>'{runtime,format}'='cogit.runtime.continuation.v2' AND ar.media_type='application/json' AND
            cp.state#>'{runtime,artifacts}' @> jsonb_build_array(jsonb_build_array(ar.artifact_id,encode(ar.content_sha256,'hex'),ar.byte_size)))
          OR (NOT (cp.state->'runtime' ? 'index') AND EXISTS (SELECT FROM unnest(ARRAY['model_slots.*.response','pipelines.*.steps.*.result','loops.*.initial',
            'loops.*.snapshot','loop_tools.*.request','loop_tools.*.result']) path,
            LATERAL jsonb_path_query(cp.state,('strict $.runtime.'||path)::jsonpath,'{}',true) obj WHERE obj @> ref)))));
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','claim artifact'); END IF;
  RETURN result;
END $$;
