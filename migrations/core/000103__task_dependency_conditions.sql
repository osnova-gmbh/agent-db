-- WS3-T07: typed dependency conditions and exactly-once successor unblocking.

ALTER TABLE core.task_dependencies
  ADD COLUMN condition_kind text NOT NULL DEFAULT 'terminal',
  ADD CONSTRAINT task_dependencies_condition_kind_check
    CHECK (condition_kind IN ('completed', 'terminal'));

CREATE INDEX task_dependencies_predecessor_idx
  ON core.task_dependencies (tenant_id, case_id, predecessor_id);

INSERT INTO core.event_types (type_key, display_name)
VALUES ('task.unblocked', 'Task unblocked')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES (
  'task.unblocked',
  1,
  '{"version":1,"typeKey":"task.unblocked"}'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE FUNCTION core.dependency_condition_satisfied(
  p_predecessor_lifecycle text,
  p_condition_kind text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog
AS $$
  SELECT CASE p_condition_kind
    WHEN 'completed' THEN p_predecessor_lifecycle = 'completed'
    WHEN 'terminal' THEN p_predecessor_lifecycle IN ('completed', 'cancelled')
    ELSE false
  END;
$$;
ALTER FUNCTION core.dependency_condition_satisfied(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.dependency_condition_satisfied(text, text)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.task_all_dependencies_satisfied(
  p_tenant_id uuid,
  p_successor_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT NOT EXISTS (
    SELECT 1
      FROM core.task_dependencies dependency
      JOIN core.tasks predecessor
        ON predecessor.tenant_id = dependency.tenant_id
       AND predecessor.task_id = dependency.predecessor_id
     WHERE dependency.tenant_id = p_tenant_id
       AND dependency.successor_id = p_successor_id
       AND NOT core.dependency_condition_satisfied(
         predecessor.lifecycle, dependency.condition_kind
       )
  );
$$;
ALTER FUNCTION core.task_all_dependencies_satisfied(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.task_all_dependencies_satisfied(uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.request_dependency_attention(
  p_tenant_id uuid,
  p_case_id uuid,
  p_dependency_id uuid,
  p_predecessor_id uuid,
  p_successor_id uuid,
  p_condition_kind text,
  p_predecessor_lifecycle text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_reason text;
BEGIN
  v_reason := format(
    'Dependency unsatisfied: predecessor %s is %s but edge requires %s',
    p_predecessor_id, p_predecessor_lifecycle, p_condition_kind
  );
  INSERT INTO core.attention_items (
    tenant_id, attention_id, case_id, reason, lifecycle
  ) VALUES (
    p_tenant_id, p_dependency_id, p_case_id, v_reason, 'open'
  )
  ON CONFLICT (tenant_id, attention_id) DO NOTHING;
  IF FOUND THEN
    PERFORM core.append_case_attributed_event(
      p_tenant_id,
      gen_random_uuid(),
      'attention.requested',
      jsonb_build_object(
        'attentionId', p_dependency_id,
        'dependencyId', p_dependency_id,
        'predecessorId', p_predecessor_id,
        'successorId', p_successor_id,
        'condition', p_condition_kind,
        'predecessorLifecycle', p_predecessor_lifecycle
      ),
      p_case_id,
      NULL,
      'dependency:unsatisfied:' || p_dependency_id::text,
      NULL
    );
  END IF;
END;
$$;
ALTER FUNCTION core.request_dependency_attention(
  uuid, uuid, uuid, uuid, uuid, text, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.request_dependency_attention(
  uuid, uuid, uuid, uuid, uuid, text, text
) FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.evaluate_dependency_successors(
  p_tenant_id uuid,
  p_predecessor_id uuid,
  p_predecessor_lifecycle text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_edge record;
  v_successor core.tasks%ROWTYPE;
BEGIN
  IF p_predecessor_lifecycle NOT IN ('completed', 'failed', 'cancelled') THEN
    RETURN;
  END IF;
  FOR v_edge IN
    SELECT
      dependency.dependency_id,
      dependency.case_id,
      dependency.successor_id,
      dependency.condition_kind
      FROM core.task_dependencies dependency
     WHERE dependency.tenant_id = p_tenant_id
       AND dependency.predecessor_id = p_predecessor_id
     ORDER BY dependency.successor_id, dependency.dependency_id
  LOOP
    SELECT * INTO v_successor
      FROM core.tasks
     WHERE tenant_id = p_tenant_id
       AND task_id = v_edge.successor_id
     FOR UPDATE;
    IF v_successor.task_id IS NULL OR v_successor.lifecycle <> 'blocked' THEN
      CONTINUE;
    END IF;
    IF NOT core.dependency_condition_satisfied(
      p_predecessor_lifecycle, v_edge.condition_kind
    ) THEN
      PERFORM core.request_dependency_attention(
        p_tenant_id,
        v_edge.case_id,
        v_edge.dependency_id,
        p_predecessor_id,
        v_edge.successor_id,
        v_edge.condition_kind,
        p_predecessor_lifecycle
      );
      CONTINUE;
    END IF;
    IF core.task_all_dependencies_satisfied(p_tenant_id, v_edge.successor_id) THEN
      UPDATE core.tasks
         SET lifecycle = 'ready',
             version = version + 1,
             updated_at = core.now()
       WHERE tenant_id = p_tenant_id
         AND task_id = v_edge.successor_id
         AND lifecycle = 'blocked'
       RETURNING * INTO v_successor;
      IF v_successor.task_id IS NOT NULL THEN
        PERFORM core.append_task_attributed_event(
          p_tenant_id,
          gen_random_uuid(),
          'task.unblocked',
          jsonb_build_object(
            'taskId', v_successor.task_id,
            'caseId', v_successor.case_id,
            'predecessorId', p_predecessor_id
          ),
          v_successor.task_id,
          v_successor.case_id,
          NULL,
          'task:unblocked:' || v_successor.task_id::text || ':' || v_successor.version::text,
          NULL
        );
      END IF;
    END IF;
  END LOOP;
END;
$$;
ALTER FUNCTION core.evaluate_dependency_successors(uuid, uuid, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_dependency_successors(uuid, uuid, text)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.evaluate_task_dependencies(
  p_tenant_id uuid,
  p_task_id uuid,
  p_lifecycle text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_case_id uuid;
BEGIN
  SELECT case_id INTO v_case_id
    FROM core.tasks
   WHERE tenant_id = p_tenant_id
     AND task_id = p_task_id;
  IF v_case_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  PERFORM core.lock_case_for_tenant(p_tenant_id, v_case_id);
  PERFORM core.evaluate_dependency_successors(p_tenant_id, p_task_id, p_lifecycle);
END;
$$;

DROP FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea);
CREATE FUNCTION core.cmd_add_task_dependency(
  p_dependency_id uuid,
  p_successor_id uuid,
  p_predecessor_id uuid,
  p_condition_kind text,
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
  v_succ core.tasks%ROWTYPE;
  v_pred core.tasks%ROWTYPE;
  v_result jsonb;
  v_condition text := COALESCE(p_condition_kind, 'terminal');
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'tasks.depend', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_condition NOT IN ('completed', 'terminal') THEN
    PERFORM core.fail_closed('validation_failed', 'dependency condition');
  END IF;
  SELECT * INTO v_succ
    FROM core.tasks
   WHERE tenant_id = v_tenant
     AND task_id = p_successor_id;
  SELECT * INTO v_pred
    FROM core.tasks
   WHERE tenant_id = v_tenant
     AND task_id = p_predecessor_id;
  IF v_succ.task_id IS NULL OR v_pred.task_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  IF v_succ.case_id IS DISTINCT FROM v_pred.case_id THEN
    PERFORM core.fail_closed('validation_failed', 'cross-case dependency');
  END IF;
  PERFORM core.require_case_participant(v_succ.case_id);
  PERFORM core.lock_case(v_succ.case_id);
  IF core.task_dep_creates_cycle(
    v_succ.case_id, p_predecessor_id, p_successor_id
  ) THEN
    PERFORM core.fail_closed('validation_failed', 'dependency cycle');
  END IF;
  INSERT INTO core.task_dependencies (
    tenant_id, dependency_id, case_id, predecessor_id, successor_id, condition_kind
  ) VALUES (
    v_tenant, p_dependency_id, v_succ.case_id,
    p_predecessor_id, p_successor_id, v_condition
  );
  IF NOT core.dependency_condition_satisfied(v_pred.lifecycle, v_condition)
     AND v_succ.lifecycle = 'ready' THEN
    UPDATE core.tasks
       SET lifecycle = 'blocked',
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_tenant
       AND task_id = p_successor_id;
  END IF;
  PERFORM core.append_task_dependency_attributed_event(
    v_tenant,
    gen_random_uuid(),
    jsonb_build_object(
      'predecessorId', p_predecessor_id,
      'successorId', p_successor_id,
      'condition', v_condition
    ),
    p_successor_id,
    p_predecessor_id,
    v_succ.case_id,
    p_idempotency_key,
    NULL
  );
  IF v_pred.lifecycle IN ('completed', 'failed', 'cancelled') THEN
    PERFORM core.evaluate_dependency_successors(
      v_tenant, p_predecessor_id, v_pred.lifecycle
    );
  END IF;
  v_result := jsonb_build_object(
    'dependencyId', p_dependency_id,
    'predecessorId', p_predecessor_id,
    'successorId', p_successor_id,
    'condition', v_condition
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.depend', p_idempotency_key, 201,
    v_result, 'dependency', p_dependency_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_add_task_dependency(
  uuid, uuid, uuid, text, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_add_task_dependency(
  uuid, uuid, uuid, text, text, bytea
) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_add_task_dependency(
  p_dependency_id uuid,
  p_successor_id uuid,
  p_predecessor_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT core.cmd_add_task_dependency(
    p_dependency_id,
    p_successor_id,
    p_predecessor_id,
    'terminal',
    p_idempotency_key,
    p_request_hash
  );
$$;
ALTER FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_transition_task(
  p_task_id uuid,
  p_expected_version bigint,
  p_lifecycle text,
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
  v_task core.tasks%ROWTYPE;
  v_ok boolean := false;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'tasks.transition', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task
    FROM core.tasks
   WHERE tenant_id = v_tenant
     AND task_id = p_task_id
   FOR UPDATE;
  IF v_task.task_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  PERFORM core.lock_case(v_task.case_id);
  IF v_task.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'task version');
  END IF;
  IF v_task.lifecycle = 'blocked'
     AND p_lifecycle = 'ready'
     AND core.task_all_dependencies_satisfied(v_tenant, p_task_id) THEN
    v_ok := true;
  END IF;
  IF v_task.lifecycle = 'ready' AND p_lifecycle IN ('in_progress', 'cancelled') THEN
    v_ok := true;
  END IF;
  IF v_task.lifecycle = 'in_progress'
     AND p_lifecycle IN ('waiting', 'completed', 'failed', 'cancelled') THEN
    v_ok := true;
  END IF;
  IF v_task.lifecycle = 'waiting'
     AND p_lifecycle IN ('in_progress', 'completed', 'failed', 'cancelled') THEN
    v_ok := true;
  END IF;
  IF NOT v_ok THEN
    PERFORM core.fail_closed('invalid_transition', v_task.lifecycle);
  END IF;
  UPDATE core.tasks
     SET lifecycle = p_lifecycle,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND task_id = p_task_id
   RETURNING * INTO v_task;
  PERFORM core.append_task_attributed_event(
    v_tenant,
    gen_random_uuid(),
    'task.transitioned',
    jsonb_build_object('taskId', p_task_id, 'lifecycle', p_lifecycle),
    p_task_id,
    v_task.case_id,
    p_idempotency_key,
    NULL,
    NULL
  );
  IF p_lifecycle IN ('completed', 'failed', 'cancelled') THEN
    PERFORM core.evaluate_task_dependencies(v_tenant, p_task_id, p_lifecycle);
  END IF;
  v_result := jsonb_build_object(
    'taskId', p_task_id,
    'lifecycle', p_lifecycle,
    'version', v_task.version,
    'caseId', v_task.case_id
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.transition', p_idempotency_key, 200,
    v_result, 'task', p_task_id
  );
  RETURN v_result;
END;
$$;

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
      'task.created', 'task.transitioned', 'task.settled', 'task.unblocked',
      'task.assigned', 'task.dependency.added', 'wait.created', 'wait.satisfied',
      'wait.expired', 'wait.cancelled', 'timer.fired', 'attention.requested',
      'attention.resolved', 'query.accepted', 'work.claimed', 'execution.started',
      'execution.evidence', 'execution.finished', 'work.settled', 'run.succeeded',
      'run.failed', 'work.parked', 'checkpoint.created', 'work.resumed',
      'attempt.expired', 'context.manifest.created', 'context.snapshot.compiled',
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

UPDATE core.component_versions
   SET version = '000103__task_dependency_conditions',
       recorded_at = now()
 WHERE component = 'schema';
