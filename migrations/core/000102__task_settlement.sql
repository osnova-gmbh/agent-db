-- WS3-T06: deterministic policy-v1 task settlement from current work-lineage leaves.

INSERT INTO core.event_types (type_key, display_name)
VALUES ('task.settled', 'Task settled')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES (
  'task.settled',
  1,
  '{"version":1,"typeKey":"task.settled","policyVersion":1}'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE FUNCTION core.lock_case_for_tenant(p_tenant_id uuid, p_case_id uuid)
RETURNS core.cases
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_case core.cases%ROWTYPE;
BEGIN
  SELECT * INTO v_case
    FROM core.cases
   WHERE tenant_id = p_tenant_id
     AND case_id = p_case_id
   FOR UPDATE;
  IF v_case.case_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;
  RETURN v_case;
END;
$$;
ALTER FUNCTION core.lock_case_for_tenant(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_case_for_tenant(uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.evaluate_task_dependencies(
  p_tenant_id uuid,
  p_task_id uuid,
  p_lifecycle text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  -- WS3-T07 replaces this dependency hook in the next migration.
  RETURN;
END;
$$;
ALTER FUNCTION core.evaluate_task_dependencies(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_task_dependencies(uuid, uuid, text)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.evaluate_task_settlement_v1(
  p_tenant_id uuid,
  p_task_id uuid,
  p_trigger_work_item_id uuid,
  p_causation_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_task core.tasks%ROWTYPE;
  v_root_count integer;
  v_leaf_count integer;
  v_has_failure boolean;
  v_all_succeeded boolean;
  v_leaf_outcomes jsonb;
  v_next text;
  v_event_id uuid;
BEGIN
  SELECT * INTO v_task
    FROM core.tasks
   WHERE tenant_id = p_tenant_id
     AND task_id = p_task_id;
  IF v_task.task_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  PERFORM core.lock_case_for_tenant(p_tenant_id, v_task.case_id);
  SELECT * INTO v_task
    FROM core.tasks
   WHERE tenant_id = p_tenant_id
     AND task_id = p_task_id
   FOR UPDATE;
  IF v_task.lifecycle IN ('completed', 'failed', 'cancelled') THEN
    RETURN jsonb_build_object(
      'evaluated', true,
      'changed', false,
      'lifecycle', v_task.lifecycle
    );
  END IF;

  SELECT count(DISTINCT root_work_item_id)::integer
    INTO v_root_count
    FROM core.work_items
   WHERE tenant_id = p_tenant_id
     AND task_id = p_task_id;
  IF v_root_count = 0 THEN
    RETURN jsonb_build_object(
      'evaluated', false,
      'changed', false,
      'reason', 'no_linked_work'
    );
  END IF;

  SELECT
    count(*)::integer,
    COALESCE(bool_or(
      w.lifecycle = 'dead'
      OR (
        w.lifecycle = 'settled'
        AND w.settlement_kind IN ('failed', 'cancelled')
      )
    ), false),
    COALESCE(bool_and(
      w.lifecycle = 'settled'
      AND w.settlement_kind = 'succeeded'
    ), false),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'rootWorkItemId', w.root_work_item_id,
          'workItemId', w.work_item_id,
          'lifecycle', w.lifecycle,
          'settlementKind', w.settlement_kind
        )
        ORDER BY w.root_work_item_id
      ),
      '[]'::jsonb
    )
    INTO v_leaf_count, v_has_failure, v_all_succeeded, v_leaf_outcomes
    FROM core.work_items w
   WHERE w.tenant_id = p_tenant_id
     AND w.task_id = p_task_id
     AND NOT EXISTS (
       SELECT 1
         FROM core.work_items successor
        WHERE successor.tenant_id = w.tenant_id
          AND successor.supersedes_work_item_id = w.work_item_id
     );
  IF v_leaf_count IS DISTINCT FROM v_root_count THEN
    PERFORM core.fail_closed('validation_failed', 'work lineage leaves');
  END IF;

  IF v_has_failure THEN
    v_next := 'failed';
  ELSIF v_all_succeeded AND v_task.lifecycle IN ('ready', 'in_progress', 'waiting') THEN
    -- "ready" supports template-started work materialized before a worker claim;
    -- ordinary work-linked tasks settle from in_progress or waiting.
    v_next := 'completed';
  ELSE
    RETURN jsonb_build_object(
      'evaluated', true,
      'changed', false,
      'lifecycle', v_task.lifecycle,
      'rootCount', v_root_count,
      'leafOutcomes', v_leaf_outcomes
    );
  END IF;

  UPDATE core.tasks
     SET lifecycle = v_next,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = p_tenant_id
     AND task_id = p_task_id
     AND lifecycle = v_task.lifecycle
   RETURNING * INTO v_task;
  IF v_task.task_id IS NULL THEN
    PERFORM core.fail_closed('version_conflict', 'task settlement');
  END IF;

  v_event_id := gen_random_uuid();
  PERFORM core.append_task_attributed_event(
    p_tenant_id,
    v_event_id,
    'task.settled',
    jsonb_build_object(
      'taskId', p_task_id,
      'caseId', v_task.case_id,
      'lifecycle', v_next,
      'policyVersion', 1,
      'triggerWorkItemId', p_trigger_work_item_id,
      'rootCount', v_root_count,
      'leafOutcomes', v_leaf_outcomes
    ),
    p_task_id,
    v_task.case_id,
    NULL,
    'task:settled:' || p_task_id::text,
    p_causation_event_id
  );
  PERFORM core.evaluate_task_dependencies(p_tenant_id, p_task_id, v_next);
  RETURN jsonb_build_object(
    'evaluated', true,
    'changed', true,
    'lifecycle', v_next,
    'eventId', v_event_id,
    'rootCount', v_root_count,
    'leafOutcomes', v_leaf_outcomes
  );
END;
$$;
ALTER FUNCTION core.evaluate_task_settlement_v1(uuid, uuid, uuid, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_task_settlement_v1(uuid, uuid, uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_complete_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_result_sha256 text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_tenant uuid;
  v_case_id uuid;
  v_art_id uuid;
  v_digest bytea;
  v_result jsonb;
  v_subject uuid;
  v_settled_event uuid := gen_random_uuid();
  v_execution_id uuid;
BEGIN
  v_replay := core.claim_idempotency(
    NULL, v_worker, 'worker.complete', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT a.tenant_id, w.case_id INTO v_tenant, v_case_id
    FROM core.work_attempts a
    JOIN core.work_items w
      ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
   WHERE a.attempt_id = p_attempt_id;
  IF v_case_id IS NOT NULL THEN
    PERFORM core.lock_case_for_tenant(v_tenant, v_case_id);
  END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id
     AND work_item_id = v_attempt.work_item_id
   FOR UPDATE;
  v_execution_id := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
  v_digest := core.require_sha256(p_result_sha256);
  v_art_id := core.lock_finalized_artifact(v_attempt.tenant_id, NULL, v_digest);
  v_subject := COALESCE(v_work.run_id, v_work.case_id);
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art_id, v_subject, 'result');
  END IF;
  UPDATE core.work_attempts
     SET lifecycle = 'succeeded',
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id
     AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'settled',
         settlement_kind = 'succeeded',
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id
     AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches
     SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id
     AND dispatch_id = v_attempt.dispatch_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'succeeded',
           result_artifact_id = v_art_id,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id
       AND run_id = v_work.run_id;
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id,
    v_settled_event,
    'work.settled',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', v_work.work_item_id,
      'dispatchId', v_attempt.dispatch_id,
      'attemptId', p_attempt_id,
      'settlementKind', 'succeeded',
      'resultArtifactId', v_art_id,
      'executionId', v_execution_id
    )),
    v_work.parent_shape,
    v_work.run_id,
    v_work.case_id,
    v_work.task_id,
    v_execution_id,
    p_idempotency_key,
    NULL,
    NULL
  );
  IF v_work.run_id IS NOT NULL THEN
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id,
      gen_random_uuid(),
      'run.succeeded',
      jsonb_strip_nulls(jsonb_build_object(
        'runId', v_work.run_id,
        'workItemId', v_work.work_item_id,
        'attemptId', p_attempt_id,
        'executionId', v_execution_id
      )),
      v_work.parent_shape,
      v_work.run_id,
      v_work.case_id,
      v_work.task_id,
      v_execution_id,
      p_idempotency_key || ':run',
      NULL,
      v_settled_event
    );
  END IF;
  IF v_work.task_id IS NOT NULL THEN
    PERFORM core.evaluate_task_settlement_v1(
      v_attempt.tenant_id, v_work.task_id, v_work.work_item_id, v_settled_event
    );
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id,
    'runId', v_work.run_id,
    'resultArtifactId', v_art_id,
    'lifecycle', 'succeeded',
    'settlementKind', 'succeeded',
    'rootWorkItemId', v_work.root_work_item_id,
    'jobId', core.queue_job_id(v_attempt.dispatch_id)
  );
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.complete', p_idempotency_key, 200,
    v_result, 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_fail_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_tenant uuid;
  v_case_id uuid;
  v_result jsonb;
  v_settled_event uuid := gen_random_uuid();
  v_execution_id uuid;
