-- WS3-T02: complete worker claim materialization with authorized ClaimResource payloads.
-- Claim-local inline IDs are ephemeral until WS5-T08 durable context/trace binding.

CREATE OR REPLACE FUNCTION core.gen_bearer_secret_32()
RETURNS bytea
LANGUAGE sql
VOLATILE
SET search_path = pg_catalog
AS $$
  SELECT sha256(
    uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())
  );
$$;
ALTER FUNCTION core.gen_bearer_secret_32() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.gen_bearer_secret_32() FROM PUBLIC;

CREATE FUNCTION core.claim_redact_for_idempotency(p_claim jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT p_claim - 'token';
$$;
ALTER FUNCTION core.claim_redact_for_idempotency(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_redact_for_idempotency(jsonb) FROM PUBLIC;

CREATE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', '000075__claim_materialization',
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0',
    'claimPayloadVersion', 1
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;

CREATE FUNCTION core.claim_fetch_delivery(
  p_artifact_id uuid,
  p_sha256 text,
  p_byte_length bigint,
  p_media_type text,
  p_classification text,
  p_registry_version integer
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'fetch', jsonb_build_object(
      'artifactId', p_artifact_id,
      'sha256', p_sha256,
      'byteLength', p_byte_length,
      'mediaType', p_media_type,
      'classification', p_classification,
      'classificationRegistryVersion', p_registry_version,
      'operationId', 'getClaimArtifactContent',
      'authorization', 'attempt',
      'pathTemplate', '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content'
    )
  );
$$;
ALTER FUNCTION core.claim_fetch_delivery(uuid, text, bigint, text, text, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_fetch_delivery(uuid, text, bigint, text, text, integer) FROM PUBLIC;

CREATE FUNCTION core.claim_input_from_finalized(p_tenant uuid, p_artifact_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_art_id uuid;
  v_row core.artifacts%ROWTYPE;
BEGIN
  IF p_artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'claim input artifact');
  END IF;
  v_art_id := core.lock_finalized_artifact(p_tenant, p_artifact_id, NULL);
  SELECT * INTO v_row FROM core.artifacts
   WHERE tenant_id = p_tenant AND artifact_id = v_art_id;
  IF v_row.artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  RETURN jsonb_build_object(
    'artifactId', v_row.artifact_id,
    'sha256', encode(v_row.sha256, 'hex'),
    'byteLength', v_row.byte_length,
    'mediaType', v_row.media_type,
    'classification', v_row.classification,
    'classificationRegistryVersion', v_row.classification_registry_version,
    'delivery', core.claim_fetch_delivery(
      v_row.artifact_id, encode(v_row.sha256, 'hex'), v_row.byte_length,
      v_row.media_type, v_row.classification, v_row.classification_registry_version
    )
  );
END;
$$;
ALTER FUNCTION core.claim_input_from_finalized(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_input_from_finalized(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.claim_resolve_input_artifact(
  p_tenant uuid,
  p_work core.work_items,
  p_depth integer DEFAULT 0,
  p_seen uuid[] DEFAULT '{}'::uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_art uuid;
  v_pred core.work_items%ROWTYPE;
BEGIN
  IF p_depth > 64 THEN PERFORM core.fail_closed('validation_failed', 'input lineage depth'); END IF;
  IF p_work.work_item_id = ANY(p_seen) THEN
    PERFORM core.fail_closed('validation_failed', 'input lineage cycle');
  END IF;
  IF p_work.run_id IS NOT NULL THEN
    SELECT input_artifact_id INTO v_art
      FROM core.runs WHERE tenant_id = p_tenant AND run_id = p_work.run_id;
    RETURN v_art;
  END IF;
  IF p_work.supersedes_work_item_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_pred FROM core.work_items
   WHERE tenant_id = p_tenant AND work_item_id = p_work.supersedes_work_item_id;
  IF v_pred.work_item_id IS NULL THEN RETURN NULL; END IF;
  RETURN core.claim_resolve_input_artifact(
    p_tenant, v_pred, p_depth + 1, p_seen || p_work.work_item_id
  );
END;
$$;
ALTER FUNCTION core.claim_resolve_input_artifact(uuid, core.work_items, integer, uuid[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_resolve_input_artifact(uuid, core.work_items, integer, uuid[]) FROM PUBLIC;

CREATE FUNCTION core.claim_resolve_intake_id(p_tenant uuid, p_artifact_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_count integer;
  v_intake uuid;
BEGIN
  IF p_artifact_id IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO v_count
    FROM core.case_intakes
   WHERE tenant_id = p_tenant AND artifact_id = p_artifact_id
     AND lifecycle IN ('accepted', 'normalizing', 'resolving');
  IF v_count = 0 THEN RETURN NULL; END IF;
  IF v_count > 1 THEN PERFORM core.fail_closed('ambiguous_route', 'intake'); END IF;
  SELECT intake_id INTO v_intake
    FROM core.case_intakes
   WHERE tenant_id = p_tenant AND artifact_id = p_artifact_id
     AND lifecycle IN ('accepted', 'normalizing', 'resolving')
   LIMIT 1;
  RETURN v_intake;
END;
$$;
ALTER FUNCTION core.claim_resolve_intake_id(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_resolve_intake_id(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.claim_route_from_installation(
  p_tenant uuid,
  p_installation_id uuid,
  p_definition_id uuid,
  p_version_id uuid,
  p_deployment_id uuid,
  p_pool_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_inst core.agent_installations%ROWTYPE;
  v_ver core.agent_versions%ROWTYPE;
BEGIN
  SELECT * INTO v_inst FROM core.agent_installations
   WHERE tenant_id = p_tenant AND installation_id = p_installation_id AND status = 'active';
  IF v_inst.installation_id IS NULL THEN PERFORM core.fail_closed('route_not_found', 'installation'); END IF;
  SELECT * INTO v_ver FROM core.agent_versions
   WHERE version_id = p_version_id AND status = 'published';
  IF v_ver.version_id IS NULL THEN PERFORM core.fail_closed('route_not_found', 'version'); END IF;
  IF v_inst.definition_id IS DISTINCT FROM p_definition_id
     OR v_inst.version_id IS DISTINCT FROM p_version_id
     OR v_inst.executable_sha256 IS DISTINCT FROM v_ver.executable_sha256
     OR v_inst.manifest_sha256 IS DISTINCT FROM v_ver.manifest_sha256 THEN
    PERFORM core.fail_closed('validation_failed', 'route drift');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.agent_deployments d
     WHERE d.tenant_id = p_tenant AND d.deployment_id = p_deployment_id
       AND d.installation_id = p_installation_id AND d.pool_id = p_pool_id
       AND d.definition_id = p_definition_id AND d.version_id = p_version_id
       AND d.status = 'active'
  ) THEN
    PERFORM core.fail_closed('route_not_found', 'deployment');
  END IF;
  RETURN jsonb_build_object(
    'installationId', p_installation_id,
    'definitionId', p_definition_id,
    'versionId', p_version_id,
    'deploymentId', p_deployment_id,
    'poolId', p_pool_id,
    'agentPrincipalId', v_inst.agent_principal_id,
    'executableSha256', encode(v_inst.executable_sha256, 'hex'),
    'manifestSha256', encode(v_inst.manifest_sha256, 'hex')
  );
END;
$$;
ALTER FUNCTION core.claim_route_from_installation(uuid, uuid, uuid, uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_route_from_installation(uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.claim_find_lineage_run(
  p_tenant uuid,
  p_work core.work_items,
  p_depth integer DEFAULT 0,
  p_seen uuid[] DEFAULT '{}'::uuid[]
)
RETURNS core.runs
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_pred core.work_items%ROWTYPE;
  v_run core.runs%ROWTYPE;
BEGIN
  IF p_depth > 64 THEN PERFORM core.fail_closed('validation_failed', 'lineage depth'); END IF;
  IF p_work.work_item_id = ANY(p_seen) THEN
    PERFORM core.fail_closed('validation_failed', 'lineage cycle');
  END IF;
  IF p_work.run_id IS NOT NULL THEN
    SELECT * INTO v_run FROM core.runs
     WHERE tenant_id = p_tenant AND run_id = p_work.run_id;
    IF v_run.run_id IS NULL THEN PERFORM core.fail_closed('route_not_found', 'run'); END IF;
    RETURN v_run;
  END IF;
  IF p_work.supersedes_work_item_id IS NULL THEN
    PERFORM core.fail_closed('route_not_found', 'lineage root');
  END IF;
  SELECT * INTO v_pred FROM core.work_items
   WHERE tenant_id = p_tenant AND work_item_id = p_work.supersedes_work_item_id;
  IF v_pred.work_item_id IS NULL THEN PERFORM core.fail_closed('route_not_found', 'predecessor'); END IF;
  RETURN core.claim_find_lineage_run(
    p_tenant, v_pred, p_depth + 1, p_seen || p_work.work_item_id
  );
END;
$$;
ALTER FUNCTION core.claim_find_lineage_run(uuid, core.work_items, integer, uuid[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_find_lineage_run(uuid, core.work_items, integer, uuid[]) FROM PUBLIC;

CREATE FUNCTION core.claim_context_config_digest()
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT encode(sha256(convert_to(
    'agentdb.claim-context-compiler/v1|compilerVersion=1|redactionPolicyVersion=1',
    'UTF8'
  )), 'hex');
$$;
ALTER FUNCTION core.claim_context_config_digest() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_context_config_digest() FROM PUBLIC;

CREATE FUNCTION core.claim_render_context_line(p_item record)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_item.artifact_id IS NOT NULL THEN
    RETURN p_item.authority_class || E'\n' || p_item.provenance
      || E'\nartifact:' || encode(p_item.content_sha256, 'hex');
  END IF;
  RETURN p_item.authority_class || E'\n' || p_item.provenance
    || E'\n' || COALESCE(p_item.content, '');
END;
$$;
ALTER FUNCTION core.claim_render_context_line(record) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_render_context_line(record) FROM PUBLIC;

CREATE FUNCTION core.claim_compile_context(
  p_tenant uuid,
  p_case_id uuid,
  p_run_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = pg_catalog
AS $$
DECLARE
  v_manifest core.context_manifests%ROWTYPE;
  v_manifest_id uuid;
  v_snapshot_id uuid;
  v_snapshot_art uuid;
  v_rendered text := '';
  v_line text;
  v_item record;
  v_items jsonb := '[]'::jsonb;
  v_item_versions jsonb := '[]'::jsonb;
  v_pos integer := 0;
  v_digest bytea;
  v_bytes bigint;
  v_max_class text;
  v_registry integer;
  v_config_digest text;
BEGIN
  IF p_case_id IS NOT NULL THEN
    SELECT * INTO v_manifest
      FROM core.context_manifests m
     WHERE m.tenant_id = p_tenant AND m.case_id = p_case_id
     ORDER BY m.created_at DESC, m.manifest_id DESC
     LIMIT 1;
    IF v_manifest.manifest_id IS NULL THEN
      v_manifest_id := gen_random_uuid();
      v_snapshot_id := gen_random_uuid();
      v_snapshot_art := gen_random_uuid();
      v_max_class := 'internal';
      v_registry := 1;
      v_config_digest := core.claim_context_config_digest();
      RETURN jsonb_build_object(
        'manifest', jsonb_build_object(
          'manifestId', v_manifest_id,
          'maxClassification', v_max_class,
          'classificationRegistryVersion', v_registry,
          'itemCount', 0,
          'byteLength', 0,
          'items', '[]'::jsonb
        ),
        'snapshot', jsonb_build_object(
          'artifactId', v_snapshot_art,
          'sha256', encode(sha256(''::bytea), 'hex'),
          'byteLength', 0,
          'mediaType', 'text/plain',
          'classification', v_max_class,
          'classificationRegistryVersion', v_registry,
          'snapshotId', v_snapshot_id,
          'manifestId', v_manifest_id,
          'provenance', jsonb_build_object(
            'compilerVersion', 1,
            'configurationDigest', v_config_digest,
            'redactionPolicyVersion', 1
          ),
          'delivery', jsonb_build_object('inlineUtf8', ''),
          'itemVersions', '[]'::jsonb
        )
      );
    END IF;
    v_manifest_id := v_manifest.manifest_id;
    v_max_class := v_manifest.max_classification;
    v_registry := v_manifest.classification_registry_version;
    FOR v_item IN
      SELECT i.item_id, i.item_version, i.authority_class, i.provenance, i.content,
             i.content_sha256, i.artifact_id
        FROM core.context_manifest_items mi
        JOIN core.context_items i
          ON i.tenant_id = mi.tenant_id AND i.item_id = mi.item_id
         AND i.item_version = mi.item_version
       WHERE mi.tenant_id = p_tenant AND mi.manifest_id = v_manifest_id
       ORDER BY mi.position
    LOOP
      IF v_pos >= 256 THEN
        PERFORM core.fail_closed('validation_failed', 'context items');
      END IF;
      v_line := core.claim_render_context_line(v_item);
      IF v_rendered <> '' THEN v_rendered := v_rendered || E'\n\n'; END IF;
      v_rendered := v_rendered || v_line;
      v_pos := v_pos + 1;
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'itemId', v_item.item_id, 'itemVersion', v_item.item_version,
        'authorityClass', v_item.authority_class, 'position', v_pos
      ));
      v_item_versions := v_item_versions || jsonb_build_array(jsonb_build_object(
        'itemId', v_item.item_id, 'itemVersion', v_item.item_version,
        'authorityClass', v_item.authority_class,
        'sha256', encode(v_item.content_sha256, 'hex')
      ));
    END LOOP;
  ELSIF p_run_id IS NOT NULL THEN
    v_manifest_id := gen_random_uuid();
    v_max_class := 'internal';
    v_registry := 1;
    v_pos := 1;
    v_line := 'user_request' || E'\n' || 'run.start' || E'\n' || p_run_id::text;
    v_rendered := v_line;
    v_items := jsonb_build_array(jsonb_build_object(
      'itemId', gen_random_uuid(), 'itemVersion', 1,
      'authorityClass', 'user_request', 'position', 1
    ));
    v_item_versions := jsonb_build_array(jsonb_build_object(
      'itemId', (v_items -> 0 ->> 'itemId')::uuid, 'itemVersion', 1,
      'authorityClass', 'user_request',
      'sha256', encode(sha256(convert_to(v_line, 'UTF8')), 'hex')
    ));
  ELSE
    PERFORM core.fail_closed('validation_failed', 'context parent');
  END IF;
  v_bytes := octet_length(convert_to(COALESCE(v_rendered, ''), 'UTF8'));
  IF v_bytes > 65536 THEN PERFORM core.fail_closed('validation_failed', 'context bytes'); END IF;
  IF v_pos > 256 OR jsonb_array_length(v_items) > 256
     OR jsonb_array_length(v_item_versions) > 256 THEN
    PERFORM core.fail_closed('validation_failed', 'context items');
  END IF;
  v_digest := sha256(convert_to(COALESCE(v_rendered, ''), 'UTF8'));
  v_config_digest := core.claim_context_config_digest();
  v_snapshot_id := gen_random_uuid();
  v_snapshot_art := gen_random_uuid();
  RETURN jsonb_build_object(
    'manifest', jsonb_build_object(
      'manifestId', v_manifest_id,
      'maxClassification', v_max_class,
      'classificationRegistryVersion', v_registry,
      'itemCount', v_pos,
      'byteLength', v_bytes,
      'items', v_items
    ),
    'snapshot', jsonb_build_object(
      'artifactId', v_snapshot_art,
      'sha256', encode(v_digest, 'hex'),
      'byteLength', v_bytes,
      'mediaType', 'text/plain',
      'classification', v_max_class,
      'classificationRegistryVersion', v_registry,
      'snapshotId', v_snapshot_id,
      'manifestId', v_manifest_id,
      'provenance', jsonb_build_object(
        'compilerVersion', 1,
        'configurationDigest', v_config_digest,
        'redactionPolicyVersion', 1
      ),
      'delivery', jsonb_build_object('inlineUtf8', COALESCE(v_rendered, '')),
      'itemVersions', v_item_versions
    )
  );
END;
$$;
ALTER FUNCTION core.claim_compile_context(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_compile_context(uuid, uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.claim_build_resume(p_tenant uuid, p_work core.work_items)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_cp core.checkpoints%ROWTYPE;
  v_payload text;
  v_digest bytea;
  v_bytes bigint;
BEGIN
  IF p_work.resume_checkpoint_id IS NULL THEN RETURN NULL; END IF;
  IF p_work.prior_execution_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'prior execution required');
  END IF;
  SELECT * INTO v_cp FROM core.checkpoints
   WHERE tenant_id = p_tenant AND checkpoint_id = p_work.resume_checkpoint_id;
  IF v_cp.checkpoint_id IS NULL THEN PERFORM core.fail_closed('not_found', 'checkpoint'); END IF;
  IF COALESCE(v_cp.payload ->> 'format', 'agentdb.checkpoint.v1') <> 'agentdb.checkpoint.v1' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint compatibility');
  END IF;
  v_payload := v_cp.payload::text;
  v_digest := sha256(convert_to(v_payload, 'UTF8'));
  v_bytes := octet_length(convert_to(v_payload, 'UTF8'));
  IF v_bytes > 65536 THEN PERFORM core.fail_closed('validation_failed', 'checkpoint bytes'); END IF;
  RETURN jsonb_build_object(
    'artifactId', v_cp.checkpoint_id,
    'sha256', encode(v_digest, 'hex'),
    'byteLength', v_bytes,
    'mediaType', 'application/json',
    'classification', 'restricted',
    'classificationRegistryVersion', 1,
    'checkpointId', v_cp.checkpoint_id,
    'checkpointFormat', 'agentdb.checkpoint.v1',
    'priorExecutionId', p_work.prior_execution_id,
    'delivery', jsonb_build_object('inlineUtf8', v_payload)
  );
END;
$$;
ALTER FUNCTION core.claim_build_resume(uuid, core.work_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_build_resume(uuid, core.work_items) FROM PUBLIC;

CREATE FUNCTION core.claim_assemble_resource(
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
  v_intake := core.claim_resolve_intake_id(p_tenant, v_input_art);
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
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'work.claimed',
      jsonb_build_object('attemptId', p_attempt_id),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key, NULL, NULL
    );
  END IF;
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

UPDATE core.component_versions
   SET version = '000075__claim_materialization', recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = 'f29ecade8163d9b3330128828708cd216e4abec2477f48d1b9f26522660a54ec',
       recorded_at = now()
 WHERE component = 'openapi';
