-- WS2-T04: atomic pre-case triage admission.

ALTER TABLE core.case_intakes
  ADD COLUMN triage_run_id uuid,
  ADD COLUMN triage_work_item_id uuid,
  ADD COLUMN triage_dispatch_id uuid,
  ADD CONSTRAINT case_intakes_triage_binding_check CHECK (
    (triage_run_id IS NULL AND triage_work_item_id IS NULL AND triage_dispatch_id IS NULL)
    OR
    (triage_run_id IS NOT NULL AND triage_work_item_id IS NOT NULL AND triage_dispatch_id IS NOT NULL)
  ),
  ADD CONSTRAINT case_intakes_triage_run_fk
    FOREIGN KEY (tenant_id, triage_run_id) REFERENCES core.runs (tenant_id, run_id),
  ADD CONSTRAINT case_intakes_triage_work_fk
    FOREIGN KEY (tenant_id, triage_work_item_id)
      REFERENCES core.work_items (tenant_id, work_item_id),
  ADD CONSTRAINT case_intakes_triage_dispatch_fk
    FOREIGN KEY (tenant_id, triage_dispatch_id)
      REFERENCES core.queue_dispatches (tenant_id, dispatch_id);

CREATE UNIQUE INDEX case_intakes_triage_run_uidx
  ON core.case_intakes (tenant_id, triage_run_id)
  WHERE triage_run_id IS NOT NULL;

INSERT INTO core.event_types (type_key, display_name)
VALUES ('intake.triage.admitted', 'Case intake admitted to triage')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.event_type_versions (type_key, type_version, contract)
VALUES (
  'intake.triage.admitted',
  1,
  '{"version":1,"typeKey":"intake.triage.admitted"}'::jsonb
)
ON CONFLICT (type_key, type_version) DO NOTHING;

CREATE FUNCTION core.resolve_intake_route(p_installation_id uuid DEFAULT NULL)
RETURNS TABLE (
  installation_id uuid,
  definition_id uuid,
  version_id uuid,
  deployment_id uuid,
  pool_id uuid
)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_routes integer;
BEGIN
  SELECT count(*) INTO v_routes
    FROM core.agent_installations i
    JOIN core.agent_deployments d
      ON d.tenant_id = i.tenant_id
     AND d.installation_id = i.installation_id
     AND d.definition_id = i.definition_id
     AND d.version_id = i.version_id
     AND d.status = 'active'
    JOIN core.deployment_pools p
      ON p.pool_id = d.pool_id
     AND p.status = 'active'
    JOIN core.agent_versions v
      ON v.version_id = i.version_id
     AND v.status = 'published'
   WHERE i.tenant_id = core.current_tenant_id()
     AND i.status = 'active'
     AND (p_installation_id IS NULL OR i.installation_id = p_installation_id)
     AND i.executable_sha256 = v.executable_sha256
     AND i.manifest_sha256 = v.manifest_sha256
     AND p.executable_sha256 = v.executable_sha256
     AND p.manifest_sha256 = v.manifest_sha256;
  IF v_routes = 0 THEN
    PERFORM core.fail_closed('route_not_found', 'no authorized route');
  END IF;
  IF v_routes > 1 THEN
    PERFORM core.fail_closed('ambiguous_route', 'multiple authorized routes');
  END IF;
  RETURN QUERY
  SELECT i.installation_id, i.definition_id, i.version_id, d.deployment_id, d.pool_id
    FROM core.agent_installations i
    JOIN core.agent_deployments d
      ON d.tenant_id = i.tenant_id
     AND d.installation_id = i.installation_id
     AND d.definition_id = i.definition_id
     AND d.version_id = i.version_id
     AND d.status = 'active'
    JOIN core.deployment_pools p
      ON p.pool_id = d.pool_id
     AND p.status = 'active'
    JOIN core.agent_versions v
      ON v.version_id = i.version_id
     AND v.status = 'published'
   WHERE i.tenant_id = core.current_tenant_id()
     AND i.status = 'active'
     AND (p_installation_id IS NULL OR i.installation_id = p_installation_id)
     AND i.executable_sha256 = v.executable_sha256
     AND i.manifest_sha256 = v.manifest_sha256
     AND p.executable_sha256 = v.executable_sha256
     AND p.manifest_sha256 = v.manifest_sha256;
