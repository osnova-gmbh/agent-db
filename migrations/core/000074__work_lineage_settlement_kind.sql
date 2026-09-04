-- WS3-T04: work lineage columns, resume-chain backfill, normalized creation primitive, settlement_kind.
ALTER TABLE core.work_items
  ADD COLUMN root_work_item_id uuid,
  ADD COLUMN supersedes_work_item_id uuid,
  ADD COLUMN settlement_kind text;
UPDATE core.work_items w
   SET supersedes_work_item_id = pred.work_item_id
  FROM core.checkpoints c
  JOIN core.work_attempts a
    ON a.tenant_id = c.tenant_id AND a.attempt_id = c.attempt_id
  JOIN core.work_items pred
    ON pred.tenant_id = a.tenant_id AND pred.work_item_id = a.work_item_id
 WHERE w.resume_checkpoint_id IS NOT NULL
   AND w.tenant_id = c.tenant_id
   AND w.resume_checkpoint_id = c.checkpoint_id
   AND w.supersedes_work_item_id IS NULL;
DO $$
DECLARE
  v_missing integer;
  v_branch integer;
  v_mismatch integer;
  v_null_root integer;
  v_cycle integer;
  v_prop integer;
BEGIN
  SELECT count(*) INTO v_missing FROM core.work_items
   WHERE resume_checkpoint_id IS NOT NULL AND supersedes_work_item_id IS NULL;
  IF v_missing > 0 THEN
    RAISE EXCEPTION 'work_lineage backfill: % resume rows lack checkpoint-derived predecessor', v_missing;
  END IF;
  SELECT count(*) INTO v_branch FROM (
    SELECT tenant_id, supersedes_work_item_id, count(*) AS n
      FROM core.work_items
     WHERE supersedes_work_item_id IS NOT NULL
     GROUP BY tenant_id, supersedes_work_item_id
    HAVING count(*) > 1
  ) branches;
  IF v_branch > 0 THEN
    RAISE EXCEPTION 'work_lineage backfill: % predecessors have multiple successors', v_branch;
  END IF;
  SELECT count(*) INTO v_mismatch FROM core.work_items w
    JOIN core.work_items p
      ON p.tenant_id = w.tenant_id AND p.work_item_id = w.supersedes_work_item_id
   WHERE w.case_id IS DISTINCT FROM p.case_id OR w.task_id IS DISTINCT FROM p.task_id;
  IF v_mismatch > 0 THEN
    RAISE EXCEPTION 'work_lineage backfill: % successor rows mismatch predecessor task/case', v_mismatch;
  END IF;
  UPDATE core.work_items SET root_work_item_id = work_item_id
   WHERE supersedes_work_item_id IS NULL AND root_work_item_id IS NULL;
  LOOP
    UPDATE core.work_items w
       SET root_work_item_id = p.root_work_item_id
      FROM core.work_items p
     WHERE w.supersedes_work_item_id = p.work_item_id
       AND w.tenant_id = p.tenant_id
       AND p.root_work_item_id IS NOT NULL
       AND w.root_work_item_id IS DISTINCT FROM p.root_work_item_id;
    GET DIAGNOSTICS v_prop = ROW_COUNT;
    EXIT WHEN v_prop = 0;
  END LOOP;
  SELECT count(*) INTO v_null_root FROM core.work_items WHERE root_work_item_id IS NULL;
  IF v_null_root > 0 THEN
    RAISE EXCEPTION 'work_lineage backfill: % rows lack propagated root_work_item_id', v_null_root;
  END IF;
  WITH RECURSIVE chain AS (
    SELECT work_item_id, supersedes_work_item_id, ARRAY[work_item_id] AS path, tenant_id
      FROM core.work_items
     WHERE supersedes_work_item_id IS NOT NULL
    UNION ALL
    SELECT c.work_item_id, w.supersedes_work_item_id, c.path || w.work_item_id, c.tenant_id
      FROM chain c
      JOIN core.work_items w
        ON w.tenant_id = c.tenant_id AND w.work_item_id = c.supersedes_work_item_id
     WHERE w.work_item_id <> ALL (c.path)
  )
  SELECT count(*) INTO v_cycle FROM chain WHERE supersedes_work_item_id = ANY (path);
  IF v_cycle > 0 THEN
    RAISE EXCEPTION 'work_lineage backfill: % resume-chain cycles detected', v_cycle;
  END IF;
