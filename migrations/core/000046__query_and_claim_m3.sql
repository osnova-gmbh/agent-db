-- Case-aware query acceptance and claim/execution routing for task-only work.

DROP FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea);

CREATE FUNCTION core.cmd_accept_query(
  p_run_id uuid,
  p_work_item_id uuid,
  p_dispatch_id uuid,
  p_grant_id uuid,
  p_input_sha256 text,
  p_input_text text,
  p_installation_id uuid,
  p_idempotency_key text,
  p_request_hash bytea,
  p_case_id uuid DEFAULT NULL,
  p_task_id uuid DEFAULT NULL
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
  v_workspace uuid;
  v_stream uuid;
  v_event uuid := gen_random_uuid();
  v_routes integer;
  v_inst uuid;
  v_def uuid;
  v_ver uuid;
  v_dep uuid;
  v_pool uuid;
  v_digest bytea;
  v_artifact uuid := gen_random_uuid();
  v_job text;
  v_result jsonb;
  v_shape text := 'run';
  v_task core.tasks%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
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
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = v_tenant AND is_default AND lifecycle = 'active';
  IF v_workspace IS NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  SELECT count(*) INTO v_routes
    FROM core.agent_installations i
    JOIN core.agent_deployments d
      ON d.tenant_id = i.tenant_id AND d.installation_id = i.installation_id AND d.status = 'active'
    JOIN core.deployment_pools p ON p.pool_id = d.pool_id AND p.status = 'active'
    JOIN core.agent_versions v ON v.version_id = i.version_id AND v.status = 'published'
   WHERE i.tenant_id = v_tenant AND i.status = 'active'
     AND (p_installation_id IS NULL OR i.installation_id = p_installation_id)
     AND i.definition_id = d.definition_id AND i.version_id = d.version_id
     AND i.definition_id = p.definition_id AND i.version_id = p.version_id
     AND i.executable_sha256 = v.executable_sha256 AND i.manifest_sha256 = v.manifest_sha256
     AND p.executable_sha256 = v.executable_sha256 AND p.manifest_sha256 = v.manifest_sha256;
  IF v_routes = 0 THEN PERFORM core.fail_closed('route_not_found', 'no authorized route'); END IF;
  IF v_routes > 1 THEN PERFORM core.fail_closed('ambiguous_route', 'multiple authorized routes'); END IF;
  SELECT i.installation_id, i.definition_id, i.version_id, d.deployment_id, d.pool_id
    INTO v_inst, v_def, v_ver, v_dep, v_pool
    FROM core.agent_installations i
    JOIN core.agent_deployments d
      ON d.tenant_id = i.tenant_id AND d.installation_id = i.installation_id AND d.status = 'active'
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
  ) VALUES (
    v_tenant, p_run_id, v_workspace, v_inst, v_def, v_ver, v_dep, v_pool, 'queued', v_artifact
  );
  INSERT INTO core.run_access_grants (tenant_id, grant_id, run_id, principal_id, permissions)
  VALUES (v_tenant, p_grant_id, p_run_id, v_actor,
    ARRAY['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']);
  INSERT INTO core.work_items (
    tenant_id, work_item_id, parent_shape, run_id, case_id, task_id, pool_id, lifecycle, generation
  ) VALUES (
    v_tenant, p_work_item_id, v_shape, p_run_id, p_case_id, p_task_id, v_pool, 'queued', 1
  );
  v_job := core.queue_job_id(p_dispatch_id);
  INSERT INTO core.queue_dispatches (
    tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle
  ) VALUES (v_tenant, p_dispatch_id, p_work_item_id, 'agentdb.work', v_job, 1, 'pending');
  INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
  VALUES (v_tenant, gen_random_uuid(), v_artifact, p_run_id, 'query_input');
  INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
  VALUES (v_tenant, p_run_id, 'run:' || p_run_id::text, 0, decode(repeat('00', 32), 'hex'));
  SELECT stream_id INTO v_stream FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_key = 'tenant-audit' FOR UPDATE;
  PERFORM core.append_event(
    v_tenant, v_event, 'query.accepted',
    jsonb_build_object('runId', p_run_id, 'dispatchId', p_dispatch_id, 'parentShape', v_shape),
    p_run_id, 'subject', v_stream, p_idempotency_key, NULL, NULL
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'query.accepted',
    jsonb_build_object('runId', p_run_id),
    p_run_id, 'subject', p_run_id, p_idempotency_key || ':run', NULL, NULL
  );
  PERFORM core.write_outbox_dest(
    v_tenant, 'queue.publication',
    jsonb_build_object(
      'kind', 'queue.publication', 'dispatchId', p_dispatch_id, 'jobId', v_job,
      'queueName', 'agentdb.work', 'workItemId', p_work_item_id, 'runId', p_run_id
    )
  );
  v_result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1, 'parentShape', v_shape,
    'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
    'links', jsonb_build_object(
      'self', '/v1/runs/' || p_run_id::text,
      'events', '/v1/runs/' || p_run_id::text || '/events',
      'result', '/v1/runs/' || p_run_id::text || '/result'
    )
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'queries.accept', p_idempotency_key, 202, v_result, 'run', p_run_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;