END;
$$;
ALTER FUNCTION core.resolve_intake_route(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_intake_route(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.resolve_intake_route(uuid) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_admit_case_intake_triage(
  p_intake_id uuid,
  p_run_id uuid,
  p_work_item_id uuid,
  p_dispatch_id uuid,
  p_grant_id uuid,
  p_installation_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_replay jsonb;
  v_intake core.case_intakes%ROWTYPE;
  v_workspace uuid;
  v_route record;
  v_created jsonb;
  v_result jsonb;
  v_audit uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'intakes.admit_triage', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_intake := core.lock_case_intake(p_intake_id);

  IF v_intake.triage_run_id IS NOT NULL THEN
    v_result := jsonb_build_object(
      'intakeId', v_intake.intake_id,
      'runId', v_intake.triage_run_id,
      'workItemId', v_intake.triage_work_item_id,
      'dispatchId', v_intake.triage_dispatch_id,
      'parentShape', 'run',
      'rootWorkItemId', v_intake.triage_work_item_id
    );
    PERFORM core.finish_idempotency(
      v_tenant, v_actor, 'intakes.admit_triage', p_idempotency_key,
      202, v_result, 'run', v_intake.triage_run_id
    );
    RETURN v_result;
  END IF;
  IF v_intake.lifecycle <> 'accepted' OR v_intake.quarantine_status = 'quarantined' THEN
    PERFORM core.fail_closed('invalid_transition', v_intake.lifecycle);
  END IF;
  PERFORM core.lock_finalized_artifact(
    v_tenant, v_intake.artifact_id, v_intake.artifact_sha256
  );
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = v_tenant AND is_default AND lifecycle = 'active';
  IF v_workspace IS NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  SELECT * INTO v_route FROM core.resolve_intake_route(p_installation_id);

  PERFORM core.register_resource_object(v_tenant, p_run_id, 'run', 1, v_workspace);
  INSERT INTO core.runs (
    tenant_id, run_id, workspace_id, installation_id, definition_id, version_id,
    deployment_id, pool_id, lifecycle, input_artifact_id
  ) VALUES (
    v_tenant, p_run_id, v_workspace, v_route.installation_id, v_route.definition_id,
    v_route.version_id, v_route.deployment_id, v_route.pool_id, 'queued',
    v_intake.artifact_id
  );
  INSERT INTO core.run_access_grants (
    tenant_id, grant_id, run_id, principal_id, permissions
  ) VALUES (
    v_tenant, p_grant_id, p_run_id, v_actor,
    ARRAY['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']
  );
  v_created := core.create_work_with_dispatch(
    v_tenant, p_work_item_id, p_dispatch_id, 'run',
    p_run_id, NULL, NULL, v_route.pool_id, 1,
    p_work_item_id, NULL, NULL, NULL, NULL,
    jsonb_build_object('runId', p_run_id, 'intakeId', p_intake_id),
    NULL
  );
  INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
  VALUES (v_tenant, gen_random_uuid(), v_intake.artifact_id, p_run_id, 'intake_input');
  INSERT INTO core.event_streams (
    tenant_id, stream_id, stream_key, current_position, current_hash
  ) VALUES (
    v_tenant, p_run_id, 'run:' || p_run_id::text,
    0, decode(repeat('00', 32), 'hex')
  );
  UPDATE core.case_intakes
     SET lifecycle = 'normalizing',
         triage_run_id = p_run_id,
         triage_work_item_id = p_work_item_id,
         triage_dispatch_id = p_dispatch_id,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND intake_id = p_intake_id
   RETURNING * INTO v_intake;

  PERFORM core.maybe_failpoint('after_triage_dispatch_insert');
  v_audit := core.tenant_audit_stream_id(v_tenant);
  PERFORM core.append_event_attributed(
    v_tenant,
    gen_random_uuid(),
    'intake.triage.admitted',
    1,
    jsonb_build_object(
      'intakeId', p_intake_id,
      'runId', p_run_id,
      'workItemId', p_work_item_id,
      'dispatchId', p_dispatch_id,
      'parentShape', 'run'
    ),
    jsonb_build_array(
      jsonb_build_object('objectId', p_intake_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_run_id, 'roleName', 'triage')
    ),
    jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object(
        'streamId', p_intake_id, 'streamKey', 'intake:' || p_intake_id::text
      ),
      jsonb_build_object('streamId', p_run_id, 'streamKey', 'run:' || p_run_id::text)
    ),
    v_intake.artifact_classification,
    1, 1, 1,
    NULL,
    p_idempotency_key || ':event',
    'intake:' || p_intake_id::text || ':triage',
    NULL,
    NULL
  );
  v_result := jsonb_build_object(
    'intakeId', p_intake_id,
    'runId', p_run_id,
    'workItemId', p_work_item_id,
    'dispatchId', p_dispatch_id,
    'parentShape', 'run',
    'rootWorkItemId', v_created ->> 'rootWorkItemId'
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'intakes.admit_triage', p_idempotency_key,
    202, v_result, 'run', p_run_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_admit_case_intake_triage(
  uuid, uuid, uuid, uuid, uuid, uuid, text, bytea
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_admit_case_intake_triage(
  uuid, uuid, uuid, uuid, uuid, uuid, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_admit_case_intake_triage(
  uuid, uuid, uuid, uuid, uuid, uuid, text, bytea
) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.claim_resolve_intake_for_work(
  p_tenant uuid,
  p_work core.work_items,
  p_artifact_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_intake_id uuid;
  v_intake_artifact_id uuid;
BEGIN
  IF p_work.run_id IS NULL THEN RETURN NULL; END IF;
  SELECT intake_id, artifact_id
    INTO v_intake_id, v_intake_artifact_id
    FROM core.case_intakes
   WHERE tenant_id = p_tenant AND triage_run_id = p_work.run_id;
  IF v_intake_id IS NULL THEN RETURN NULL; END IF;
  IF v_intake_artifact_id IS DISTINCT FROM p_artifact_id THEN
    PERFORM core.fail_closed('validation_failed', 'triage intake artifact');
  END IF;
  RETURN v_intake_id;
END;
$$;
ALTER FUNCTION core.claim_resolve_intake_for_work(uuid, core.work_items, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_resolve_intake_for_work(uuid, core.work_items, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.claim_assemble_resource(
  p_tenant uuid,
  p_work core.work_items,
  p_dispatch core.queue_dispatches,
  p_attempt_id uuid,
  p_generation integer,
  p_token_hex text,
  p_lease timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_input_art uuid;
  v_intake uuid;
  v_run core.runs%ROWTYPE;
  v_route jsonb;
  v_parents jsonb;
  v_result jsonb;
  v_resume jsonb;
BEGIN
  v_input_art := core.claim_resolve_input_artifact(p_tenant, p_work);
  v_intake := core.claim_resolve_intake_for_work(p_tenant, p_work, v_input_art);
  v_run := core.claim_find_lineage_run(p_tenant, p_work);
  v_route := core.claim_route_from_installation(
    p_tenant, v_run.installation_id, v_run.definition_id, v_run.version_id,
    v_run.deployment_id, v_run.pool_id
  );
  IF p_work.parent_shape = 'run' THEN
    IF v_intake IS NOT NULL THEN
      v_parents := jsonb_build_object(
        'parentShape', 'run', 'runId', p_work.run_id, 'intakeId', v_intake
      );
    ELSE
      v_parents := jsonb_build_object('parentShape', 'run', 'runId', p_work.run_id);
    END IF;
  ELSIF p_work.parent_shape = 'task' THEN
    v_parents := jsonb_build_object(
      'parentShape', 'task', 'caseId', p_work.case_id, 'taskId', p_work.task_id
    );
  ELSE
    v_parents := jsonb_build_object(
      'parentShape', 'run_plus_task', 'runId', p_work.run_id,
      'caseId', p_work.case_id, 'taskId', p_work.task_id
    );
  END IF;
  v_resume := core.claim_build_resume(p_tenant, p_work);
  v_result := jsonb_build_object(
    'contractVersion', 'agentdb.claim-resource.v1',
    'tenantId', p_tenant,
    'tenantDerived', true,
    'workItemId', p_work.work_item_id,
    'dispatchId', p_dispatch.dispatch_id,
    'attemptId', p_attempt_id,
    'generation', p_generation,
    'token', p_token_hex,
    'leaseExpiresAt', to_char(timezone('UTC', p_lease), 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'route', v_route,
    'parentShape', p_work.parent_shape,
    'parents', v_parents,
    'input', core.claim_input_from_finalized(p_tenant, v_input_art),
    'context', core.claim_compile_context(p_tenant, p_work.case_id, p_work.run_id),
    'release', core.claim_release_compatibility()
  );
  IF p_work.parent_shape <> 'task' THEN
    v_result := v_result || jsonb_build_object('runId', p_work.run_id);
  END IF;
  IF v_resume IS NOT NULL THEN
    v_result := v_result || jsonb_build_object('resume', v_resume);
  END IF;
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.claim_assemble_resource(
  uuid, core.work_items, core.queue_dispatches, uuid, integer, text, timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_assemble_resource(
  uuid, core.work_items, core.queue_dispatches, uuid, integer, text, timestamptz
) FROM PUBLIC, agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000085__triage_admission',
       recorded_at = now()
 WHERE component = 'schema';