END $$;
UPDATE core.work_items w
   SET settlement_kind = 'succeeded'
 WHERE w.lifecycle = 'settled' AND w.settlement_kind IS NULL
   AND EXISTS (
     SELECT 1 FROM core.work_attempts a
      WHERE a.tenant_id = w.tenant_id AND a.work_item_id = w.work_item_id
        AND a.lifecycle = 'succeeded');
UPDATE core.work_items w
   SET settlement_kind = 'failed'
 WHERE w.lifecycle = 'settled' AND w.settlement_kind IS NULL
   AND EXISTS (
     SELECT 1 FROM core.work_attempts a
      WHERE a.tenant_id = w.tenant_id AND a.work_item_id = w.work_item_id
        AND a.lifecycle = 'failed');
UPDATE core.work_items w
   SET settlement_kind = 'succeeded'
 WHERE w.lifecycle = 'settled' AND w.settlement_kind IS NULL
   AND w.run_id IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM core.runs r
      WHERE r.tenant_id = w.tenant_id AND r.run_id = w.run_id AND r.lifecycle = 'succeeded');
UPDATE core.work_items w
   SET settlement_kind = 'failed'
 WHERE w.lifecycle = 'settled' AND w.settlement_kind IS NULL
   AND w.run_id IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM core.runs r
      WHERE r.tenant_id = w.tenant_id AND r.run_id = w.run_id AND r.lifecycle = 'failed');
DO $$
DECLARE v_ambiguous integer;
BEGIN
  SELECT count(*) INTO v_ambiguous FROM core.work_items
   WHERE lifecycle = 'settled' AND settlement_kind IS NULL;
  IF v_ambiguous > 0 THEN
    RAISE EXCEPTION 'work_lineage backfill: % settled rows lack inferrable settlement_kind', v_ambiguous;
  END IF;
END $$;
ALTER TABLE core.work_items ALTER COLUMN root_work_item_id SET NOT NULL;
ALTER TABLE core.work_items
  ADD CONSTRAINT work_items_settlement_kind_check CHECK (
    settlement_kind IS NULL OR settlement_kind IN (
      'succeeded', 'failed', 'cancelled', 'superseded', 'continued'
    )
  ),
  ADD CONSTRAINT work_items_settlement_lifecycle_check CHECK (
    (lifecycle = 'settled' AND settlement_kind IS NOT NULL)
    OR (lifecycle <> 'settled' AND settlement_kind IS NULL)
  ),
  ADD CONSTRAINT work_items_supersedes_self_check CHECK (
    supersedes_work_item_id IS NULL OR supersedes_work_item_id <> work_item_id
  ),
  ADD CONSTRAINT work_items_root_fk
    FOREIGN KEY (tenant_id, root_work_item_id)
    REFERENCES core.work_items (tenant_id, work_item_id),
  ADD CONSTRAINT work_items_supersedes_fk
    FOREIGN KEY (tenant_id, supersedes_work_item_id)
    REFERENCES core.work_items (tenant_id, work_item_id);
CREATE INDEX work_items_task_root_idx
  ON core.work_items (tenant_id, task_id, root_work_item_id) WHERE task_id IS NOT NULL;
CREATE INDEX work_items_root_created_idx
  ON core.work_items (tenant_id, root_work_item_id, created_at DESC);
CREATE UNIQUE INDEX work_items_supersedes_unique_idx
  ON core.work_items (tenant_id, supersedes_work_item_id)
  WHERE supersedes_work_item_id IS NOT NULL;
