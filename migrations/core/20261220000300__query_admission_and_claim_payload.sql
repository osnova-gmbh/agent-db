-- Query admission and complete claim payload delivery on the PostgreSQL 17 baseline.
--
-- 20261220000200 restored the claim path, but nothing created claimable work: the baseline
-- dropped core.cmd_accept_query (POST /v1/queries), so core.work_items.payload never held
-- the input commitment, context delivery and release compatibility that a ClaimResource
-- requires, and a nonempty claim could not reach a worker in a valid shape. This migration:
--   * restores core.cmd_accept_query: one run and one root work item on the installation's
--     active deployment queue, with the input committed as a finalized artifact attached to
--     that run and work item (inline UTF-8 for request text, an authorized fetch reference
--     for an already uploaded artifact named by sha256), an empty compiled context (a
--     manifest with no items and a snapshot artifact of the canonical empty context), and
--     the release compatibility of the running schema;
--   * adds core.queue_admission_fair_priority (tenant-fair pg-boss priority at admission)
--     and core.claim_release_compatibility;
--   * fixes core.queue_bind_job, which was declared RETURNS jsonb without a RETURN and so
--     failed on the first real admission.

CREATE OR REPLACE FUNCTION core.queue_bind_job(p_dispatch uuid, p_job uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  UPDATE core.work_items SET job_id = p_job, updated_at = clock_timestamp()
   WHERE tenant_id = core.current_tenant_id() AND work_item_id = p_dispatch
     AND lifecycle = 'queued' AND job_id IS NULL;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('invalid_transition', 'dispatch');
  END IF;
  RETURN jsonb_build_object('dispatchId', p_dispatch, 'jobId', p_job);
END;
$$;

-- Tenant-fair start order on a shared pg-boss queue: -(s + 60c), where s is seconds since
-- 2026-01-01 and c counts the tenant's other unsettled jobs on the same queue.
CREATE FUNCTION core.queue_admission_fair_priority(p_dispatch uuid)
RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  item core.work_items;
  backlog bigint;
  seconds bigint;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO item FROM core.work_items
   WHERE tenant_id = core.current_tenant_id() AND work_item_id = p_dispatch;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  SELECT count(*) INTO backlog FROM core.work_items
   WHERE tenant_id = item.tenant_id AND queue_name = item.queue_name
     AND work_item_id <> item.work_item_id AND lifecycle IN ('queued', 'claimed')
     AND job_id IS NOT NULL;
  seconds := GREATEST(0, floor(extract(epoch FROM clock_timestamp() - timestamptz '2026-01-01 00:00:00+00')))::bigint;
  RETURN -LEAST(seconds + 60 * backlog, 2147483647)::integer;
END;
$$;
ALTER FUNCTION core.queue_admission_fair_priority(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_admission_fair_priority(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_admission_fair_priority(uuid)
  TO agentdb_api, agentdb_queue_api;

-- The release a claim was admitted under; schemaSurface is the newest applied migration.
CREATE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', (SELECT version || '__' || slug FROM core.schema_migrations
                       ORDER BY version DESC LIMIT 1),
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.12',
    'claimPayloadVersion', 2
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.claim_release_compatibility()
  TO agentdb_api, agentdb_queue_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_accept_query(
  p_run_id uuid,
  p_work_item_id uuid,
  p_input_artifact_id uuid,
  p_context_manifest_id uuid,
  p_input_sha256 text,
  p_input_text text,
  p_installation_id uuid,
  p_idempotency_key text,
  p_request_hash bytea,
  p_case_id uuid,
  p_task_id uuid,
  p_input_attachments jsonb,
  p_model_spend jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  replay jsonb;
  result jsonb;
  inst core.agent_installations;
  dep core.agent_deployments;
  installations integer;
  input_bytes bytea;
  input_sha bytea;
  input_media text;
  input_delivery jsonb;
  input_commitment jsonb;
  uploaded core.artifacts;
  snapshot_id uuid := gen_random_uuid();
  snapshot_artifact uuid := gen_random_uuid();
  snapshot_text text := '{"contextVersion":1,"items":[]}';
  snapshot_bytes bytea := convert_to('{"contextVersion":1,"items":[]}', 'UTF8');
  context jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  PERFORM core.queue_require_recovery_active();
  replay := core.claim_idempotency(t, actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN
    RETURN replay;
  END IF;
  IF p_case_id IS NOT NULL OR p_task_id IS NOT NULL THEN
    PERFORM core.fail_closed('validation_failed', 'case and task parents are not supported yet');
  END IF;
  IF p_input_attachments IS NOT NULL AND jsonb_typeof(p_input_attachments) = 'array'
     AND jsonb_array_length(p_input_attachments) > 0 THEN
    PERFORM core.fail_closed('validation_failed', 'inputAttachments are not supported yet');
  END IF;
  IF p_model_spend IS NOT NULL THEN
    PERFORM core.fail_closed('validation_failed', 'modelSpend admission is not supported yet');
  END IF;

  -- Route: the named active installation, or the tenant's only active one.
  IF p_installation_id IS NULL THEN
    SELECT count(*) INTO installations FROM core.agent_installations
     WHERE tenant_id = t AND lifecycle = 'active';
    IF installations <> 1 THEN
      PERFORM core.fail_closed('validation_failed', 'installationId required');
    END IF;
    SELECT * INTO inst FROM core.agent_installations WHERE tenant_id = t AND lifecycle = 'active';
  ELSE
    SELECT * INTO inst FROM core.agent_installations
     WHERE tenant_id = t AND installation_id = p_installation_id AND lifecycle = 'active';
  END IF;
  IF inst.installation_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'active installation');
  END IF;
  SELECT * INTO dep FROM core.agent_deployments
   WHERE tenant_id = t AND installation_id = inst.installation_id AND lifecycle = 'active';
  IF dep.deployment_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'active deployment');
  END IF;

  INSERT INTO core.runs (tenant_id, run_id, installation_id, definition_id, version_id,
                         request_id, config_fingerprint, lifecycle)
  VALUES (t, p_run_id, inst.installation_id, inst.definition_id, inst.version_id,
          left(p_idempotency_key, 128), inst.config_fingerprint, 'queued');
  INSERT INTO core.work_items (tenant_id, work_item_id, run_id, definition_id, queue_name,
                               root_work_item_id)
  VALUES (t, p_work_item_id, p_run_id, inst.definition_id, dep.queue_name, NULL);
  UPDATE core.work_items SET root_work_item_id = p_work_item_id
   WHERE tenant_id = t AND work_item_id = p_work_item_id;

  -- Input commitment.
  IF p_input_text IS NOT NULL THEN
    input_bytes := convert_to(p_input_text, 'UTF8');
    IF octet_length(input_bytes) > 65536 THEN
      PERFORM core.fail_closed('validation_failed', 'input exceeds 65536 UTF-8 bytes');
    END IF;
    input_sha := sha256(input_bytes);
    IF p_input_sha256 IS NOT NULL AND lower(p_input_sha256) <> encode(input_sha, 'hex') THEN
      PERFORM core.fail_closed('validation_failed', 'input sha256 does not match text');
    END IF;
    BEGIN
      input_media := CASE WHEN jsonb_typeof(p_input_text::jsonb) = 'object'
                          THEN 'application/json' ELSE 'text/plain' END;
    EXCEPTION WHEN invalid_text_representation THEN
      input_media := 'text/plain';
    END;
    INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                                byte_size, media_type, storage_backend, storage_handle,
                                classification, status, metadata, created_by_principal_id,
                                finalized_at)
    VALUES (t, p_input_artifact_id, p_run_id, p_work_item_id, input_sha,
            octet_length(input_bytes), input_media, 'inline', 'inline:' || p_input_artifact_id,
            'internal', 'finalized',
            jsonb_build_object('purpose', 'query_input', 'inlineUtf8', p_input_text),
            actor, clock_timestamp());
    input_delivery := jsonb_build_object('inlineUtf8', p_input_text);
    input_commitment := jsonb_build_object(
      'artifactId', p_input_artifact_id, 'sha256', encode(input_sha, 'hex'),
      'byteLength', octet_length(input_bytes), 'mediaType', input_media,
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'delivery', input_delivery);
  ELSE
    PERFORM core.require_sha256(p_input_sha256);
    SELECT * INTO uploaded FROM core.artifacts
     WHERE tenant_id = t AND content_sha256 = decode(lower(p_input_sha256), 'hex')
       AND status = 'finalized' AND run_id IS NULL AND work_item_id IS NULL
     ORDER BY finalized_at DESC LIMIT 1
     FOR UPDATE;
    IF uploaded.artifact_id IS NULL THEN
      PERFORM core.fail_closed('not_found', 'finalized input artifact');
    END IF;
    UPDATE core.artifacts SET run_id = p_run_id, work_item_id = p_work_item_id
     WHERE tenant_id = t AND artifact_id = uploaded.artifact_id;
    input_commitment := jsonb_build_object(
      'artifactId', uploaded.artifact_id, 'sha256', encode(uploaded.content_sha256, 'hex'),
      'byteLength', uploaded.byte_size, 'mediaType', uploaded.media_type,
      'classification', uploaded.classification, 'classificationRegistryVersion', 1,
      'delivery', jsonb_build_object('fetch', jsonb_build_object(
        'artifactId', uploaded.artifact_id, 'sha256', encode(uploaded.content_sha256, 'hex'),
        'byteLength', uploaded.byte_size, 'mediaType', uploaded.media_type,
        'classification', uploaded.classification, 'classificationRegistryVersion', 1,
        'operationId', 'getClaimArtifactContent', 'authorization', 'attempt',
        'pathTemplate', '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content')));
  END IF;

  -- Compiled context: no items yet, delivered as the canonical empty snapshot.
  INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                              byte_size, media_type, storage_backend, storage_handle,
                              classification, status, metadata, created_by_principal_id,
                              finalized_at)
  VALUES (t, snapshot_artifact, p_run_id, p_work_item_id, sha256(snapshot_bytes),
          octet_length(snapshot_bytes), 'application/json', 'inline',
          'inline:' || snapshot_artifact, 'internal', 'finalized',
          jsonb_build_object('purpose', 'context_snapshot', 'inlineUtf8', snapshot_text,
                             'manifestId', p_context_manifest_id, 'snapshotId', snapshot_id),
          actor, clock_timestamp());
  context := jsonb_build_object(
    'manifest', jsonb_build_object(
      'manifestId', p_context_manifest_id, 'maxClassification', 'internal',
      'classificationRegistryVersion', 1, 'itemCount', 0, 'byteLength', 0,
      'items', '[]'::jsonb),
    'snapshot', jsonb_build_object(
      'artifactId', snapshot_artifact, 'sha256', encode(sha256(snapshot_bytes), 'hex'),
      'byteLength', octet_length(snapshot_bytes), 'mediaType', 'application/json',
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'snapshotId', snapshot_id, 'manifestId', p_context_manifest_id,
      'provenance', jsonb_build_object(
        'compilerVersion', 1,
        'configurationDigest', encode(sha256(convert_to(inst.config_fingerprint::text, 'UTF8')), 'hex'),
        'redactionPolicyVersion', 1),
      'delivery', jsonb_build_object('inlineUtf8', snapshot_text),
      'itemVersions', '[]'::jsonb));

  UPDATE core.runs SET input = jsonb_build_object(
      'artifactId', input_commitment->'artifactId', 'sha256', input_commitment->'sha256',
      'byteLength', input_commitment->'byteLength', 'mediaType', input_commitment->'mediaType')
   WHERE tenant_id = t AND run_id = p_run_id;
  UPDATE core.work_items SET payload = jsonb_build_object(
      'input', input_commitment,
      'context', context,
      'release', core.claim_release_compatibility())
   WHERE tenant_id = t AND work_item_id = p_work_item_id;
  PERFORM core.record_tenant_event(t, 'run.accepted', jsonb_build_object(
    'runId', p_run_id, 'workItemId', p_work_item_id, 'installationId', inst.installation_id));

  result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1, 'parentShape', 'run',
    'workItemId', p_work_item_id, 'dispatchId', p_work_item_id,
    'rootWorkItemId', p_work_item_id,
    'links', jsonb_build_object(
      'self', '/v1/runs/' || p_run_id,
      'events', '/v1/runs/' || p_run_id || '/events',
      'result', '/v1/runs/' || p_run_id || '/result'));
  PERFORM core.finish_idempotency(t, actor, 'queries.accept', p_idempotency_key, 202, result,
                                  'run', p_run_id);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb, jsonb)
  TO agentdb_api, agentdb_queue_api;

