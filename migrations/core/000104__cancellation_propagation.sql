-- WS3-T09: atomic case cancellation propagation across durable case work.

INSERT INTO core.event_types (type_key, display_name)
VALUES ('case.cancellation.propagated', 'Case cancellation propagated')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES (
  'case.cancellation.propagated',
  1,
  '{"version":1,"typeKey":"case.cancellation.propagated","policyVersion":1}'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE OR REPLACE FUNCTION core.cmd_cancel_case(
  p_case_id uuid,
  p_expected_version bigint,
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
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_case core.cases%ROWTYPE;
  v_action core.actions%ROWTYPE;
  v_result jsonb;
  v_case_event uuid := gen_random_uuid();
  v_waits integer := 0;
  v_timers integer := 0;
  v_tasks integer := 0;
  v_executions integer := 0;
  v_work integer := 0;
  v_attempts integer := 0;
  v_dispatches integer := 0;
  v_runs integer := 0;
  v_actions_cancelled integer := 0;
  v_actions_reconcile integer := 0;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'cases.cancel', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_case := core.lock_case(p_case_id);
  IF v_case.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_case.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_case.lifecycle);
  END IF;

  UPDATE core.waits
     SET lifecycle = 'cancelled',
         version = core.waits.version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND case_id = p_case_id
     AND lifecycle = 'pending';
  GET DIAGNOSTICS v_waits = ROW_COUNT;

  UPDATE core.timers timer
     SET lifecycle = 'cancelled'
    FROM core.waits wait_row
   WHERE wait_row.tenant_id = v_tenant
     AND wait_row.case_id = p_case_id
     AND timer.tenant_id = wait_row.tenant_id
     AND timer.wait_id = wait_row.wait_id
     AND timer.lifecycle = 'scheduled';
  GET DIAGNOSTICS v_timers = ROW_COUNT;

  UPDATE core.tasks
     SET lifecycle = 'cancelled',
         version = core.tasks.version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND case_id = p_case_id
     AND lifecycle IN ('blocked', 'ready', 'in_progress', 'waiting');
  GET DIAGNOSTICS v_tasks = ROW_COUNT;

  UPDATE core.executions execution
     SET lifecycle = 'interrupted',
         version = execution.version + 1,
         updated_at = core.now()
    FROM core.work_items work
   WHERE work.tenant_id = v_tenant
     AND work.case_id = p_case_id
     AND execution.tenant_id = work.tenant_id
     AND execution.work_item_id = work.work_item_id
     AND execution.lifecycle = 'running';
  GET DIAGNOSTICS v_executions = ROW_COUNT;

  UPDATE core.work_items
     SET lifecycle = 'settled',
         settlement_kind = 'cancelled',
         version = core.work_items.version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND case_id = p_case_id
     AND lifecycle IN ('ready', 'queued', 'claimed', 'parked');
  GET DIAGNOSTICS v_work = ROW_COUNT;

  UPDATE core.work_attempts attempt
     SET lifecycle = 'superseded',
         version = attempt.version + 1,
         updated_at = core.now()
    FROM core.work_items work
   WHERE work.tenant_id = v_tenant
     AND work.case_id = p_case_id
     AND attempt.tenant_id = work.tenant_id
     AND attempt.work_item_id = work.work_item_id
     AND attempt.lifecycle = 'active';
  GET DIAGNOSTICS v_attempts = ROW_COUNT;

  UPDATE core.queue_dispatches dispatch
     SET lifecycle = 'obsolete'
    FROM core.work_items work
   WHERE work.tenant_id = v_tenant
     AND work.case_id = p_case_id
     AND dispatch.tenant_id = work.tenant_id
     AND dispatch.work_item_id = work.work_item_id
     AND dispatch.lifecycle IN ('pending', 'published');
  GET DIAGNOSTICS v_dispatches = ROW_COUNT;

  UPDATE core.runs run_row
     SET lifecycle = 'cancelled',
         version = run_row.version + 1,
         updated_at = core.now()
   WHERE run_row.tenant_id = v_tenant
     AND run_row.lifecycle IN ('accepted', 'queued', 'running', 'waiting')
     AND EXISTS (
       SELECT 1
         FROM core.work_items work
        WHERE work.tenant_id = run_row.tenant_id
          AND work.run_id = run_row.run_id
          AND work.case_id = p_case_id
     );
  GET DIAGNOSTICS v_runs = ROW_COUNT;

  FOR v_action IN
    SELECT *
      FROM core.actions
     WHERE tenant_id = v_tenant
       AND case_id = p_case_id
       AND lifecycle IN (
         'prepared', 'awaiting_approval', 'approved', 'retry_authorized'
       )
     ORDER BY action_id
     FOR UPDATE
  LOOP
    UPDATE core.action_attempts
       SET lifecycle = 'superseded',
           completed_at = core.now()
     WHERE tenant_id = v_tenant
       AND action_id = v_action.action_id
       AND lifecycle = 'active';
    UPDATE core.actions
       SET lifecycle = 'cancelled',
           current_attempt_id = NULL,
           version = core.actions.version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_tenant
       AND action_id = v_action.action_id;
    PERFORM core.append_action_attributed_event(
      v_tenant,
      gen_random_uuid(),
      'action.cancelled',
      jsonb_build_object(
        'actionId', v_action.action_id,
        'reason', 'case_cancelled',
        'caseId', p_case_id
      ),
      v_action.action_id,
      '[]'::jsonb,
      'internal',
      1,
      NULL,
      NULL,
      'case-cancel:' || p_case_id::text || ':' || v_case.version::text
        || ':action:' || v_action.action_id::text || ':cancelled',
      v_case_event
    );
    v_actions_cancelled := v_actions_cancelled + 1;
  END LOOP;

  FOR v_action IN
    SELECT *
      FROM core.actions
     WHERE tenant_id = v_tenant
       AND case_id = p_case_id
       AND lifecycle IN ('dispatching', 'unknown')
     ORDER BY action_id
     FOR UPDATE
  LOOP
    UPDATE core.action_attempts
       SET lifecycle = 'superseded',
           completed_at = core.now()
     WHERE tenant_id = v_tenant
       AND action_id = v_action.action_id
       AND lifecycle = 'active';
    UPDATE core.actions
       SET lifecycle = 'reconciliation_required',
           current_attempt_id = NULL,
           version = core.actions.version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_tenant
       AND action_id = v_action.action_id;
    PERFORM core.write_outbox_dest(
      v_tenant,
      'action.reconcile',
      jsonb_build_object(
        'kind', 'action.reconcile',
        'actionId', v_action.action_id,
        'reason', 'case_cancelled'
      )
    );
    PERFORM core.append_action_attributed_event(
      v_tenant,
      gen_random_uuid(),
      'action.reconciliation_required',
      jsonb_build_object(
        'actionId', v_action.action_id,
        'reason', 'case_cancelled',
        'caseId', p_case_id
      ),
      v_action.action_id,
      '[]'::jsonb,
      'internal',
      1,
      NULL,
      NULL,
      'case-cancel:' || p_case_id::text || ':' || v_case.version::text
        || ':action:' || v_action.action_id::text || ':reconcile',
      v_case_event
    );
    v_actions_reconcile := v_actions_reconcile + 1;
  END LOOP;

  UPDATE core.cases
     SET lifecycle = 'cancelled',
         outcome = jsonb_build_object('status', 'cancelled', 'at', core.now()),
         version = core.cases.version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND case_id = p_case_id
   RETURNING * INTO v_case;

  PERFORM core.append_case_attributed_event(
    v_tenant,
    v_case_event,
    'case.cancelled',
    jsonb_build_object('caseId', p_case_id),
    p_case_id,
    p_idempotency_key,
    NULL,
    NULL
  );
  PERFORM core.append_case_attributed_event(
    v_tenant,
    gen_random_uuid(),
    'case.cancellation.propagated',
    jsonb_build_object(
      'caseId', p_case_id,
      'policyVersion', 1,
      'dispositions', jsonb_build_object(
        'waitsCancelled', v_waits,
        'timersCancelled', v_timers,
        'tasksCancelled', v_tasks,
        'executionsInterrupted', v_executions,
        'workCancelled', v_work,
        'attemptsSuperseded', v_attempts,
        'dispatchesObsoleted', v_dispatches,
        'runsCancelled', v_runs,
        'actionsCancelled', v_actions_cancelled,
        'actionsReconciliationRequired', v_actions_reconcile
      )
    ),
    p_case_id,
    p_idempotency_key || ':propagated',
    'case:cancellation:' || p_case_id::text || ':' || v_case.version::text,
    v_case_event
  );

  v_result := core.case_json(v_case);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.cancel', p_idempotency_key, 200,
    v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_cancel_case(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_cancel_case(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_case(uuid, bigint, text, bytea)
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
      'case.cancellation.propagated', 'case.reopened', 'case.participant.added',
      'case.participant.removed', 'task.created', 'task.transitioned',
      'task.settled', 'task.unblocked', 'task.assigned', 'task.dependency.added',
      'wait.created', 'wait.satisfied', 'wait.expired', 'wait.cancelled',
      'timer.fired', 'attention.requested', 'attention.resolved',
      'query.accepted', 'work.claimed', 'execution.started', 'execution.evidence',
      'execution.finished', 'work.settled', 'run.succeeded', 'run.failed',
      'work.parked', 'checkpoint.created', 'work.resumed', 'attempt.expired',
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

CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000104__cancellation_propagation',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;

UPDATE core.component_versions
   SET version = '000104__cancellation_propagation',
       recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = '8363aea05ecd5c93ff18b7dc73cb85862cb05da01b47d986ec7c6746586e7f96',
       recorded_at = now()
 WHERE component = 'openapi';