CREATE FUNCTION core.validate_work_parent_shape(
  p_parent_shape text, p_run_id uuid, p_case_id uuid, p_task_id uuid
) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF p_parent_shape NOT IN ('run', 'task', 'run_plus_task') THEN
    PERFORM core.fail_closed('validation_failed', 'parent shape');
  END IF;
  IF p_run_id IS NULL AND p_task_id IS NULL AND p_case_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'parentless work');
  END IF;
  IF p_case_id IS NOT NULL AND p_task_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'case-only work');
  END IF;
  IF p_parent_shape = 'run' AND (p_run_id IS NULL OR p_case_id IS NOT NULL OR p_task_id IS NOT NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'run-only shape');
  END IF;
  IF p_parent_shape = 'task' AND (p_task_id IS NULL OR p_case_id IS NULL OR p_run_id IS NOT NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'task-only shape');
  END IF;
  IF p_parent_shape = 'run_plus_task'
     AND (p_run_id IS NULL OR p_task_id IS NULL OR p_case_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'run-plus-task shape');
  END IF;
END; $$;
ALTER FUNCTION core.validate_work_parent_shape(text, uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_work_parent_shape(text, uuid, uuid, uuid) FROM PUBLIC;
CREATE FUNCTION core.create_work_with_dispatch(
  p_tenant uuid, p_work_item_id uuid, p_dispatch_id uuid, p_parent_shape text,
  p_run_id uuid, p_case_id uuid, p_task_id uuid, p_pool_id uuid, p_generation integer,
  p_root_work_item_id uuid, p_supersedes_work_item_id uuid, p_supersedes_dispatch_id uuid,
  p_resume_checkpoint_id uuid, p_prior_execution_id uuid, p_outbox_extra jsonb,
  p_predecessor_required_lifecycle text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  v_root uuid;
  v_pred core.work_items%ROWTYPE;
  v_job text;
  v_payload jsonb;
BEGIN
  PERFORM core.validate_work_parent_shape(p_parent_shape, p_run_id, p_case_id, p_task_id);
  IF p_supersedes_work_item_id IS NOT NULL THEN
    SELECT * INTO v_pred FROM core.work_items
     WHERE tenant_id = p_tenant AND work_item_id = p_supersedes_work_item_id
     FOR UPDATE;
    IF v_pred.work_item_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'predecessor work');
    END IF;
    IF p_predecessor_required_lifecycle IS NOT NULL
       AND v_pred.lifecycle IS DISTINCT FROM p_predecessor_required_lifecycle THEN
      PERFORM core.fail_closed('validation_failed', 'predecessor lifecycle');
    END IF;
    IF p_case_id IS DISTINCT FROM v_pred.case_id OR p_task_id IS DISTINCT FROM v_pred.task_id THEN
      PERFORM core.fail_closed('validation_failed', 'predecessor lineage');
    END IF;
    IF p_run_id IS NOT NULL AND p_run_id IS DISTINCT FROM v_pred.run_id THEN
      PERFORM core.fail_closed('validation_failed', 'predecessor lineage');
    END IF;
    IF EXISTS (
      SELECT 1 FROM core.work_items s
       WHERE s.tenant_id = p_tenant AND s.supersedes_work_item_id = p_supersedes_work_item_id
    ) THEN
      PERFORM core.fail_closed('validation_failed', 'predecessor not current leaf');
    END IF;
    IF p_root_work_item_id IS NOT NULL
       AND p_root_work_item_id IS DISTINCT FROM v_pred.root_work_item_id THEN
      PERFORM core.fail_closed('validation_failed', 'lineage root mismatch');
    END IF;
    IF p_generation IS NULL OR p_generation <= v_pred.generation THEN
      PERFORM core.fail_closed('validation_failed', 'generation not increasing');
    END IF;
    v_root := v_pred.root_work_item_id;
  ELSE
    IF p_root_work_item_id IS NOT NULL
       AND p_root_work_item_id IS DISTINCT FROM p_work_item_id THEN
      PERFORM core.fail_closed('validation_failed', 'genesis root mismatch');
    END IF;
    v_root := p_work_item_id;
    IF p_generation IS NULL OR p_generation < 1 THEN
      PERFORM core.fail_closed('validation_failed', 'generation');
    END IF;
  END IF;
  INSERT INTO core.work_items (
    tenant_id, work_item_id, parent_shape, run_id, case_id, task_id, pool_id,
    lifecycle, generation, resume_checkpoint_id, prior_execution_id,
    root_work_item_id, supersedes_work_item_id
  ) VALUES (
    p_tenant, p_work_item_id, p_parent_shape, p_run_id, p_case_id, p_task_id, p_pool_id,
    'queued', p_generation, p_resume_checkpoint_id, p_prior_execution_id,
    v_root, p_supersedes_work_item_id
  );
  v_job := core.queue_job_id(p_dispatch_id);
  INSERT INTO core.queue_dispatches (
    tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle,
    supersedes_dispatch_id
  ) VALUES (
    p_tenant, p_dispatch_id, p_work_item_id, 'agentdb.work', v_job, p_generation, 'pending',
    p_supersedes_dispatch_id
  );
  v_payload := COALESCE(p_outbox_extra, '{}'::jsonb) || jsonb_build_object(
    'kind', 'queue.publication', 'dispatchId', p_dispatch_id, 'jobId', v_job,
    'queueName', 'agentdb.work', 'workItemId', p_work_item_id
  );
  PERFORM core.write_outbox_dest(p_tenant, 'queue.publication', v_payload);
  RETURN jsonb_build_object(
    'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id, 'jobId', v_job,
    'rootWorkItemId', v_root, 'parentShape', p_parent_shape
  );
END; $$;
ALTER FUNCTION core.create_work_with_dispatch(
  uuid, uuid, uuid, text, uuid, uuid, uuid, uuid, integer, uuid, uuid, uuid, uuid, uuid, jsonb, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.create_work_with_dispatch(
  uuid, uuid, uuid, text, uuid, uuid, uuid, uuid, integer, uuid, uuid, uuid, uuid, uuid, jsonb, text
) FROM PUBLIC;
CREATE OR REPLACE FUNCTION core.cmd_accept_query(
  p_run_id uuid, p_work_item_id uuid, p_dispatch_id uuid, p_grant_id uuid,
  p_input_sha256 text, p_input_text text, p_installation_id uuid,
  p_idempotency_key text, p_request_hash bytea,
  p_case_id uuid DEFAULT NULL, p_task_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_workspace uuid; v_stream uuid; v_event uuid := gen_random_uuid(); v_routes integer;
  v_inst uuid; v_def uuid; v_ver uuid; v_dep uuid; v_pool uuid; v_digest bytea;
  v_artifact uuid := gen_random_uuid(); v_created jsonb; v_result jsonb; v_shape text := 'run';
  v_task core.tasks%ROWTYPE; v_outbox jsonb;
BEGIN
  PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF (p_case_id IS NULL) <> (p_task_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'case and task required together');
  END IF;
  IF p_case_id IS NOT NULL THEN
    PERFORM core.require_case_participant(p_case_id);
    SELECT * INTO v_task FROM core.tasks
     WHERE tenant_id = v_tenant AND task_id = p_task_id AND case_id = p_case_id;
    IF v_task.task_id IS NULL THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
    v_shape := 'run_plus_task';
  END IF;
  SELECT workspace_id INTO v_workspace FROM core.workspaces
   WHERE tenant_id = v_tenant AND is_default AND lifecycle = 'active';
  IF v_workspace IS NULL THEN PERFORM core.fail_closed('invalid_transition', 'default workspace missing'); END IF;
  SELECT count(*) INTO v_routes FROM core.agent_installations i
    JOIN core.agent_deployments d ON d.tenant_id = i.tenant_id AND d.installation_id = i.installation_id AND d.status = 'active'
    JOIN core.deployment_pools p ON p.pool_id = d.pool_id AND p.status = 'active'
    JOIN core.agent_versions v ON v.version_id = i.version_id AND v.status = 'published'
   WHERE i.tenant_id = v_tenant AND i.status = 'active'
     AND (p_installation_id IS NULL OR i.installation_id = p_installation_id)
     AND i.definition_id = d.definition_id AND i.version_id = d.version_id
     AND i.executable_sha256 = v.executable_sha256 AND i.manifest_sha256 = v.manifest_sha256
     AND p.executable_sha256 = v.executable_sha256 AND p.manifest_sha256 = v.manifest_sha256;
  IF v_routes = 0 THEN PERFORM core.fail_closed('route_not_found', 'no authorized route'); END IF;
  IF v_routes > 1 THEN PERFORM core.fail_closed('ambiguous_route', 'multiple authorized routes'); END IF;
  SELECT i.installation_id, i.definition_id, i.version_id, d.deployment_id, d.pool_id
    INTO v_inst, v_def, v_ver, v_dep, v_pool FROM core.agent_installations i
    JOIN core.agent_deployments d ON d.tenant_id = i.tenant_id AND d.installation_id = i.installation_id AND d.status = 'active'
    JOIN core.deployment_pools p ON p.pool_id = d.pool_id AND p.status = 'active'
    JOIN core.agent_versions v ON v.version_id = i.version_id AND v.status = 'published'
   WHERE i.tenant_id = v_tenant AND i.status = 'active'
     AND (p_installation_id IS NULL OR i.installation_id = p_installation_id)
     AND i.executable_sha256 = v.executable_sha256 AND i.manifest_sha256 = v.manifest_sha256
     AND p.executable_sha256 = v.executable_sha256 AND p.manifest_sha256 = v.manifest_sha256;
  IF p_input_sha256 IS NOT NULL THEN v_digest := core.require_sha256(p_input_sha256);
  ELSE v_digest := sha256(convert_to(COALESCE(p_input_text, ''), 'UTF8')); END IF;
  INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
  VALUES (v_tenant, v_artifact, v_digest, octet_length(COALESCE(p_input_text, '')), 'application/json', 'internal');
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES (v_tenant, p_run_id, 'run', 1, v_workspace);
  INSERT INTO core.runs (
    tenant_id, run_id, workspace_id, installation_id, definition_id, version_id,
    deployment_id, pool_id, lifecycle, input_artifact_id
  ) VALUES (v_tenant, p_run_id, v_workspace, v_inst, v_def, v_ver, v_dep, v_pool, 'queued', v_artifact);
  INSERT INTO core.run_access_grants (tenant_id, grant_id, run_id, principal_id, permissions)
  VALUES (v_tenant, p_grant_id, p_run_id, v_actor,
    ARRAY['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']);
  v_outbox := jsonb_strip_nulls(jsonb_build_object('runId', p_run_id, 'caseId', p_case_id, 'taskId', p_task_id));
  v_created := core.create_work_with_dispatch(
    v_tenant, p_work_item_id, p_dispatch_id, v_shape, p_run_id, p_case_id, p_task_id, v_pool, 1,
    p_work_item_id, NULL, NULL, NULL, NULL, v_outbox, NULL);
  INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
  VALUES (v_tenant, gen_random_uuid(), v_artifact, p_run_id, 'query_input');
  INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
  VALUES (v_tenant, p_run_id, 'run:' || p_run_id::text, 0, decode(repeat('00', 32), 'hex'));
  SELECT stream_id INTO v_stream FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_key = 'tenant-audit' FOR UPDATE;
  PERFORM core.append_event(v_tenant, v_event, 'query.accepted',
    jsonb_build_object('runId', p_run_id, 'dispatchId', p_dispatch_id, 'parentShape', v_shape),
    p_run_id, 'subject', v_stream, p_idempotency_key, NULL, NULL);
  PERFORM core.append_event(v_tenant, gen_random_uuid(), 'query.accepted',
    jsonb_build_object('runId', p_run_id), p_run_id, 'subject', p_run_id, p_idempotency_key || ':run', NULL, NULL);
  v_result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1, 'parentShape', v_shape,
    'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
    'rootWorkItemId', v_created ->> 'rootWorkItemId',
    'links', jsonb_build_object(
      'self', '/v1/runs/' || p_run_id::text,
      'events', '/v1/runs/' || p_run_id::text || '/events',
      'result', '/v1/runs/' || p_run_id::text || '/result'
    )
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'queries.accept', p_idempotency_key, 202, v_result, 'run', p_run_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;
CREATE OR REPLACE FUNCTION core.cmd_resume_task(
  p_work_item_id uuid, p_dispatch_id uuid, p_task_id uuid,
  p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_task core.tasks%ROWTYPE; v_checkpoint core.checkpoints%ROWTYPE; v_prior uuid;
  v_prior_work core.work_items%ROWTYPE; v_old_dispatch uuid; v_created jsonb; v_context jsonb; v_result jsonb;
  v_leaf_count integer;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'tasks.resume', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task FROM core.tasks WHERE tenant_id = v_tenant AND task_id = p_task_id;
  IF v_task.task_id IS NULL THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  PERFORM core.lock_case(v_task.case_id);
  PERFORM core.expire_due_waits(v_task.case_id);
  v_context := core.build_resume_context(v_task.case_id);
  SELECT count(*) INTO v_leaf_count
    FROM core.work_items w
   WHERE w.tenant_id = v_tenant AND w.task_id = p_task_id AND w.lifecycle = 'parked' AND w.pool_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM core.work_attempts a
        WHERE a.tenant_id = w.tenant_id AND a.work_item_id = w.work_item_id AND a.lifecycle = 'parked'
     )
     AND NOT EXISTS (
       SELECT 1 FROM core.work_items s
        WHERE s.tenant_id = w.tenant_id AND s.supersedes_work_item_id = w.work_item_id
     );
  IF v_leaf_count = 0 THEN
    PERFORM core.fail_closed('validation_failed', 'resumable leaf');
  ELSIF v_leaf_count > 1 THEN
    PERFORM core.fail_closed('ambiguous_route', 'resumable leaf');
  END IF;
  SELECT w.* INTO v_prior_work
    FROM core.work_items w
   WHERE w.tenant_id = v_tenant AND w.task_id = p_task_id AND w.lifecycle = 'parked' AND w.pool_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM core.work_attempts a
        WHERE a.tenant_id = w.tenant_id AND a.work_item_id = w.work_item_id AND a.lifecycle = 'parked'
     )
     AND NOT EXISTS (
       SELECT 1 FROM core.work_items s
        WHERE s.tenant_id = w.tenant_id AND s.supersedes_work_item_id = w.work_item_id
     )
   FOR UPDATE;
  SELECT c.* INTO v_checkpoint
    FROM core.checkpoints c
    JOIN core.work_attempts a ON a.tenant_id = c.tenant_id AND a.attempt_id = c.attempt_id
   WHERE c.tenant_id = v_tenant AND a.work_item_id = v_prior_work.work_item_id
     AND a.lifecycle = 'parked' AND c.format_version = 1
   ORDER BY c.created_at DESC
   LIMIT 1;
  IF v_checkpoint.checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint missing');
  END IF;
  IF COALESCE(v_checkpoint.payload ->> 'format', 'agentdb.checkpoint.v1') IS DISTINCT FROM 'agentdb.checkpoint.v1' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint compatibility');
  END IF;
  v_prior := v_checkpoint.execution_id;
  IF v_prior IS NULL THEN
    SELECT e.execution_id INTO v_prior
      FROM core.executions e
     WHERE e.tenant_id = v_tenant AND e.attempt_id = v_checkpoint.attempt_id
     ORDER BY e.created_at DESC LIMIT 1;
  END IF;
  SELECT d.dispatch_id INTO v_old_dispatch FROM core.queue_dispatches d
   WHERE d.tenant_id = v_tenant AND d.work_item_id = v_prior_work.work_item_id
   ORDER BY d.created_at DESC LIMIT 1;
  IF v_old_dispatch IS NOT NULL THEN
    UPDATE core.queue_dispatches SET lifecycle = 'obsolete'
     WHERE tenant_id = v_tenant AND dispatch_id = v_old_dispatch
       AND lifecycle IN ('pending', 'published');
  END IF;
  v_created := core.create_work_with_dispatch(
    v_tenant, p_work_item_id, p_dispatch_id, 'task', NULL, v_task.case_id, p_task_id,
    v_prior_work.pool_id, v_prior_work.generation + 1,
    v_prior_work.root_work_item_id, v_prior_work.work_item_id, v_old_dispatch,
    v_checkpoint.checkpoint_id, v_prior,
    jsonb_build_object('taskId', p_task_id), 'parked');
  PERFORM core.append_event(v_tenant, gen_random_uuid(), 'work.resumed',
    jsonb_build_object(
      'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
      'checkpointId', v_checkpoint.checkpoint_id,
      'manifestId', v_context ->> 'manifestId', 'snapshotId', v_context ->> 'snapshotId',
      'rootWorkItemId', v_created ->> 'rootWorkItemId',
      'supersedesWorkItemId', v_prior_work.work_item_id),
    v_task.case_id, 'subject', v_task.case_id, p_idempotency_key, NULL, NULL);
  v_result := jsonb_build_object(
    'taskId', p_task_id, 'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
    'checkpointId', v_checkpoint.checkpoint_id, 'parentShape', 'task',
    'rootWorkItemId', v_created ->> 'rootWorkItemId',
    'supersedesWorkItemId', v_prior_work.work_item_id,
    'manifestId', v_context ->> 'manifestId', 'snapshotId', v_context ->> 'snapshotId',
    'contextSha256', v_context ->> 'sha256');
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'tasks.resume', p_idempotency_key, 200, v_result, 'work', p_work_item_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
CREATE OR REPLACE FUNCTION core.cmd_complete_attempt(
  p_attempt_id uuid, p_generation integer, p_result_sha256 text,
  p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE; v_work core.work_items%ROWTYPE;
  v_art_id uuid; v_digest bytea; v_result jsonb; v_subject uuid;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  v_digest := core.require_sha256(p_result_sha256);
  v_art_id := core.lock_finalized_artifact(v_attempt.tenant_id, NULL, v_digest);
  v_subject := COALESCE(v_work.run_id, v_work.case_id);
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art_id, v_subject, 'result');
  END IF;
  UPDATE core.work_attempts SET lifecycle = 'succeeded', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items SET lifecycle = 'settled', settlement_kind = 'succeeded',
         version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs SET lifecycle = 'succeeded', result_artifact_id = v_art_id,
           version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND run_id = v_work.run_id;
    PERFORM core.append_event(v_attempt.tenant_id, gen_random_uuid(), 'work.settled',
      jsonb_build_object('resultArtifactId', v_art_id, 'settlementKind', 'succeeded'),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key, NULL, NULL);
    PERFORM core.append_event(v_attempt.tenant_id, gen_random_uuid(), 'run.succeeded',
      jsonb_build_object('runId', v_work.run_id),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key || ':run', NULL, NULL);
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'runId', v_work.run_id, 'resultArtifactId', v_art_id,
    'lifecycle', 'succeeded', 'settlementKind', 'succeeded',
    'rootWorkItemId', v_work.root_work_item_id,
    'jobId', core.queue_job_id(v_attempt.dispatch_id));
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
CREATE OR REPLACE FUNCTION core.cmd_fail_attempt(
  p_attempt_id uuid, p_generation integer, p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE; v_work core.work_items%ROWTYPE; v_result jsonb;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.fail', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.work_attempts SET lifecycle = 'failed', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items SET lifecycle = 'settled', settlement_kind = 'failed',
         version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs SET lifecycle = 'failed', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND run_id = v_work.run_id;
    PERFORM core.append_event(v_attempt.tenant_id, gen_random_uuid(), 'run.failed',
      jsonb_build_object('attemptId', p_attempt_id),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key, NULL, NULL);
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'lifecycle', 'failed', 'settlementKind', 'failed',
    'rootWorkItemId', v_work.root_work_item_id, 'runId', v_work.run_id);
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.fail', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea)
  TO agentdb_api, agentdb_coordinator;
UPDATE core.component_versions
   SET version = '000074__work_lineage_settlement_kind', recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = '83dd2c43b4e0ac927ee56b2dab2bd2b5c612e5cb55c2a93c0cdfe1a666b2b80e',
       recorded_at = now()
 WHERE component = 'openapi';
