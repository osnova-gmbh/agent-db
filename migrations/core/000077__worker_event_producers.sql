-- WS1-T04: migrate run/work/attempt/execution event producers to append_event_attributed.

CREATE FUNCTION core.append_work_shape_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_parent_shape text,
  p_run_id uuid,
  p_case_id uuid,
  p_task_id uuid,
  p_execution_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_audit uuid;
  v_links jsonb;
  v_streams jsonb;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  IF p_parent_shape = 'run' THEN
    v_links := jsonb_build_array(
      jsonb_build_object('objectId', p_run_id, 'roleName', 'subject')
    );
    v_streams := jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object('streamId', p_run_id, 'streamKey', 'run:' || p_run_id::text)
    );
  ELSIF p_parent_shape = 'task' THEN
    v_links := jsonb_build_array(
      jsonb_build_object('objectId', p_task_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_case_id, 'roleName', 'context')
    );
    v_streams := jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text),
      jsonb_build_object('streamId', p_task_id, 'streamKey', 'task:' || p_task_id::text)
    );
  ELSIF p_parent_shape = 'run_plus_task' THEN
    v_links := jsonb_build_array(
      jsonb_build_object('objectId', p_run_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_task_id, 'roleName', 'task'),
      jsonb_build_object('objectId', p_case_id, 'roleName', 'case')
    );
    v_streams := jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object('streamId', p_run_id, 'streamKey', 'run:' || p_run_id::text),
      jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text),
      jsonb_build_object('streamId', p_task_id, 'streamKey', 'task:' || p_task_id::text)
    );
  ELSE
    PERFORM core.fail_closed('validation_failed', 'parent shape');
  END IF;
  IF p_execution_id IS NOT NULL THEN
    v_streams := v_streams || jsonb_build_array(
      jsonb_build_object(
        'streamId', p_execution_id,
        'streamKey', 'execution:' || p_execution_id::text
      )
    );
  END IF;
  PERFORM core.append_event_attributed(
    p_tenant_id, p_event_id, p_type_key, 1, p_payload,
    v_links, v_streams,
    'internal', 1, 1, 1,
    NULL, p_idempotency_key, p_source_identity, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_work_shape_attributed_event(
  uuid, uuid, text, jsonb, text, uuid, uuid, uuid, uuid, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_work_shape_attributed_event(
  uuid, uuid, text, jsonb, text, uuid, uuid, uuid, uuid, text, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_work_shape_attributed_event(
  uuid, uuid, text, jsonb, text, uuid, uuid, uuid, uuid, text, text, uuid
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.latest_attempt_execution_id(p_tenant_id uuid, p_attempt_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT execution_id
    FROM core.executions
   WHERE tenant_id = p_tenant_id AND attempt_id = p_attempt_id
   ORDER BY created_at DESC, execution_id DESC
   LIMIT 1;
$$;
ALTER FUNCTION core.latest_attempt_execution_id(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.latest_attempt_execution_id(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.latest_attempt_execution_id(uuid, uuid)
  FROM agentdb_api, agentdb_coordinator;

INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
SELECT e.tenant_id, e.execution_id, 'execution:' || e.execution_id::text, 0, decode(repeat('00', 32), 'hex')
  FROM core.executions e
 WHERE NOT EXISTS (
   SELECT 1 FROM core.event_streams es
    WHERE es.tenant_id = e.tenant_id AND es.stream_id = e.execution_id
 );

CREATE OR REPLACE FUNCTION core.cmd_accept_query(
  p_run_id uuid, p_work_item_id uuid, p_dispatch_id uuid, p_grant_id uuid,
  p_input_sha256 text, p_input_text text, p_installation_id uuid,
  p_idempotency_key text, p_request_hash bytea,
  p_case_id uuid DEFAULT NULL, p_task_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_actor uuid := core.current_principal_id(); v_tenant uuid := core.current_tenant_id();
  v_workspace uuid; v_routes integer;
  v_inst uuid; v_def uuid; v_ver uuid; v_dep uuid; v_pool uuid; v_digest bytea;
  v_artifact uuid; v_created jsonb; v_result jsonb; v_shape text := 'run';
  v_task core.tasks%ROWTYPE; v_outbox jsonb;
BEGIN
  PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF (p_case_id IS NULL) <> (p_task_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'case and task required together');
  END IF;
  IF p_input_sha256 IS NULL AND p_input_text IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'input required');
  END IF;
  IF p_input_text IS NOT NULL AND p_input_text = '' THEN
    PERFORM core.fail_closed('validation_failed', 'input required');
  END IF;
  IF p_input_sha256 IS NOT NULL AND p_input_text IS NOT NULL THEN
    v_digest := core.require_sha256(p_input_sha256);
    IF v_digest <> sha256(convert_to(p_input_text, 'UTF8')) THEN
      PERFORM core.fail_closed('validation_failed', 'input digest mismatch');
    END IF;
  ELSIF p_input_sha256 IS NOT NULL THEN
    v_digest := core.require_sha256(p_input_sha256);
  ELSE
    v_digest := sha256(convert_to(p_input_text, 'UTF8'));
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
    JOIN core.agent_deployments d
      ON d.tenant_id = i.tenant_id AND d.installation_id = i.installation_id AND d.status = 'active'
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
    JOIN core.agent_deployments d
      ON d.tenant_id = i.tenant_id AND d.installation_id = i.installation_id AND d.status = 'active'
    JOIN core.deployment_pools p ON p.pool_id = d.pool_id AND p.status = 'active'
    JOIN core.agent_versions v ON v.version_id = i.version_id AND v.status = 'published'
   WHERE i.tenant_id = v_tenant AND i.status = 'active'
     AND (p_installation_id IS NULL OR i.installation_id = p_installation_id)
     AND i.definition_id = d.definition_id AND i.version_id = d.version_id
     AND i.executable_sha256 = v.executable_sha256 AND i.manifest_sha256 = v.manifest_sha256
     AND p.executable_sha256 = v.executable_sha256 AND p.manifest_sha256 = v.manifest_sha256;
  v_artifact := core.lock_finalized_artifact(v_tenant, NULL, v_digest);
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
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'query.accepted',
    jsonb_build_object(
      'runId', p_run_id, 'workItemId', p_work_item_id,
      'dispatchId', p_dispatch_id, 'parentShape', v_shape),
    v_shape, p_run_id, p_case_id, p_task_id,
    NULL, p_idempotency_key, NULL, NULL
  );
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

CREATE OR REPLACE FUNCTION core.cmd_claim_work(
  p_attempt_id uuid,
  p_dispatch_id uuid,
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
  v_dispatch core.queue_dispatches%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_current core.work_attempts%ROWTYPE;
  v_token_secret bytea;
  v_token_hash bytea;
  v_tenant uuid;
  v_lifecycle text;
  v_pool uuid;
  v_result jsonb;
  v_lease timestamptz;
  v_count integer;
BEGIN
  PERFORM core.require_scope('worker');
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.claims', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'claim replay requires rotation');
  END IF;
  IF p_dispatch_id IS NULL THEN
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker AND pw.status = 'active'
     WHERE d.lifecycle IN ('pending', 'published') AND w.lifecycle = 'queued'
     ORDER BY d.created_at, d.dispatch_id
     LIMIT 1
     FOR UPDATE OF d;
  ELSE
    SELECT count(*) INTO v_count
      FROM core.queue_dispatches d
      JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker AND pw.status = 'active'
     WHERE d.dispatch_id = p_dispatch_id
       AND d.lifecycle IN ('pending', 'published')
       AND w.lifecycle = 'queued';
    IF v_count = 0 THEN PERFORM core.fail_closed('not_found', 'dispatch'); END IF;
    IF v_count > 1 THEN PERFORM core.fail_closed('not_found', 'dispatch'); END IF;
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker AND pw.status = 'active'
     WHERE d.dispatch_id = p_dispatch_id
       AND d.lifecycle IN ('pending', 'published')
       AND w.lifecycle = 'queued'
     FOR UPDATE OF d;
  END IF;
  IF v_dispatch.dispatch_id IS NULL THEN PERFORM core.fail_closed('not_found', 'dispatch'); END IF;
  IF v_dispatch.lifecycle NOT IN ('pending', 'published') THEN
    PERFORM core.fail_closed('invalid_transition', 'dispatch');
  END IF;
  v_tenant := v_dispatch.tenant_id;
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = v_tenant;
  IF v_lifecycle IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_tenant AND work_item_id = v_dispatch.work_item_id FOR UPDATE;
  IF v_work.work_item_id IS NULL
     OR v_work.work_item_id IS DISTINCT FROM v_dispatch.work_item_id THEN
    PERFORM core.fail_closed('validation_failed', 'dispatch work mismatch');
  END IF;
  SELECT COALESCE(r.pool_id, v_work.pool_id) INTO v_pool
    FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id = w.tenant_id AND r.run_id = w.run_id
   WHERE w.tenant_id = v_tenant AND w.work_item_id = v_work.work_item_id;
  IF v_pool IS NULL THEN PERFORM core.fail_closed('route_not_found', 'pool'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.pool_workers pw
     WHERE pw.pool_id = v_pool AND pw.principal_id = v_worker AND pw.status = 'active'
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'pool worker');
  END IF;
  IF v_work.current_attempt_id IS NOT NULL THEN
    SELECT * INTO v_current FROM core.work_attempts
     WHERE tenant_id = v_tenant AND attempt_id = v_work.current_attempt_id;
    IF v_current.lifecycle = 'active' AND v_current.worker_principal_id = v_worker THEN
      PERFORM core.fail_closed('invalid_transition', 'active attempt requires idempotency replay');
    END IF;
    IF v_current.lifecycle = 'active' THEN
      PERFORM core.fail_closed('invalid_transition', 'already claimed');
    END IF;
  END IF;
  IF v_work.lifecycle <> 'queued' THEN
    PERFORM core.fail_closed('invalid_transition', v_work.lifecycle);
  END IF;
  v_lease := core.now() + interval '15 minutes';
  v_token_secret := core.gen_bearer_secret_32();
  v_token_hash := core.hash_attempt_token(v_token_secret);
  v_result := core.claim_assemble_resource(
    v_tenant, v_work, v_dispatch, p_attempt_id, v_work.generation,
    encode(v_token_secret, 'hex'), v_lease
  );
  INSERT INTO core.work_attempts (
    tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
    generation, token_hash, lease_expires_at, lifecycle
  ) VALUES (
    v_tenant, p_attempt_id, v_work.work_item_id, v_dispatch.dispatch_id, v_worker,
    v_work.generation, v_token_hash, v_lease, 'active'
  );
  UPDATE core.work_items
     SET lifecycle = 'claimed', current_attempt_id = p_attempt_id,
         version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND work_item_id = v_work.work_item_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'running', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND run_id = v_work.run_id AND lifecycle IN ('accepted', 'queued');
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'work.claimed',
    jsonb_build_object(
      'workItemId', v_work.work_item_id, 'dispatchId', v_dispatch.dispatch_id,
      'attemptId', p_attempt_id, 'generation', v_work.generation),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    NULL, p_idempotency_key, NULL, NULL
  );
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.claims', p_idempotency_key, 201,
    core.claim_redact_for_idempotency(v_result), 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_start_execution(
  p_execution_id uuid,
  p_attempt_id uuid,
  p_generation integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  INSERT INTO core.executions (
    tenant_id, execution_id, attempt_id, work_item_id, run_id, lifecycle,
    checkpoint_id, prior_execution_id
  ) VALUES (
    v_attempt.tenant_id, p_execution_id, p_attempt_id, v_attempt.work_item_id, v_work.run_id,
    'running', v_work.resume_checkpoint_id, v_work.prior_execution_id
  );
  INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
  VALUES (
    v_attempt.tenant_id, p_execution_id, 'execution:' || p_execution_id::text,
    0, decode(repeat('00', 32), 'hex')
  );
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, gen_random_uuid(), 'execution.started',
    jsonb_strip_nulls(jsonb_build_object(
      'executionId', p_execution_id, 'attemptId', p_attempt_id,
      'workItemId', v_attempt.work_item_id,
      'checkpointId', v_work.resume_checkpoint_id,
      'priorExecutionId', v_work.prior_execution_id)),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    p_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'executionId', p_execution_id, 'attemptId', p_attempt_id, 'lifecycle', 'running',
    'checkpointId', v_work.resume_checkpoint_id, 'priorExecutionId', v_work.prior_execution_id
  );
END;
$$;
ALTER FUNCTION core.cmd_start_execution(uuid, uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_start_execution(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_start_execution(uuid, uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_record_evidence(
  p_execution_id uuid,
  p_generation integer,
  p_sha256 text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_exec core.executions%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_art_id uuid;
  v_digest bytea;
  v_subject uuid;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id;
  v_subject := COALESCE(v_exec.run_id, v_work.case_id);
  v_digest := core.require_sha256(p_sha256);
  v_art_id := core.lock_finalized_artifact(v_attempt.tenant_id, NULL, v_digest);
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art_id, v_subject, 'evidence');
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, gen_random_uuid(), 'execution.evidence',
    jsonb_build_object(
      'executionId', p_execution_id, 'attemptId', v_exec.attempt_id,
      'workItemId', v_exec.work_item_id, 'artifactId', v_art_id),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    p_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('executionId', p_execution_id, 'artifactId', v_art_id, 'sha256', p_sha256);
END;
$$;
ALTER FUNCTION core.cmd_record_evidence(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_evidence(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_evidence(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_finish_execution(
  p_execution_id uuid,
  p_generation integer,
  p_lifecycle text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_exec core.executions%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id FOR UPDATE;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id;
  IF p_lifecycle NOT IN ('succeeded', 'failed', 'interrupted') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.executions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_exec.tenant_id AND execution_id = p_execution_id;
  PERFORM core.append_work_shape_attributed_event(
    v_exec.tenant_id, gen_random_uuid(), 'execution.finished',
    jsonb_build_object(
      'executionId', p_execution_id, 'attemptId', v_exec.attempt_id,
      'workItemId', v_exec.work_item_id, 'lifecycle', p_lifecycle),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    p_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('executionId', p_execution_id, 'lifecycle', p_lifecycle);
END;
$$;
ALTER FUNCTION core.cmd_finish_execution(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_execution(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_execution(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_complete_attempt(
  p_attempt_id uuid, p_generation integer, p_result_sha256 text,
  p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb; v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE; v_work core.work_items%ROWTYPE;
  v_art_id uuid; v_digest bytea; v_result jsonb; v_subject uuid;
  v_settled_event uuid := gen_random_uuid();
  v_execution_id uuid;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  v_execution_id := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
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
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, v_settled_event, 'work.settled',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', v_work.work_item_id, 'dispatchId', v_attempt.dispatch_id,
      'attemptId', p_attempt_id, 'settlementKind', 'succeeded',
      'resultArtifactId', v_art_id, 'executionId', v_execution_id)),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    v_execution_id, p_idempotency_key, NULL, NULL
  );
  IF v_work.run_id IS NOT NULL THEN
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, gen_random_uuid(), 'run.succeeded',
      jsonb_strip_nulls(jsonb_build_object(
        'runId', v_work.run_id, 'workItemId', v_work.work_item_id,
        'attemptId', p_attempt_id, 'executionId', v_execution_id)),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      v_execution_id, p_idempotency_key || ':run', NULL, v_settled_event
    );
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'runId', v_work.run_id, 'resultArtifactId', v_art_id,
    'lifecycle', 'succeeded', 'settlementKind', 'succeeded',
    'rootWorkItemId', v_work.root_work_item_id,
    'jobId', core.queue_job_id(v_attempt.dispatch_id)
  );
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
  v_settled_event uuid := gen_random_uuid();
  v_execution_id uuid;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.fail', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  v_execution_id := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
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
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, v_settled_event, 'work.settled',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', v_work.work_item_id, 'dispatchId', v_attempt.dispatch_id,
      'attemptId', p_attempt_id, 'settlementKind', 'failed',
      'executionId', v_execution_id)),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    v_execution_id, p_idempotency_key, NULL, NULL
  );
  IF v_work.run_id IS NOT NULL THEN
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, gen_random_uuid(), 'run.failed',
      jsonb_strip_nulls(jsonb_build_object(
        'runId', v_work.run_id, 'workItemId', v_work.work_item_id,
        'attemptId', p_attempt_id, 'executionId', v_execution_id)),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      v_execution_id, p_idempotency_key || ':run', NULL, v_settled_event
    );
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'lifecycle', 'failed', 'settlementKind', 'failed',
    'rootWorkItemId', v_work.root_work_item_id, 'runId', v_work.run_id
  );
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.fail', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_park_attempt(p_attempt_id uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_checkpoint uuid := gen_random_uuid();
  v_waiting boolean := false;
  v_execution_id uuid;
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id
   FOR UPDATE;
  v_execution_id := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
  SELECT EXISTS (
    SELECT 1 FROM core.waits w
     WHERE w.tenant_id = v_work.tenant_id AND w.lifecycle = 'pending'
       AND (w.case_id = v_work.case_id OR w.task_id = v_work.task_id)
  ) INTO v_waiting;
  INSERT INTO core.checkpoints (tenant_id, checkpoint_id, attempt_id, payload, format_version)
  VALUES (
    v_attempt.tenant_id, v_checkpoint, p_attempt_id,
    jsonb_build_object('format', 'agentdb.checkpoint.v1', 'parked', true), 1
  );
  UPDATE core.work_attempts
     SET lifecycle = 'parked', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  IF v_waiting THEN
    UPDATE core.work_items
       SET lifecycle = 'parked',
           current_attempt_id = NULL,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
    UPDATE core.queue_dispatches
       SET lifecycle = 'obsolete'
     WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  ELSE
    UPDATE core.work_items
       SET lifecycle = 'queued',
           current_attempt_id = NULL,
           generation = generation + 1,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, gen_random_uuid(), 'work.parked',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', v_work.work_item_id, 'dispatchId', v_attempt.dispatch_id,
      'attemptId', p_attempt_id, 'checkpointId', v_checkpoint,
      'waiting', v_waiting, 'executionId', v_execution_id)),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    v_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'attemptId', p_attempt_id, 'lifecycle', 'parked',
    'checkpointId', v_checkpoint, 'waiting', v_waiting
  );
END;
$$;
ALTER FUNCTION core.cmd_park_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_create_checkpoint(
  p_checkpoint_id uuid,
  p_execution_id uuid,
  p_generation integer,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_exec core.executions%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_format text;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id;
  v_format := p_payload ->> 'format';
  IF v_format IS DISTINCT FROM 'agentdb.checkpoint.v1' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint format');
  END IF;
  INSERT INTO core.checkpoints (
    tenant_id, checkpoint_id, attempt_id, execution_id, payload, format_version
  ) VALUES (
    v_attempt.tenant_id, p_checkpoint_id, v_exec.attempt_id, p_execution_id, p_payload, 1
  );
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, gen_random_uuid(), 'checkpoint.created',
    jsonb_build_object(
      'checkpointId', p_checkpoint_id, 'executionId', p_execution_id,
      'attemptId', v_exec.attempt_id, 'workItemId', v_exec.work_item_id),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    p_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'checkpointId', p_checkpoint_id, 'executionId', p_execution_id, 'format', v_format
  );
END;
$$;
ALTER FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb)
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
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'work.resumed',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
      'checkpointId', v_checkpoint.checkpoint_id,
      'manifestId', v_context ->> 'manifestId', 'snapshotId', v_context ->> 'snapshotId',
      'rootWorkItemId', v_created ->> 'rootWorkItemId',
      'supersedesWorkItemId', v_prior_work.work_item_id,
      'priorExecutionId', v_prior)),
    'task', NULL, v_task.case_id, p_task_id,
    NULL, p_idempotency_key, NULL, NULL
  );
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

CREATE OR REPLACE FUNCTION core.cmd_cancel_run(
  p_run_id uuid,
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
  v_tenant uuid;
  v_row core.runs%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.cancel');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'runs.cancel', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_row FROM core.runs WHERE tenant_id = v_tenant AND run_id = p_run_id FOR UPDATE;
  IF v_row.run_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  IF p_expected_version IS DISTINCT FROM v_row.version THEN
    PERFORM core.fail_closed('version_conflict', 'run version');
  END IF;
  IF v_row.lifecycle IN ('succeeded', 'failed', 'cancelled') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.runs
     SET lifecycle = 'cancelled', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND run_id = p_run_id;
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'run.cancelled',
    jsonb_build_object('runId', p_run_id),
    'run', p_run_id, NULL, NULL,
    NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('runId', p_run_id, 'lifecycle', 'cancelled', 'version', v_row.version + 1);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'runs.cancel', p_idempotency_key, 200, v_result, 'run', p_run_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_grant_run_access(
  p_grant_id uuid,
  p_run_id uuid,
  p_principal_id uuid,
  p_permissions text[],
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
  v_tenant uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.grant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'runs.grants.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  INSERT INTO core.run_access_grants (tenant_id, grant_id, run_id, principal_id, permissions)
  VALUES (v_tenant, p_grant_id, p_run_id, p_principal_id, p_permissions);
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'run.grant.created',
    jsonb_build_object('grantId', p_grant_id),
    'run', p_run_id, NULL, NULL,
    NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('grantId', p_grant_id, 'principalId', p_principal_id, 'permissions', p_permissions);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'runs.grants.create', p_idempotency_key, 201, v_result, 'grant', p_grant_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_grant_run_access(uuid, uuid, uuid, text[], text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_grant_run_access(uuid, uuid, uuid, text[], text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_grant_run_access(uuid, uuid, uuid, text[], text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_revoke_run_grant(
  p_run_id uuid,
  p_grant_id uuid,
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
  v_tenant uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.grant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'runs.grants.revoke', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  UPDATE core.run_access_grants
     SET revoked_at = core.now(), version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND grant_id = p_grant_id AND run_id = p_run_id AND revoked_at IS NULL;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'grant');
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'run.grant.revoked',
    jsonb_build_object('grantId', p_grant_id),
    'run', p_run_id, NULL, NULL,
    NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('grantId', p_grant_id, 'revoked', true);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'runs.grants.revoke', p_idempotency_key, 200, v_result, 'grant', p_grant_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_revoke_run_grant(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_revoke_run_grant(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_revoke_run_grant(uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_expire_stale_work_attempts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_new_dispatch uuid;
  v_source text;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_attempt IN
    SELECT a.*
      FROM core.work_attempts a
      JOIN core.work_items w
        ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
     WHERE a.lifecycle = 'active'
       AND a.lease_expires_at <= clock_timestamp()
       AND w.current_attempt_id = a.attempt_id
     ORDER BY a.lease_expires_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
     FOR UPDATE OF a SKIP LOCKED
  LOOP
    SELECT * INTO v_work FROM core.work_items
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
    UPDATE core.executions
       SET lifecycle = 'interrupted', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'running';
    UPDATE core.work_attempts
       SET lifecycle = 'expired', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'active';
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    UPDATE core.work_items
       SET lifecycle = 'queued',
           current_attempt_id = NULL,
           generation = generation + 1,
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id
       AND current_attempt_id = v_attempt.attempt_id;
    v_new_dispatch := gen_random_uuid();
    PERFORM core.cmd_replace_dispatch(v_attempt.dispatch_id, v_new_dispatch);
    v_source := 'worker:attempt.expired:' || v_attempt.attempt_id::text || ':' || v_attempt.generation::text;
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, gen_random_uuid(), 'attempt.expired',
      jsonb_build_object(
        'workItemId', v_work.work_item_id, 'attemptId', v_attempt.attempt_id,
        'dispatchId', v_attempt.dispatch_id,
        'replacementDispatchId', v_new_dispatch, 'generation', v_attempt.generation),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      NULL, NULL, v_source, NULL
    );
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'attemptId', v_attempt.attempt_id,
      'replacementDispatchId', v_new_dispatch
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_expire_stale_work_attempts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_expire_stale_work_attempts(integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_expire_stale_work_attempts(integer)
  TO agentdb_coordinator;

-- WS1-T04 carryover: 000068 cmd_claim_due_timers still used legacy append_event; fix in 000077.
CREATE OR REPLACE FUNCTION core.cmd_claim_due_timers(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_timer core.timers%ROWTYPE;
  v_wait core.waits%ROWTYPE;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_wait IN
    SELECT w.*
      FROM core.waits w
      JOIN core.timers t ON t.tenant_id = w.tenant_id AND t.wait_id = w.wait_id
     WHERE w.lifecycle = 'pending'
       AND w.kind = 'time'
       AND t.lifecycle = 'scheduled'
       AND t.due_at <= core.now()
     ORDER BY t.due_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
     FOR UPDATE OF w SKIP LOCKED
  LOOP
    SELECT * INTO v_timer
      FROM core.timers
     WHERE tenant_id = v_wait.tenant_id AND timer_id = (
       SELECT timer_id FROM core.timers
        WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id AND lifecycle = 'scheduled'
        ORDER BY due_at LIMIT 1
     )
     FOR UPDATE;
    IF v_timer.timer_id IS NULL OR v_timer.lifecycle <> 'scheduled' THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_wait
      FROM core.waits
     WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id
     FOR UPDATE;
    IF v_wait.lifecycle <> 'pending' THEN
      CONTINUE;
    END IF;
    UPDATE core.waits
       SET lifecycle = 'expired', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id
       AND lifecycle = 'pending';
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    UPDATE core.timers
       SET lifecycle = 'fired', fired_at = core.now()
     WHERE tenant_id = v_timer.tenant_id AND timer_id = v_timer.timer_id
       AND lifecycle = 'scheduled';
    PERFORM core.append_wait_attributed_event(
      v_wait.tenant_id, gen_random_uuid(), 'timer.fired',
      jsonb_build_object('waitId', v_wait.wait_id),
      v_wait.case_id, v_wait.task_id, NULL,
      'case-task:timer.fired:' || v_wait.wait_id::text
    );
    PERFORM core.append_wait_attributed_event(
      v_wait.tenant_id, gen_random_uuid(), 'wait.expired',
      jsonb_build_object('waitId', v_wait.wait_id),
      v_wait.case_id, v_wait.task_id, NULL,
      'case-task:wait.expired:' || v_wait.wait_id::text
    );
    IF NOT EXISTS (
      SELECT 1 FROM core.waits
       WHERE tenant_id = v_wait.tenant_id AND case_id = v_wait.case_id AND lifecycle = 'pending'
    ) THEN
      UPDATE core.cases
         SET lifecycle = 'open', version = version + 1, updated_at = core.now()
       WHERE tenant_id = v_wait.tenant_id AND case_id = v_wait.case_id AND lifecycle = 'waiting';
    END IF;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'timerId', v_timer.timer_id, 'waitId', v_wait.wait_id, 'caseId', v_wait.case_id
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_due_timers(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_due_timers(integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_claim_due_timers(integer) TO agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000077__worker_event_producers',
       recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = 'e8c8cdeb475e9b8b5f5e63fa6480e3f554c8df4df5c886a1b5ffb7e968781d20',
       recorded_at = now()
 WHERE component = 'openapi';