-- Admission runs `queries.accept` on the queue role's transaction, and the command layer
-- reads the recovery mode first.
GRANT EXECUTE ON FUNCTION core.recovery_mode() TO agentdb_queue_api;

-- ClaimResource.leaseExpiresAt is an RFC 3339 UTC timestamp ending in Z; the restored claim
-- emitted PostgreSQL's +00:00 form, which the claim contract (and the worker) reject.
CREATE OR REPLACE FUNCTION core.cmd_claim_work(p_attempt uuid, p_dispatch uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id',true),'')::uuid;
  item core.work_items;
  route jsonb;
  result jsonb;
  token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  deadline timestamptz := clock_timestamp()+interval '60 seconds';
BEGIN
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  SELECT wi.* INTO item FROM core.work_items wi JOIN core.runs r USING(tenant_id,run_id,definition_id)
    JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id,queue_name)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    WHERE wi.tenant_id=t AND w.worker_id=worker AND w.principal_id=actor AND w.status='active'
      AND w.revoked_at IS NULL AND d.lifecycle='active' AND wi.lifecycle='queued'
      AND wi.available_at<=clock_timestamp() AND wi.attempt_count<wi.max_attempts
      AND (wi.work_item_id=p_dispatch OR (p_dispatch IS NULL AND wi.job_id IS NULL))
    ORDER BY wi.priority DESC,wi.available_at,wi.created_at LIMIT 1 FOR UPDATE OF wi SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('installationId',i.installation_id,'definitionId',i.definition_id,'versionId',i.version_id,
      'deploymentId',d.deployment_id,'poolId',d.pool_id,'agentPrincipalId',i.principal_id,
      'executableSha256',encode(v.artifact_digest,'hex'),'manifestSha256',v.config_fingerprint->>'manifestSha256') INTO route
    FROM core.runs r JOIN core.agent_installations i USING(tenant_id,definition_id,installation_id,version_id)
    JOIN core.agent_versions v USING(tenant_id,definition_id,version_id)
    JOIN core.agent_deployments d USING(tenant_id,definition_id,installation_id)
    WHERE r.tenant_id=t AND r.run_id=item.run_id AND d.lifecycle='active' AND i.lifecycle='active';
  IF route IS NULL THEN PERFORM core.fail_closed('invalid_transition','cohort'); END IF;
  result := core.claim_idempotency(t,actor,'queue_claim',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.work_attempts(tenant_id,attempt_id,work_item_id,run_id,worker_id,generation,attempt_token_sha256,lease_expires_at)
    VALUES(t,p_attempt,item.work_item_id,item.run_id,worker,item.generation,sha256(convert_to(token,'UTF8')),deadline);
  UPDATE core.work_items SET lifecycle='claimed',attempt_count=attempt_count+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND work_item_id=item.work_item_id;
  UPDATE core.runs SET lifecycle='running',started_at=coalesce(started_at,clock_timestamp()),updated_at=clock_timestamp()
    WHERE tenant_id=t AND run_id=item.run_id;
  result := jsonb_build_object('contractVersion','agentdb.claim-resource.v2','tenantId',t,'tenantDerived',true,
    'principalId',route->'agentPrincipalId','effectiveCapabilities','[]'::jsonb,'route',route,
    'workItemId',item.work_item_id,'dispatchId',item.work_item_id,'attemptId',p_attempt,'generation',item.generation,
    'token',token,'leaseExpiresAt',to_char(deadline AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'runId',item.run_id,'parentShape','run',
    'parents',jsonb_build_object('parentShape','run','runId',item.run_id),
    'input',item.payload->'input','context',item.payload->'context','release',item.payload->'release');
  PERFORM core.finish_idempotency(t,actor,'queue_claim',p_key,201,result-'token','attempt',p_attempt);
  RETURN result;
END;
$$;
