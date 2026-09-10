-- WS2-T07: optional versioned case-start templates applied inside resolution.

CREATE TABLE core.case_start_templates (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  template_key text NOT NULL,
  template_version integer NOT NULL,
  installation_id uuid,
  tasks jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, template_key, template_version),
  CONSTRAINT case_start_templates_key_check
    CHECK (template_key ~ '^[a-z][a-z0-9._-]{1,127}$'),
  CONSTRAINT case_start_templates_version_check CHECK (template_version >= 1),
  CONSTRAINT case_start_templates_tasks_check CHECK (
    jsonb_typeof(tasks) = 'array'
    AND jsonb_array_length(tasks) BETWEEN 1 AND 32
  ),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id)
);
ALTER TABLE core.case_start_templates OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.case_start_templates FROM PUBLIC;
GRANT SELECT ON TABLE core.case_start_templates TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.case_start_templates');
CREATE POLICY case_start_templates_isolation ON core.case_start_templates
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER case_start_templates_immutable
  BEFORE UPDATE OR DELETE ON core.case_start_templates
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.cmd_create_case_start_template(
  p_template_key text,
  p_template_version integer,
  p_installation_id uuid,
  p_tasks jsonb,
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
  v_spec jsonb;
  v_tasks jsonb := '[]'::jsonb;
  v_row core.case_start_templates%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'case_start_templates.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_template_key IS NULL
     OR p_template_key !~ '^[a-z][a-z0-9._-]{1,127}$'
     OR p_template_version IS NULL
     OR p_template_version < 1
     OR p_tasks IS NULL
     OR jsonb_typeof(p_tasks) <> 'array'
     OR jsonb_array_length(p_tasks) NOT BETWEEN 1 AND 32 THEN
    PERFORM core.fail_closed('validation_failed', 'case start template');
  END IF;
  FOR v_spec IN SELECT value FROM jsonb_array_elements(p_tasks)
  LOOP
    IF jsonb_typeof(v_spec) <> 'object'
       OR NOT (v_spec ? 'title')
       OR jsonb_typeof(v_spec -> 'title') <> 'string'
       OR char_length(btrim(v_spec ->> 'title')) NOT BETWEEN 1 AND 256
       OR (v_spec ? 'required' AND jsonb_typeof(v_spec -> 'required') <> 'boolean')
       OR EXISTS (
         SELECT 1 FROM jsonb_object_keys(v_spec) AS key
          WHERE key NOT IN ('title', 'required')
       ) THEN
      PERFORM core.fail_closed('validation_failed', 'case start template task');
    END IF;
    v_tasks := v_tasks || jsonb_build_array(jsonb_build_object(
      'title', btrim(v_spec ->> 'title'),
      'required', COALESCE((v_spec ->> 'required')::boolean, true)
    ));
  END LOOP;
  IF p_installation_id IS NOT NULL THEN
    PERFORM 1 FROM core.resolve_intake_route(p_installation_id);
  END IF;
  INSERT INTO core.case_start_templates (
    tenant_id, template_key, template_version, installation_id, tasks
  ) VALUES (
    v_tenant, p_template_key, p_template_version, p_installation_id, v_tasks
  )
  ON CONFLICT (tenant_id, template_key, template_version) DO NOTHING;
  SELECT * INTO v_row
    FROM core.case_start_templates
   WHERE tenant_id = v_tenant
     AND template_key = p_template_key
     AND template_version = p_template_version;
  IF v_row.template_key IS NULL
     OR v_row.installation_id IS DISTINCT FROM p_installation_id
     OR v_row.tasks IS DISTINCT FROM v_tasks THEN
    PERFORM core.fail_closed('idempotency_conflict', 'case start template');
  END IF;
  v_result := jsonb_strip_nulls(jsonb_build_object(
    'templateKey', v_row.template_key,
    'templateVersion', v_row.template_version,
    'installationId', v_row.installation_id,
    'tasks', v_row.tasks,
    'createdAt', v_row.created_at
  ));
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'case_start_templates.create', p_idempotency_key,
    201, v_result, 'case_start_template', NULL
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_case_start_template(text, integer, uuid, jsonb, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_case_start_template(
  text, integer, uuid, jsonb, text, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_case_start_template(
  text, integer, uuid, jsonb, text, bytea
) TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.apply_case_start_template(
  p_tenant_id uuid,
  p_case_id uuid,
  p_input_artifact_id uuid,
  p_template_key text,
  p_template_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_template core.case_start_templates%ROWTYPE;
  v_case core.cases%ROWTYPE;
  v_route record;
  v_spec jsonb;
  v_task_id uuid;
  v_run_id uuid;
  v_grant_id uuid;
  v_work_item_id uuid;
  v_dispatch_id uuid;
  v_audit_stream_id uuid;
  v_input_classification text;
  v_created jsonb;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF p_template_key IS NULL THEN
    IF p_template_version IS NOT NULL THEN
      PERFORM core.fail_closed('validation_failed', 'start template version');
    END IF;
    RETURN v_items;
  END IF;
  IF p_template_version IS NULL OR p_template_version < 1 THEN
    PERFORM core.fail_closed('validation_failed', 'start template version');
  END IF;
  IF p_tenant_id IS DISTINCT FROM core.current_tenant_id() THEN
    PERFORM core.fail_closed('not_found', 'case start template');
  END IF;
  SELECT classification INTO v_input_classification
    FROM core.artifacts
   WHERE tenant_id = p_tenant_id AND artifact_id = p_input_artifact_id;
  IF v_input_classification IS NULL THEN
    PERFORM core.fail_closed('not_found', 'template input artifact');
  END IF;
  SELECT * INTO v_template
    FROM core.case_start_templates
   WHERE tenant_id = p_tenant_id
     AND template_key = p_template_key
     AND template_version = p_template_version;
  IF v_template.template_key IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case start template');
  END IF;
  SELECT * INTO v_case
    FROM core.cases
   WHERE tenant_id = p_tenant_id AND case_id = p_case_id
   FOR UPDATE;
  IF v_case.case_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;
  SELECT * INTO v_route
    FROM core.resolve_intake_route(v_template.installation_id);
  v_audit_stream_id := core.tenant_audit_stream_id(p_tenant_id);

  FOR v_spec IN SELECT value FROM jsonb_array_elements(v_template.tasks)
  LOOP
    IF jsonb_typeof(v_spec) <> 'object'
       OR NOT (v_spec ? 'title')
       OR jsonb_typeof(v_spec -> 'title') <> 'string'
       OR char_length(btrim(v_spec ->> 'title')) NOT BETWEEN 1 AND 256
       OR (
         v_spec ? 'required'
         AND jsonb_typeof(v_spec -> 'required') <> 'boolean'
       ) THEN
      PERFORM core.fail_closed('validation_failed', 'case start template task');
    END IF;
    v_task_id := gen_random_uuid();
    v_run_id := gen_random_uuid();
    v_grant_id := gen_random_uuid();
    v_work_item_id := gen_random_uuid();
    v_dispatch_id := gen_random_uuid();
    PERFORM core.register_resource_object(
      p_tenant_id, v_task_id, 'task', 1, v_case.workspace_id
    );
    INSERT INTO core.tasks (
      tenant_id, task_id, case_id, title, required, lifecycle
    ) VALUES (
      p_tenant_id,
      v_task_id,
      p_case_id,
      btrim(v_spec ->> 'title'),
      COALESCE((v_spec ->> 'required')::boolean, true),
      'ready'
    );
    INSERT INTO core.event_streams (
      tenant_id, stream_id, stream_key, current_position, current_hash
    ) VALUES (
      p_tenant_id, v_task_id, 'task:' || v_task_id::text,
      0, decode(repeat('00', 32), 'hex')
    );
    PERFORM core.append_task_attributed_event(
      p_tenant_id,
      gen_random_uuid(),
      'task.created',
      jsonb_build_object(
        'taskId', v_task_id,
        'caseId', p_case_id,
        'title', btrim(v_spec ->> 'title'),
        'required', COALESCE((v_spec ->> 'required')::boolean, true),
        'startTemplateKey', p_template_key,
        'startTemplateVersion', p_template_version
      ),
      v_task_id,
      p_case_id,
      NULL,
      'case-start:' || p_case_id::text || ':' || v_task_id::text,
      NULL
    );
    PERFORM core.register_resource_object(
      p_tenant_id, v_run_id, 'run', 1, v_case.workspace_id
    );
    INSERT INTO core.runs (
      tenant_id, run_id, workspace_id, installation_id, definition_id, version_id,
      deployment_id, pool_id, lifecycle, input_artifact_id
    ) VALUES (
      p_tenant_id, v_run_id, v_case.workspace_id, v_route.installation_id,
      v_route.definition_id, v_route.version_id, v_route.deployment_id,
      v_route.pool_id, 'queued', p_input_artifact_id
    );
    INSERT INTO core.run_access_grants (
      tenant_id, grant_id, run_id, principal_id, permissions
    ) VALUES (
      p_tenant_id, v_grant_id, v_run_id, core.current_principal_id(),
      ARRAY['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']
    );
    v_created := core.create_work_with_dispatch(
      p_tenant_id,
      v_work_item_id,
      v_dispatch_id,
      'run_plus_task',
      v_run_id,
      p_case_id,
      v_task_id,
      v_route.pool_id,
      1,
      v_work_item_id,
      NULL, NULL, NULL, NULL,
      jsonb_build_object(
        'runId', v_run_id, 'caseId', p_case_id, 'taskId', v_task_id
      ),
      NULL
    );
    INSERT INTO core.artifact_links (
      tenant_id, link_id, artifact_id, object_id, rel
    ) VALUES (
      p_tenant_id, gen_random_uuid(), p_input_artifact_id, v_run_id,
      'case_start_input'
    );
    INSERT INTO core.event_streams (
      tenant_id, stream_id, stream_key, current_position, current_hash
    ) VALUES (
      p_tenant_id, v_run_id, 'run:' || v_run_id::text,
      0, decode(repeat('00', 32), 'hex')
    );
    PERFORM core.append_event_attributed(
      p_tenant_id,
      gen_random_uuid(),
      'query.accepted',
      1,
      jsonb_build_object(
        'runId', v_run_id,
        'dispatchId', v_dispatch_id,
        'parentShape', 'run_plus_task',
        'startTemplateKey', p_template_key,
        'startTemplateVersion', p_template_version
      ),
      jsonb_build_array(
        jsonb_build_object('objectId', v_run_id, 'roleName', 'subject'),
        jsonb_build_object('objectId', p_case_id, 'roleName', 'case'),
        jsonb_build_object('objectId', v_task_id, 'roleName', 'task')
      ),
      jsonb_build_array(
        jsonb_build_object(
          'streamId', v_audit_stream_id, 'streamKey', 'tenant-audit'
        ),
        jsonb_build_object(
          'streamId', v_run_id, 'streamKey', 'run:' || v_run_id::text
        )
      ),
      v_input_classification,
      1, 1, 1,
      NULL,
      'case-start:' || p_case_id::text || ':' || v_task_id::text || ':run',
      'case-start:' || p_case_id::text || ':' || v_task_id::text || ':run',
      NULL,
      NULL
    );
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'taskId', v_task_id,
      'runId', v_run_id,
      'workItemId', v_work_item_id,
      'dispatchId', v_dispatch_id,
      'rootWorkItemId', v_created ->> 'rootWorkItemId'
    ));
    PERFORM core.maybe_failpoint('after_template_task_insert');
  END LOOP;
  RETURN v_items;
END;
$$;
ALTER FUNCTION core.apply_case_start_template(uuid, uuid, uuid, text, integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.apply_case_start_template(uuid, uuid, uuid, text, integer)
  FROM PUBLIC;
REVOKE ALL ON FUNCTION core.apply_case_start_template(uuid, uuid, uuid, text, integer)
  FROM agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000095__case_start_templates',
       recorded_at = now()
 WHERE component = 'schema';
