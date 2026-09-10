-- WS3-T08/T10: authorized successor-lineage redrive and final Gate 3 surface.

CREATE FUNCTION core.cmd_redrive_dead_work(
  p_work_item_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
  v_replay jsonb;
  v_dead core.work_items%ROWTYPE;
  v_old_dispatch uuid;
  v_work_item_id uuid := gen_random_uuid();
  v_dispatch_id uuid := gen_random_uuid();
  v_created jsonb;
  v_result jsonb;
  v_redrive_event_id uuid := gen_random_uuid();
  v_task_reopened boolean := false;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'queue.redrive', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT work.* INTO v_dead
    FROM core.work_items work
   WHERE work.tenant_id = v_tenant
     AND work.work_item_id = p_work_item_id
     AND work.lifecycle = 'dead'
     AND NOT EXISTS (
       SELECT 1
         FROM core.work_items successor
        WHERE successor.tenant_id = work.tenant_id
          AND successor.supersedes_work_item_id = work.work_item_id
     )
   FOR UPDATE;
  IF v_dead.work_item_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dead work');
  END IF;
  IF v_dead.case_id IS NOT NULL THEN
    PERFORM core.require_case_participant(v_dead.case_id);
  END IF;
  IF v_dead.run_id IS NOT NULL THEN
    PERFORM core.require_run_permission(v_dead.run_id, 'run.cancel');
  END IF;
  IF v_dead.case_id IS NULL AND v_dead.run_id IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'redrive authority');
  END IF;
  IF v_dead.case_id IS NOT NULL THEN
    PERFORM core.lock_case_for_tenant(v_tenant, v_dead.case_id);
  END IF;
  SELECT dispatch.dispatch_id INTO v_old_dispatch
    FROM core.queue_dispatches dispatch
   WHERE dispatch.tenant_id = v_tenant
     AND dispatch.work_item_id = v_dead.work_item_id
   ORDER BY dispatch.created_at DESC, dispatch.dispatch_id DESC
   LIMIT 1;
  v_created := core.create_work_with_dispatch(
    v_tenant,
    v_work_item_id,
    v_dispatch_id,
    v_dead.parent_shape,
    v_dead.run_id,
    v_dead.case_id,
    v_dead.task_id,
    v_dead.pool_id,
    v_dead.generation + 1,
    v_dead.root_work_item_id,
    v_dead.work_item_id,
    v_old_dispatch,
    NULL,
    NULL,
    jsonb_build_object(
      'redriveOfWorkItemId', v_dead.work_item_id,
      'retryPolicyVersion', 1
    ),
    'dead'
  );
  IF v_dead.case_id IS NOT NULL THEN
    UPDATE core.attention_items
       SET lifecycle = 'resolved',
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_tenant
       AND attention_id = v_dead.work_item_id
       AND lifecycle = 'open';
    IF FOUND THEN
      PERFORM core.append_case_attributed_event(
        v_tenant, gen_random_uuid(), 'attention.resolved',
        jsonb_build_object(
          'attentionId', v_dead.work_item_id,
          'workItemId', v_dead.work_item_id,
          'resolution', 'redriven'
        ),
        v_dead.case_id, p_idempotency_key || ':attention',
        'work:redrive:attention:' || v_dead.work_item_id::text,
        v_redrive_event_id
      );
    END IF;
  END IF;
  IF v_dead.task_id IS NOT NULL THEN
    UPDATE core.tasks task
       SET lifecycle = 'in_progress',
           version = task.version + 1,
           updated_at = core.now()
     WHERE task.tenant_id = v_tenant
       AND task.task_id = v_dead.task_id
       AND task.lifecycle = 'failed'
       AND NOT EXISTS (
         SELECT 1
           FROM core.work_items leaf
          WHERE leaf.tenant_id = task.tenant_id
            AND leaf.task_id = task.task_id
            AND leaf.work_item_id <> v_work_item_id
            AND (
              leaf.lifecycle = 'dead'
              OR (
                leaf.lifecycle = 'settled'
                AND leaf.settlement_kind IN ('failed', 'cancelled')
              )
            )
            AND NOT EXISTS (
              SELECT 1
                FROM core.work_items successor
               WHERE successor.tenant_id = leaf.tenant_id
                 AND successor.supersedes_work_item_id = leaf.work_item_id
            )
       );
    v_task_reopened := FOUND;
    IF v_task_reopened THEN
      PERFORM core.append_task_attributed_event(
        v_tenant, gen_random_uuid(), 'task.transitioned',
        jsonb_build_object(
          'taskId', v_dead.task_id,
          'lifecycle', 'in_progress',
          'reason', 'work_redriven',
          'workItemId', v_work_item_id
        ),
        v_dead.task_id, v_dead.case_id,
        p_idempotency_key || ':task',
        'task:redrive:' || v_dead.task_id::text || ':' || v_work_item_id::text,
        v_redrive_event_id
      );
    END IF;
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, v_redrive_event_id, 'work.redriven',
    jsonb_build_object(
      'workItemId', v_work_item_id,
      'dispatchId', v_dispatch_id,
      'rootWorkItemId', v_dead.root_work_item_id,
      'supersedesWorkItemId', v_dead.work_item_id,
      'generation', v_dead.generation + 1,
      'retryPolicyVersion', 1
    ),
    v_dead.parent_shape, v_dead.run_id, v_dead.case_id, v_dead.task_id,
    NULL, p_idempotency_key,
    'work:redrive:' || v_dead.work_item_id::text,
    NULL
  );
  v_result := jsonb_build_object(
    'workItemId', v_work_item_id,
    'dispatchId', v_dispatch_id,
    'rootWorkItemId', v_dead.root_work_item_id,
    'supersedesWorkItemId', v_dead.work_item_id,
    'generation', v_dead.generation + 1,
    'lifecycle', 'queued',
    'taskReopened', v_task_reopened
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'queue.redrive', p_idempotency_key, 200,
    v_result, 'work', v_work_item_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_redrive_dead_work(uuid, text, bytea)
  TO agentdb_api;

CREATE OR REPLACE FUNCTION core.projection_reducer_accepts_event_v1(
  p_projection_key text,
  p_type_key text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT CASE p_projection_key
    WHEN 'case.lifecycle' THEN p_type_key = ANY (ARRAY[
      'case.created', 'case.transitioned', 'case.completed', 'case.cancelled',
      'case.cancellation.propagated', 'case.reopened', 'case.participant.added',
      'case.participant.removed', 'task.created', 'task.transitioned',
      'task.settled', 'task.unblocked', 'task.assigned', 'task.dependency.added',
      'wait.created', 'wait.satisfied', 'wait.expired', 'wait.cancelled',
      'timer.fired', 'attention.requested', 'attention.resolved',
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'work.parked', 'checkpoint.created', 'work.resumed', 'attempt.expired',
      'work.dead', 'work.redriven', 'signal.ingested',
      'context.manifest.created', 'context.snapshot.compiled',
      'intake.resolution.proposed', 'intake.resolved'
    ])
    WHEN 'task.lifecycle' THEN p_type_key = ANY (ARRAY[
      'task.created', 'task.transitioned', 'task.settled', 'task.unblocked',
      'task.assigned', 'task.dependency.added', 'wait.created', 'wait.satisfied',
      'wait.expired', 'wait.cancelled', 'timer.fired', 'query.accepted',
      'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'work.parked', 'checkpoint.created', 'work.resumed', 'attempt.expired',
      'work.dead', 'work.redriven', 'signal.ingested',
      'context.snapshot.compiled'
    ])
    WHEN 'run.lifecycle' THEN p_type_key = ANY (ARRAY[
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'run.cancelled', 'run.grant.created', 'run.grant.revoked', 'work.parked',
      'checkpoint.created', 'attempt.expired', 'work.dead', 'work.redriven',
      'signal.ingested', 'context.snapshot.compiled', 'intake.triage.admitted'
    ])
    ELSE false
  END;
$$;
ALTER FUNCTION core.projection_reducer_accepts_event_v1(text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_reducer_accepts_event_v1(text, text)
  FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000110__dead_work_redrive',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;

UPDATE core.component_versions
   SET version = '000110__dead_work_redrive',
       recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = '1e613211056a43c4bcecaed5d521487e51ba758b15ed9745ecbd75d4a9ab7464',
       recorded_at = now()
 WHERE component = 'openapi';
