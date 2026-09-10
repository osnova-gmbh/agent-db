-- WS3-T08/T10 storage support: semantic queue and dead-letter projections.

CREATE FUNCTION core.queue_project_work_item(p_work core.work_items)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_dispatch core.queue_dispatches%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_intake_id uuid;
  v_triage_run_id uuid;
  v_started_work jsonb;
BEGIN
  SELECT * INTO v_dispatch
    FROM core.queue_dispatches dispatch
   WHERE dispatch.tenant_id = p_work.tenant_id
     AND dispatch.work_item_id = p_work.work_item_id
   ORDER BY dispatch.created_at DESC, dispatch.dispatch_id DESC
   LIMIT 1;
  IF p_work.current_attempt_id IS NOT NULL THEN
    SELECT * INTO v_attempt
      FROM core.work_attempts attempt
     WHERE attempt.tenant_id = p_work.tenant_id
       AND attempt.attempt_id = p_work.current_attempt_id;
  END IF;
  SELECT intake.intake_id, intake.triage_run_id
    INTO v_intake_id, v_triage_run_id
    FROM core.case_intakes intake
   WHERE intake.tenant_id = p_work.tenant_id
     AND (
       intake.triage_work_item_id = p_work.work_item_id
       OR (
         p_work.run_id IS NOT NULL
         AND intake.triage_run_id = p_work.run_id
       )
       OR (
         p_work.case_id IS NOT NULL
         AND intake.resolved_case_id = p_work.case_id
         AND EXISTS (
           SELECT 1
             FROM core.runs run
            WHERE run.tenant_id = p_work.tenant_id
              AND run.run_id = p_work.run_id
              AND run.input_artifact_id = intake.artifact_id
         )
       )
     )
   ORDER BY
     (intake.triage_work_item_id = p_work.work_item_id) DESC,
     intake.updated_at DESC,
     intake.intake_id DESC
   LIMIT 1;
  IF p_work.parent_shape = 'run_plus_task' THEN
    v_started_work := jsonb_build_object(
      'taskId', p_work.task_id,
      'runId', p_work.run_id,
      'workItemId', p_work.work_item_id,
      'dispatchId', v_dispatch.dispatch_id,
      'rootWorkItemId', p_work.root_work_item_id
    );
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'workItemId', p_work.work_item_id,
    'rootWorkItemId', p_work.root_work_item_id,
    'supersedesWorkItemId', p_work.supersedes_work_item_id,
    'parentShape', p_work.parent_shape,
    'runId', p_work.run_id,
    'caseId', p_work.case_id,
    'taskId', p_work.task_id,
    'intakeId', v_intake_id,
    'triageRunId', v_triage_run_id,
    'startedWork', v_started_work,
    'lifecycle', p_work.lifecycle,
    'generation', p_work.generation,
    'settlementKind', p_work.settlement_kind,
    'dispatchId', v_dispatch.dispatch_id,
    'dispatchLifecycle', v_dispatch.lifecycle,
    'attemptId', v_attempt.attempt_id,
    'leaseExpiresAt', CASE
      WHEN v_attempt.lease_expires_at IS NULL THEN NULL
      ELSE core.rfc3339_millis(v_attempt.lease_expires_at)
    END,
    'updatedAt', core.rfc3339_millis(p_work.updated_at)
  ));
END;
$$;
ALTER FUNCTION core.queue_project_work_item(core.work_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_project_work_item(core.work_items)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_list_queue_projection(
  p_dead boolean,
  p_limit integer,
  p_after text,
  p_purpose text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_principal uuid := core.current_principal_id();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 1000);
  v_items jsonb;
  v_after text;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  IF p_after IS NOT NULL
     AND (
       char_length(p_after) > 64
       OR p_after !~ '^[0-9a-f-]{36}$'
     ) THEN
    PERFORM core.fail_closed('validation_failed', 'queue cursor');
  END IF;
  IF p_purpose IS NOT NULL
     AND (
       char_length(p_purpose) > 128
       OR p_purpose !~ '^[a-z][a-z0-9._:-]{0,127}$'
     ) THEN
    PERFORM core.fail_closed('validation_failed', 'purpose');
  END IF;
  SELECT COALESCE(
    jsonb_agg(page.item ORDER BY page.work_item_id DESC),
    '[]'::jsonb
  ) INTO v_items
    FROM (
      SELECT
        work.work_item_id,
        core.queue_project_work_item(work) AS item
      FROM core.work_items work
      WHERE work.tenant_id = v_tenant
        AND (
          work.case_id IS NULL
          OR EXISTS (
            SELECT 1
              FROM core.case_participants participant
             WHERE participant.tenant_id = work.tenant_id
               AND participant.case_id = work.case_id
               AND participant.principal_id = v_principal
               AND participant.removed_at IS NULL
          )
        )
        AND (
          work.run_id IS NULL
          OR EXISTS (
            SELECT 1
              FROM core.run_access_grants grant_row
             WHERE grant_row.tenant_id = work.tenant_id
               AND grant_row.run_id = work.run_id
               AND grant_row.principal_id = v_principal
               AND grant_row.revoked_at IS NULL
               AND 'run.read' = ANY (grant_row.permissions)
          )
        )
        AND (
          (p_dead AND work.lifecycle = 'dead')
          OR (NOT p_dead AND work.lifecycle <> 'dead')
        )
        AND (p_after IS NULL OR work.work_item_id::text < p_after)
        AND NOT EXISTS (
          SELECT 1
            FROM core.work_items successor
           WHERE successor.tenant_id = work.tenant_id
             AND successor.supersedes_work_item_id = work.work_item_id
        )
      ORDER BY work.work_item_id DESC
      LIMIT v_limit
    ) page;
  IF jsonb_array_length(v_items) = v_limit THEN
    v_after := v_items -> (jsonb_array_length(v_items) - 1) ->> 'workItemId';
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'items', v_items,
    'after', v_after
  ));
END;
$$;
ALTER FUNCTION core.cmd_list_queue_projection(boolean, integer, text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_list_queue_projection(boolean, integer, text, text)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_list_queue_items(
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL,
  p_purpose text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT core.cmd_list_queue_projection(false, p_limit, p_after, p_purpose);
$$;
ALTER FUNCTION core.cmd_list_queue_items(integer, text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_list_queue_items(integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_list_queue_items(integer, text, text)
  TO agentdb_api;

CREATE FUNCTION core.cmd_list_dead_letter_work(
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL,
  p_purpose text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT core.cmd_list_queue_projection(true, p_limit, p_after, p_purpose);
$$;
ALTER FUNCTION core.cmd_list_dead_letter_work(integer, text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_list_dead_letter_work(integer, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_list_dead_letter_work(integer, text, text)
  TO agentdb_api;

UPDATE core.component_versions
   SET version = '000109__queue_projection',
       recorded_at = now()
 WHERE component = 'schema';