BEGIN
  v_replay := core.claim_idempotency(
    NULL, v_worker, 'worker.fail', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT a.tenant_id, w.case_id INTO v_tenant, v_case_id
    FROM core.work_attempts a
    JOIN core.work_items w
      ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
   WHERE a.attempt_id = p_attempt_id;
  IF v_case_id IS NOT NULL THEN
    PERFORM core.lock_case_for_tenant(v_tenant, v_case_id);
  END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id
     AND work_item_id = v_attempt.work_item_id
   FOR UPDATE;
  v_execution_id := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
  UPDATE core.work_attempts
     SET lifecycle = 'failed',
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id
     AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'settled',
         settlement_kind = 'failed',
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id
     AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches
     SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id
     AND dispatch_id = v_attempt.dispatch_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'failed',
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id
       AND run_id = v_work.run_id;
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id,
    v_settled_event,
    'work.settled',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', v_work.work_item_id,
      'dispatchId', v_attempt.dispatch_id,
      'attemptId', p_attempt_id,
      'settlementKind', 'failed',
      'executionId', v_execution_id
    )),
    v_work.parent_shape,
    v_work.run_id,
    v_work.case_id,
    v_work.task_id,
    v_execution_id,
    p_idempotency_key,
    NULL,
    NULL
  );
  IF v_work.run_id IS NOT NULL THEN
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id,
      gen_random_uuid(),
      'run.failed',
      jsonb_strip_nulls(jsonb_build_object(
        'runId', v_work.run_id,
        'workItemId', v_work.work_item_id,
        'attemptId', p_attempt_id,
        'executionId', v_execution_id
      )),
      v_work.parent_shape,
      v_work.run_id,
      v_work.case_id,
      v_work.task_id,
      v_execution_id,
      p_idempotency_key || ':run',
      NULL,
      v_settled_event
    );
  END IF;
  IF v_work.task_id IS NOT NULL THEN
    PERFORM core.evaluate_task_settlement_v1(
      v_attempt.tenant_id, v_work.task_id, v_work.work_item_id, v_settled_event
    );
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id,
    'lifecycle', 'failed',
    'settlementKind', 'failed',
    'rootWorkItemId', v_work.root_work_item_id,
    'runId', v_work.run_id
  );
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.fail', p_idempotency_key, 200,
    v_result, 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea)
  TO agentdb_api, agentdb_coordinator;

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
      'case.reopened', 'case.participant.added', 'case.participant.removed',
      'task.created', 'task.transitioned', 'task.settled', 'task.assigned',
      'task.dependency.added', 'wait.created', 'wait.satisfied', 'wait.expired',
      'wait.cancelled', 'timer.fired', 'attention.requested', 'attention.resolved',
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'work.parked', 'checkpoint.created', 'work.resumed', 'attempt.expired',
      'context.manifest.created', 'context.snapshot.compiled',
      'intake.resolution.proposed', 'intake.resolved'
    ])
    WHEN 'task.lifecycle' THEN p_type_key = ANY (ARRAY[
      'task.created', 'task.transitioned', 'task.settled', 'task.assigned',
      'task.dependency.added', 'wait.created', 'wait.satisfied', 'wait.expired',
      'wait.cancelled', 'timer.fired', 'query.accepted', 'work.claimed',
      'execution.started', 'execution.evidence', 'execution.finished',
      'work.settled', 'run.succeeded', 'run.failed', 'work.parked',
      'checkpoint.created', 'work.resumed', 'attempt.expired',
      'context.snapshot.compiled'
    ])
    WHEN 'run.lifecycle' THEN p_type_key = ANY (ARRAY[
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'run.cancelled', 'run.grant.created', 'run.grant.revoked', 'work.parked',
      'checkpoint.created', 'attempt.expired', 'context.snapshot.compiled',
      'intake.triage.admitted'
    ])
    ELSE false
  END;
$$;
ALTER FUNCTION core.projection_reducer_accepts_event_v1(text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.projection_reducer_accepts_event_v1(text, text)
  FROM PUBLIC;

UPDATE core.component_versions
   SET version = '000102__task_settlement',
       recorded_at = now()
 WHERE component = 'schema';
