SET LOCAL check_function_bodies = off;

-- Baseline 4.5: the worker hot path on the single queue (core.queue, 000400).
--
-- One table holds every claimable row of the database: `kind = 'work'` rows admitted by
-- POST /v1/queries and continuations, and `kind = 'intake'` rows admitted by processing and
-- mailbox sources. There are no queue names: a worker claims the ready rows of the
-- (definition, installation) pairs its pool actively deploys, in its own tenant, with
-- `FOR UPDATE SKIP LOCKED` on the partial ready index, ordered priority DESC, available_at ASC.
--
-- Row states: ready -> claimed -> done | parked | ready (retry, lease expiry) | dead.
-- A failed attempt never blocks the rows behind it: it returns the row to `ready` with a
-- backoff, or at max_attempts moves it to `dead` with dead_reason and a queue.dead_lettered
-- signal. Attempts are generation fenced: every redelivery raises the row generation, so a
-- stale attempt token can never settle the row again.
--
-- The coordinator replaces broker timers with three batched, SKIP LOCKED sweeps that are safe
-- to run from several coordinators at once:
--   core.sweep_due_timer_waits   due timer waits -> exactly one continuation row
--   core.sweep_expired_leases    expired attempt leases -> ready (crash redelivery) or dead
--   core.sweep_queue_retention   old done rows and discarded dead rows are deleted
--
-- Tables live in their domain files (core.queue, work_attempts, executions, checkpoints and
-- waits in 000400). This file holds functions and their grants only.

------------------------------------------------------------------------------
-- 0. Helpers
------------------------------------------------------------------------------

-- The lease a claim or heartbeat grants.
CREATE FUNCTION core.queue_lease_interval()
RETURNS interval LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT interval '60 seconds'
$$;
ALTER FUNCTION core.queue_lease_interval() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_lease_interval() FROM PUBLIC;

-- Retry backoff after the n-th failed attempt: 2^(n-1) seconds, at most five minutes.
CREATE FUNCTION core.queue_retry_backoff(p_attempt_count integer)
RETURNS interval LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT make_interval(secs => LEAST(power(2, GREATEST(p_attempt_count, 1) - 1), 300))
$$;
ALTER FUNCTION core.queue_retry_backoff(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_retry_backoff(integer) FROM PUBLIC;

-- A queue signal. The signal type is registered by 000900; until it is, only the event is
-- written, so a missing registration never aborts the worker transaction.
CREATE FUNCTION core.emit_queue_signal(p_tenant uuid, p_type text, p_code text,
  p_source text, p_details jsonb, p_related jsonb)
RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM core.record_tenant_event(p_tenant, p_type, p_details);
  IF NOT EXISTS (SELECT FROM core.signal_type_versions WHERE type_key = p_type AND type_version = 1) THEN
    RETURN NULL;
  END IF;
  INSERT INTO core.signals (tenant_id, source_identity, signal_type_key, severity, recoverability,
    consumer_planes, visibility_tier, related_objects, normalized_code, details, provenance,
    output_hash)
  VALUES (p_tenant, p_source, p_type, 'high', 'requires_operator',
    ARRAY['controller', 'performance']::text[], 'orchestrator', coalesce(p_related, '[]'::jsonb),
    p_code, p_details, jsonb_build_object('producer', 'agentdb.queue'),
    sha256(convert_to('agentdb.queue-signal.v1' || chr(31) || p_source, 'UTF8')))
  ON CONFLICT DO NOTHING
  RETURNING signal_id INTO v_id;
  RETURN v_id;
END;
$$;
ALTER FUNCTION core.emit_queue_signal(uuid, text, text, text, jsonb, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.emit_queue_signal(uuid, text, text, text, jsonb, jsonb) FROM PUBLIC;

-- Move one locked row to `dead`. The caller holds the row lock. The run fails, the dead
-- letter is announced, and the rows behind it stay claimable.
CREATE FUNCTION core.queue_dead_letter(p_tenant uuid, p_item uuid, p_reason text, p_attempt uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  q core.queue;
BEGIN
  UPDATE core.queue SET state = 'dead', dead_reason = left(coalesce(p_reason, 'attempts_exhausted'), 256),
      dead_at = clock_timestamp(), updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant AND item_id = p_item AND state IN ('ready', 'claimed', 'held', 'parked')
  RETURNING * INTO q;
  IF NOT FOUND THEN RETURN; END IF;
  IF q.run_id IS NOT NULL THEN
    UPDATE core.runs SET lifecycle = 'failed', finished_at = clock_timestamp(),
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND run_id = q.run_id
       AND lifecycle NOT IN ('succeeded', 'failed', 'cancelled');
  END IF;
  PERFORM core.emit_queue_signal(p_tenant, 'queue.dead_lettered', 'QUEUE_DEAD_LETTERED',
    'queue.dead_lettered:' || p_item::text || ':' || q.generation::text,
    jsonb_build_object('itemId', p_item, 'kind', q.kind, 'definitionId', q.definition_id,
      'runId', q.run_id, 'attemptId', p_attempt, 'generation', q.generation,
      'attemptCount', q.attempt_count, 'maxAttempts', q.max_attempts, 'deadReason', q.dead_reason),
    jsonb_build_array(jsonb_build_object('kind', 'queue_item', 'id', p_item)));
END;
$$;
ALTER FUNCTION core.queue_dead_letter(uuid, uuid, text, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_dead_letter(uuid, uuid, text, uuid) FROM PUBLIC;

-- The release a claim was admitted under; schemaSurface is the newest applied migration.
CREATE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.3.0',
    'apiVersion', '0.3.0',
    'schemaSurface', (SELECT version || '__' || slug FROM core.schema_migrations
                       ORDER BY version DESC LIMIT 1),
    'queueSurface', 'core.queue/1',
    'sdkSurface', '1/0.3.0',
    'claimPayloadVersion', 2
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.claim_release_compatibility() TO agentdb_api, agentdb_coordinator;

------------------------------------------------------------------------------
-- 1. Worker credential and pool membership
------------------------------------------------------------------------------

-- A pool accepts workers while it actively deploys at least one active installation.
CREATE FUNCTION core.pool_accepts_worker(p_tenant uuid, p_pool uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.agent_deployments d JOIN core.agent_installations i
      ON i.tenant_id = d.tenant_id AND i.installation_id = d.installation_id
     AND i.definition_id = d.definition_id
     WHERE d.tenant_id = p_tenant AND d.pool_id = p_pool
       AND d.lifecycle = 'active' AND i.lifecycle = 'active'
  );
$$;
ALTER FUNCTION core.pool_accepts_worker(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.pool_accepts_worker(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.resolve_worker_credential(p_digest bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior_scope text := core.current_scope();
  result jsonb;
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  result := (SELECT jsonb_build_object('workerPrincipalId', w.principal_id, 'tenantId', w.tenant_id,
        'workerId', w.worker_id, 'poolId', w.pool_id)
    FROM core.pool_workers w JOIN core.deployment_pools p USING (tenant_id, pool_id)
    JOIN core.principals a ON a.principal_id = w.principal_id JOIN core.tenants t USING (tenant_id)
    WHERE w.token_sha256 = p_digest AND w.status = 'active' AND w.revoked_at IS NULL
      AND a.status = 'active' AND p.lifecycle = 'active' AND t.lifecycle = 'active'
      AND core.pool_accepts_worker(w.tenant_id, w.pool_id));
  PERFORM set_config('agentdb.scope', coalesce(prior_scope, ''), true);
  RETURN result;
END;
$$;
ALTER FUNCTION core.resolve_worker_credential(bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_worker_credential(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.resolve_worker_credential(bytea) TO agentdb_api;

-- Whether the bound worker may claim this row: its pool actively deploys the row's
-- definition and installation in the worker's tenant.
CREATE FUNCTION core.worker_may_claim(p_tenant uuid, p_item uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.queue q
      JOIN core.agent_deployments d ON d.tenant_id = q.tenant_id
       AND d.definition_id = q.definition_id AND d.installation_id = q.installation_id
      JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
       AND i.installation_id = d.installation_id
      JOIN core.pool_workers w ON w.tenant_id = d.tenant_id AND w.pool_id = d.pool_id
     WHERE q.tenant_id = p_tenant AND q.item_id = p_item
       AND d.lifecycle = 'active' AND i.lifecycle = 'active'
       AND w.worker_id = nullif(current_setting('agentdb.worker_id', true), '')::uuid
       AND w.principal_id = core.current_principal_id() AND w.status = 'active'
       AND w.revoked_at IS NULL
  );
$$;
ALTER FUNCTION core.worker_may_claim(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_may_claim(uuid, uuid) FROM PUBLIC;

-- Whether the installation's bound modules are all active and every bound worker export
-- has its exact grant. core.worker_module_grants is defined by 010000.
CREATE FUNCTION core.worker_installation_ready(t uuid, inst uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT NOT EXISTS (
      SELECT FROM core.agent_installation_modules b
        JOIN core.tenant_module_installations m USING (tenant_id, module_key)
       WHERE b.tenant_id = t AND b.installation_id = inst AND m.status <> 'active')
    AND NOT EXISTS (SELECT FROM core.worker_module_grants(t, inst) WHERE NOT allowed)
$$;
ALTER FUNCTION core.worker_installation_ready(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_installation_ready(uuid, uuid) FROM PUBLIC;

------------------------------------------------------------------------------
-- 2. Live attempt and execution fences
------------------------------------------------------------------------------

CREATE FUNCTION core.live_worker_attempt(p_attempt uuid, p_generation integer)
RETURNS core.work_attempts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT wa.* INTO a FROM core.work_attempts wa JOIN core.pool_workers w USING (tenant_id, worker_id)
   WHERE wa.tenant_id = core.current_tenant_id() AND wa.attempt_id = p_attempt
     AND wa.attempt_id = nullif(current_setting('agentdb.attempt_id', true), '')::uuid
     AND wa.generation = p_generation AND wa.lifecycle = 'active'
     AND wa.lease_expires_at > clock_timestamp()
     AND w.principal_id = core.current_principal_id() AND w.revoked_at IS NULL AND w.status = 'active'
     AND w.worker_id = coalesce(nullif(current_setting('agentdb.worker_id', true), '')::uuid, w.worker_id)
   FOR UPDATE OF wa;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'worker lease'); END IF;
  RETURN a;
END;
$$;
ALTER FUNCTION core.live_worker_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.live_worker_attempt(uuid, integer) FROM PUBLIC;

CREATE FUNCTION core.live_worker_execution(p_execution uuid, p_generation integer)
RETURNS core.executions
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id = core.current_tenant_id()
    AND execution_id = p_execution AND generation = p_generation AND status = 'running';
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'execution'); END IF;
  PERFORM core.live_worker_attempt(e.attempt_id, p_generation);
  RETURN e;
END;
$$;
ALTER FUNCTION core.live_worker_execution(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.live_worker_execution(uuid, integer) FROM PUBLIC;

-- The stored receipt of a settled attempt for the same key and request, so a worker whose
-- response was lost gets the original answer instead of a second effect.
CREATE FUNCTION core.attempt_receipt(p_attempt uuid, p_operation text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
  r core.idempotency_records;
BEGIN
  IF p_key IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO r FROM core.idempotency_records
   WHERE tenant_id = core.current_tenant_id() AND principal_id = core.current_principal_id()
     AND operation = p_operation AND idempotency_key = p_key;
  IF NOT FOUND OR r.status <> 'completed' THEN RETURN NULL; END IF;
  IF r.request_sha256 <> p_hash OR r.resource_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
  END IF;
  RETURN r.response;
END;
$$;
ALTER FUNCTION core.attempt_receipt(uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attempt_receipt(uuid, text, text, bytea) FROM PUBLIC;

------------------------------------------------------------------------------
-- 3. Admission of query work (POST /v1/queries)
------------------------------------------------------------------------------

-- One run and one root `work` row for the installation's active deployment, with the input
-- committed as a finalized artifact and the compiled context delivered as the canonical
-- empty snapshot: the complete claim payload a ClaimResource requires.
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
  installations integer;
  input_bytes bytea;
  input_sha bytea;
  input_media text;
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
  -- Serialize the first submission of a key as well as its retries.
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || actor::text || 'queries.accept:'
    || coalesce(p_idempotency_key, ''), 190));
  replay := core.claim_idempotency(t, actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN
    RETURN replay;
  END IF;
  IF (p_case_id IS NULL) <> (p_task_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'case and task must be supplied together');
  END IF;
  IF p_case_id IS NOT NULL THEN
    -- Case writers: an active member or tenant admin of the tenant's default workspace.
    IF NOT EXISTS (SELECT FROM core.memberships m JOIN core.workspaces w USING (tenant_id)
        WHERE m.tenant_id = t AND m.principal_id = actor AND m.role_name IN ('member', 'tenant_admin')
          AND w.is_default AND w.lifecycle = 'active'
          AND (m.workspace_id IS NULL OR m.workspace_id = w.workspace_id)
          AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
          AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
      PERFORM core.fail_closed('permission_denied', 'case writer');
    END IF;
    IF NOT EXISTS (SELECT FROM core.cases c JOIN core.tasks k USING (tenant_id, case_id)
        WHERE c.tenant_id = t AND c.case_id = p_case_id AND c.lifecycle IN ('open', 'in_progress')
          AND k.task_id = p_task_id AND k.lifecycle = 'ready') THEN
      PERFORM core.fail_closed('not_found', 'ready case task');
    END IF;
  END IF;
  IF p_model_spend IS NOT NULL THEN
    PERFORM core.fail_closed('validation_failed', 'modelSpend admission is not supported');
  END IF;
  IF p_input_attachments IS NOT NULL AND jsonb_typeof(p_input_attachments) = 'array'
     AND jsonb_array_length(p_input_attachments) > 0 THEN
    PERFORM core.fail_closed('validation_failed', 'inputAttachments are not supported yet');
  END IF;

  -- Route: the named active installation, or the tenant's only active one, actively deployed.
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
  IF NOT EXISTS (SELECT FROM core.agent_deployments WHERE tenant_id = t
      AND installation_id = inst.installation_id AND definition_id = inst.definition_id
      AND lifecycle = 'active') THEN
    PERFORM core.fail_closed('not_found', 'active deployment');
  END IF;

  INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id, version_id,
                         request_id, config_fingerprint, lifecycle)
  VALUES (t, p_run_id, p_case_id, p_task_id, inst.installation_id, inst.definition_id, inst.version_id,
          left(p_idempotency_key, 128), inst.config_fingerprint, 'queued');
  INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, task_id,
                          run_id, root_item_id, state)
  VALUES (t, p_work_item_id, inst.definition_id, inst.installation_id, 'work', p_case_id, p_task_id,
          p_run_id, p_work_item_id, 'ready');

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
    input_commitment := jsonb_build_object(
      'artifactId', p_input_artifact_id, 'sha256', encode(input_sha, 'hex'),
      'byteLength', octet_length(input_bytes), 'mediaType', input_media,
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'delivery', jsonb_build_object('inlineUtf8', p_input_text));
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
  UPDATE core.queue SET payload = jsonb_build_object(
      'input', input_commitment,
      'context', context,
      'release', core.claim_release_compatibility())
   WHERE tenant_id = t AND item_id = p_work_item_id;
  PERFORM core.record_tenant_event(t, 'run.accepted', jsonb_build_object(
    'runId', p_run_id, 'workItemId', p_work_item_id, 'installationId', inst.installation_id));

  result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1,
    'parentShape', CASE WHEN p_task_id IS NULL THEN 'run' ELSE 'run_plus_task' END,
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
  TO agentdb_api;

------------------------------------------------------------------------------
-- 4. Claim (POST /v1/worker/claims)
------------------------------------------------------------------------------

-- Claim the next ready row of the worker's pool: FOR UPDATE SKIP LOCKED on the partial
-- ready index, priority DESC, available_at ASC. p_dispatch narrows the claim to one row.
-- Claiming an `intake` row creates its run. Returns NULL when nothing is claimable.
CREATE FUNCTION core.cmd_claim_work(p_attempt uuid, p_dispatch uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id', true), '')::uuid;
  w core.pool_workers;
  item core.queue;
  inst core.agent_installations;
  route jsonb;
  grants jsonb;
  result jsonb;
  task_only boolean;
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  deadline timestamptz := clock_timestamp() + core.queue_lease_interval();
BEGIN
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  SELECT * INTO w FROM core.pool_workers
   WHERE tenant_id = t AND worker_id = worker AND principal_id = actor
     AND status = 'active' AND revoked_at IS NULL;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied', 'pool membership'); END IF;
  result := core.claim_idempotency(t, actor, 'queue_claim', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;

  SELECT q.* INTO item FROM core.queue q
   WHERE q.tenant_id = t AND q.state = 'ready' AND q.available_at <= clock_timestamp()
     AND (p_dispatch IS NULL OR q.item_id = p_dispatch)
     AND (q.definition_id, q.installation_id) IN (
       SELECT d.definition_id, d.installation_id FROM core.agent_deployments d
         JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
          AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
        WHERE d.tenant_id = t AND d.pool_id = w.pool_id
          AND d.lifecycle = 'active' AND i.lifecycle = 'active')
   ORDER BY q.priority DESC, q.available_at ASC
   LIMIT 1
   FOR UPDATE OF q SKIP LOCKED;
  IF NOT FOUND THEN
    -- Nothing claimed: no receipt, so the same key may claim again later.
    DELETE FROM core.idempotency_records WHERE tenant_id = t AND principal_id = actor
      AND operation = 'queue_claim' AND idempotency_key = p_key AND status <> 'completed';
    RETURN NULL;
  END IF;

  task_only := item.payload->>'parentShape' = 'task';
  IF item.task_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT FROM core.tasks task JOIN core.cases c USING (tenant_id, case_id)
        WHERE task.tenant_id = t AND task.task_id = item.task_id AND task.case_id = item.case_id
          AND c.lifecycle IN ('open', 'in_progress', 'waiting')
          AND task.lifecycle IN ('ready', 'running', 'waiting')) THEN
      PERFORM core.fail_closed('invalid_transition', 'claim parents');
    END IF;
  END IF;
  IF task_only AND (item.task_id IS NULL OR item.case_id IS NULL) THEN
    PERFORM core.fail_closed('invalid_transition', 'task-only parents');
  END IF;

  SELECT * INTO inst FROM core.agent_installations
   WHERE tenant_id = t AND installation_id = item.installation_id AND lifecycle = 'active';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'cohort'); END IF;

  -- An intake row gets its run when it is first claimed.
  IF item.run_id IS NULL THEN
    item.run_id := gen_random_uuid();
    INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id,
                           version_id, request_id, config_fingerprint, lifecycle, input)
    VALUES (t, item.run_id, item.case_id, item.task_id, inst.installation_id, inst.definition_id,
            inst.version_id, left(item.external_key, 128), inst.config_fingerprint, 'queued',
            coalesce(item.payload->'input', '{}'::jsonb) - 'delivery');
    UPDATE core.queue SET run_id = item.run_id WHERE tenant_id = t AND item_id = item.item_id;
  END IF;

  SELECT jsonb_build_object('installationId', i.installation_id, 'definitionId', i.definition_id,
      'versionId', i.version_id, 'deploymentId', d.deployment_id, 'poolId', d.pool_id,
      'agentPrincipalId', i.principal_id, 'executableSha256', encode(v.artifact_digest, 'hex'),
      'manifestSha256', v.config_fingerprint->>'manifestSha256') INTO route
    FROM core.runs r JOIN core.agent_installations i
      ON i.tenant_id = r.tenant_id AND i.installation_id = item.installation_id
     AND i.definition_id = r.definition_id
    JOIN core.agent_versions v ON v.tenant_id = i.tenant_id AND v.definition_id = i.definition_id
     AND v.version_id = i.version_id
    JOIN core.agent_deployments d ON d.tenant_id = i.tenant_id AND d.definition_id = i.definition_id
     AND d.installation_id = i.installation_id AND d.pool_id = w.pool_id AND d.lifecycle = 'active'
    WHERE r.tenant_id = t AND r.run_id = item.run_id;
  IF route IS NULL THEN PERFORM core.fail_closed('invalid_transition', 'cohort'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('name', capability, 'scope', jsonb_build_object('moduleKey', module_key))
      ORDER BY capability, module_key), '[]') INTO grants
    FROM core.worker_module_grants(t, item.installation_id) HAVING bool_and(allowed) IS NOT FALSE;
  IF grants IS NULL OR NOT core.worker_installation_ready(t, item.installation_id) THEN
    PERFORM core.fail_closed('permission_denied', 'worker installation not ready');
  END IF;

  INSERT INTO core.work_attempts (tenant_id, attempt_id, work_item_id, run_id, worker_id, generation,
                                  attempt_token_sha256, lease_expires_at)
  VALUES (t, p_attempt, item.item_id, item.run_id, worker, item.generation,
          sha256(convert_to(token, 'UTF8')), deadline);
  UPDATE core.queue SET state = 'claimed', attempt_count = attempt_count + 1, updated_at = clock_timestamp()
   WHERE tenant_id = t AND item_id = item.item_id;
  UPDATE core.runs SET lifecycle = 'running', started_at = coalesce(started_at, clock_timestamp()),
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND run_id = item.run_id;
  result := jsonb_build_object('contractVersion', 'agentdb.claim-resource.v2', 'tenantId', t,
    'tenantDerived', true, 'principalId', route->'agentPrincipalId', 'effectiveCapabilities', grants,
    'route', route, 'kind', item.kind, 'workItemId', item.item_id, 'dispatchId', item.item_id,
    'attemptId', p_attempt, 'generation', item.generation, 'token', token,
    'leaseExpiresAt', to_char(deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'runId', item.run_id, 'parentShape', 'run',
    'parents', jsonb_build_object('parentShape', 'run', 'runId', item.run_id),
    'input', item.payload->'input', 'context', item.payload->'context', 'release', item.payload->'release');
  IF item.payload ? 'resume' THEN
    result := result || jsonb_build_object('resume', item.payload->'resume');
  END IF;
  IF task_only THEN
    -- Task-only work exposes no run parent and no run spend (claim contract).
    result := (result - 'runId') || jsonb_build_object('parentShape', 'task', 'parents',
      jsonb_build_object('parentShape', 'task', 'caseId', item.case_id, 'taskId', item.task_id));
  ELSIF item.task_id IS NOT NULL THEN
    result := result || jsonb_build_object('parentShape', 'run_plus_task', 'parents',
      jsonb_build_object('parentShape', 'run_plus_task', 'runId', item.run_id,
        'caseId', item.case_id, 'taskId', item.task_id));
  END IF;
  PERFORM core.finish_idempotency(t, actor, 'queue_claim', p_key, 201, result - 'token', 'attempt', p_attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) TO agentdb_api;

-- A claim whose response was lost: reissue the bearer only for the same live lease and worker,
-- invalidating the previous token. Bearer material never enters the idempotency record.
CREATE FUNCTION core.queue_replay_claim(p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  replay core.idempotency_records%ROWTYPE;
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO replay FROM core.idempotency_records
    WHERE tenant_id = core.current_tenant_id() AND principal_id = core.current_principal_id()
      AND operation = 'queue_claim' AND idempotency_key = p_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF replay.request_sha256 <> p_hash THEN PERFORM core.fail_closed('idempotency_conflict', 'claim'); END IF;
  IF replay.status <> 'completed' THEN PERFORM core.fail_closed('conflict', 'claim in progress'); END IF;
  UPDATE core.work_attempts SET attempt_token_sha256 = sha256(convert_to(token, 'UTF8'))
    WHERE tenant_id = replay.tenant_id AND attempt_id = replay.resource_id AND lifecycle = 'active'
      AND lease_expires_at > clock_timestamp()
      AND worker_id = nullif(current_setting('agentdb.worker_id', true), '')::uuid;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'claim expired'); END IF;
  IF NOT core.worker_installation_ready(replay.tenant_id, (replay.response#>>'{route,installationId}')::uuid)
    OR replay.response->'effectiveCapabilities' IS DISTINCT FROM (
      SELECT coalesce(jsonb_agg(jsonb_build_object('name', capability, 'scope', jsonb_build_object('moduleKey', module_key))
        ORDER BY capability, module_key), '[]') FROM core.worker_module_grants(replay.tenant_id,
          (replay.response#>>'{route,installationId}')::uuid) WHERE allowed) THEN
    PERFORM core.fail_closed('permission_denied', 'claim authority changed');
  END IF;
  RETURN jsonb_set(replay.response, '{token}', to_jsonb(token));
END;
$$;
ALTER FUNCTION core.queue_replay_claim(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_claim(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_claim(text, bytea) TO agentdb_api;

------------------------------------------------------------------------------
-- 5. Heartbeat, executions and checkpoints
------------------------------------------------------------------------------

CREATE FUNCTION core.cmd_heartbeat_attempt(p_attempt uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt, p_generation);
  deadline timestamptz := clock_timestamp() + core.queue_lease_interval();
BEGIN
  UPDATE core.work_attempts SET heartbeat_at = clock_timestamp(), lease_expires_at = deadline
   WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt;
  RETURN jsonb_build_object('attemptId', p_attempt, 'generation', p_generation, 'lifecycle', 'active',
    'alive', true,
    'leaseExpiresAt', to_char(deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
END;
$$;
ALTER FUNCTION core.cmd_heartbeat_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_heartbeat_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_heartbeat_attempt(uuid, integer) TO agentdb_api;

CREATE FUNCTION core.cmd_start_execution(p_execution uuid, p_attempt uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt, p_generation);
BEGIN
  IF EXISTS (SELECT FROM core.executions WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt
      AND status = 'running') THEN
    PERFORM core.fail_closed('invalid_transition', 'execution already running');
  END IF;
  INSERT INTO core.executions (tenant_id, execution_id, run_id, work_item_id, attempt_id, generation,
                               config_fingerprint)
    SELECT a.tenant_id, p_execution, a.run_id, a.work_item_id, p_attempt, p_generation, config_fingerprint
      FROM core.runs WHERE tenant_id = a.tenant_id AND run_id = a.run_id;
  RETURN jsonb_build_object('executionId', p_execution, 'attemptId', p_attempt, 'lifecycle', 'running');
END;
$$;
ALTER FUNCTION core.cmd_start_execution(uuid, uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_start_execution(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_start_execution(uuid, uuid, integer) TO agentdb_api;

CREATE FUNCTION core.cmd_finish_execution(p_execution uuid, p_generation integer, p_state text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution, p_generation);
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('succeeded', 'failed', 'interrupted') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.executions SET status = CASE WHEN p_state = 'interrupted' THEN 'cancelled' ELSE p_state END,
      finished_at = clock_timestamp()
    WHERE tenant_id = e.tenant_id AND execution_id = p_execution AND status = 'running';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'execution'); END IF;
  RETURN jsonb_build_object('executionId', p_execution, 'attemptId', e.attempt_id, 'lifecycle', p_state);
END;
$$;
ALTER FUNCTION core.cmd_finish_execution(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_execution(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_execution(uuid, integer, text) TO agentdb_api;

CREATE FUNCTION core.cmd_record_evidence(p_execution uuid, p_generation integer, p_sha text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution, p_generation);
  result jsonb;
BEGIN
  SELECT jsonb_build_object('executionId', p_execution, 'artifactId', artifact_id, 'sha256', p_sha) INTO result
    FROM core.artifacts WHERE tenant_id = e.tenant_id AND work_item_id = e.work_item_id
      AND content_sha256 = core.require_sha256(p_sha) AND status = 'finalized'
      AND metadata->>'executionId' = p_execution::text
    ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'evidence artifact'); END IF;
  PERFORM core.record_tenant_event(e.tenant_id, 'execution.evidence', result);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_record_evidence(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_evidence(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_evidence(uuid, integer, text) TO agentdb_api;

-- A checkpoint above the 65536-byte claim limit is rejected when it is written: claim delivery
-- inlines it as jsonb::text. Every checkpoint names the execution that wrote it.
CREATE FUNCTION core.cmd_create_checkpoint(p_id uuid, p_execution uuid, p_generation integer, p_state jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution, p_generation);
BEGIN
  IF p_state IS NULL OR jsonb_typeof(p_state) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint payload');
  END IF;
  IF octet_length(convert_to(p_state::text, 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint bytes');
  END IF;
  INSERT INTO core.checkpoints (tenant_id, checkpoint_id, run_id, work_item_id, attempt_id, generation,
                                execution_id, state, state_sha256)
    VALUES (e.tenant_id, p_id, e.run_id, e.work_item_id, e.attempt_id, p_generation, p_execution, p_state,
      sha256(convert_to(p_state::text, 'UTF8')));
  RETURN jsonb_build_object('checkpointId', p_id, 'executionId', p_execution, 'format', p_state->>'format');
END;
$$;
ALTER FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) TO agentdb_api;

-- The resume descriptor delivered with the next claim of a row.
CREATE FUNCTION core.checkpoint_resume(cp core.checkpoints)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('checkpointId', cp.checkpoint_id, 'artifactId', cp.checkpoint_id,
    'priorExecutionId', cp.execution_id, 'checkpointFormat', 'agentdb.checkpoint.v2',
    'sha256', encode(cp.state_sha256, 'hex'),
    'byteLength', octet_length(convert_to(cp.state::text, 'UTF8')),
    'mediaType', 'application/json', 'classification', 'internal', 'classificationRegistryVersion', 1,
    'delivery', jsonb_build_object('inlineUtf8', cp.state::text))
$$;
ALTER FUNCTION core.checkpoint_resume(core.checkpoints) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.checkpoint_resume(core.checkpoints) FROM PUBLIC;

-- Crash redelivery: the newest checkpoint of an expired attempt, verified against its
-- execution, digest, format, lineage and journal. Never falls back to an older checkpoint.
-- Returns the resume descriptor, NULL when the attempt wrote no checkpoint, or raises
-- invalid_transition / not_found for an unverifiable one.
CREATE FUNCTION core.verified_crash_resume(p_attempt core.work_attempts, p_tenant uuid, p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  p_item core.queue;
  cp core.checkpoints;
  body bytea;
  rt jsonb;
BEGIN
  SELECT * INTO p_item FROM core.queue WHERE tenant_id = p_tenant AND item_id = p_item_id;
  SELECT * INTO cp FROM core.checkpoints WHERE tenant_id = p_attempt.tenant_id
    AND attempt_id = p_attempt.attempt_id ORDER BY created_at DESC, checkpoint_id DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT convert_to(cp.state::text, 'UTF8') INTO body FROM core.executions e
    WHERE e.tenant_id = p_item.tenant_id AND e.run_id = p_item.run_id AND e.work_item_id = p_item.item_id
      AND e.attempt_id = p_attempt.attempt_id AND e.generation = p_item.generation
      AND e.status = 'running' AND e.execution_id = cp.execution_id AND e.run_id = cp.run_id
      AND e.work_item_id = cp.work_item_id AND e.generation = cp.generation;
  rt := cp.state->'runtime';
  IF body IS NULL OR octet_length(body) > 65536 OR sha256(body) <> cp.state_sha256 OR cp.format_version <> 2
    OR NOT cp.state @> '{"format":"agentdb.checkpoint.v2","resumeFormat":"agentdb.checkpoint.v2"}'
    OR cp.state->'pendingWaits' IS DISTINCT FROM '[]'::jsonb
    OR (rt IS NOT NULL AND NOT rt @> jsonb_build_object('execution_id', cp.execution_id,
      'identity', jsonb_build_object('tenant_id', p_item.tenant_id, 'run_id', p_item.run_id))) THEN
    PERFORM core.fail_closed('invalid_transition', 'unverified crash checkpoint');
  END IF;
  IF rt IS NOT NULL AND rt->>'original_work_id' IS DISTINCT FROM p_item.root_item_id::text THEN
    PERFORM core.fail_closed('invalid_transition', 'checkpoint lineage');
  END IF;
  IF rt->>'format' = 'cogit.runtime.continuation.v2' AND
    (jsonb_typeof(rt->'artifacts') IS DISTINCT FROM 'array' OR NOT rt ? 'index') THEN
    PERFORM core.fail_closed('invalid_transition', 'missing journal');
  END IF;
  IF rt ? 'index' AND NOT EXISTS (SELECT FROM core.artifacts ar
    WHERE ar.tenant_id = p_item.tenant_id AND ar.run_id = p_item.run_id AND ar.work_item_id = p_item.item_id
      AND ar.artifact_id::text = rt#>>'{index,id}' AND ar.status = 'finalized'
      AND ar.metadata->>'executionId' = cp.execution_id::text AND ar.media_type = 'application/json'
      AND ar.byte_size BETWEEN 1 AND 1048576
      AND rt->'index' @> jsonb_build_object('size', ar.byte_size, 'mime_type', ar.media_type,
        'metadata', jsonb_build_object('hash', encode(ar.content_sha256, 'hex')))) THEN
    PERFORM core.fail_closed('not_found', 'checkpoint journal');
  END IF;
  RETURN core.checkpoint_resume(cp);
END;
$$;
ALTER FUNCTION core.verified_crash_resume(core.work_attempts, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.verified_crash_resume(core.work_attempts, uuid, uuid) FROM PUBLIC;

------------------------------------------------------------------------------
-- 6. Complete, fail and park
------------------------------------------------------------------------------

CREATE FUNCTION core.cmd_complete_attempt(p_attempt uuid, p_generation integer, p_sha text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts;
  result jsonb := core.attempt_receipt(p_attempt, 'attempt.completed', p_key, p_hash);
BEGIN
  IF result IS NOT NULL THEN RETURN result; END IF;
  a := core.live_worker_attempt(p_attempt, p_generation);
  PERFORM core.require_sha256(p_sha);
  result := core.claim_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.completed', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  UPDATE core.work_attempts SET lifecycle = 'completed', finished_at = clock_timestamp()
    WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt;
  UPDATE core.executions SET status = 'succeeded', finished_at = clock_timestamp()
    WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt AND status = 'running';
  UPDATE core.queue SET state = 'done', updated_at = clock_timestamp()
    WHERE tenant_id = a.tenant_id AND item_id = a.work_item_id AND state = 'claimed'
      AND generation = p_generation;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'queue row'); END IF;
  UPDATE core.runs SET lifecycle = 'succeeded', finished_at = clock_timestamp(),
    version = version + 1, updated_at = clock_timestamp(), output = jsonb_build_object('sha256', p_sha)
    WHERE tenant_id = a.tenant_id AND run_id = a.run_id;
  result := jsonb_build_object('attemptId', p_attempt, 'generation', p_generation, 'lifecycle', 'completed',
    'runId', a.run_id);
  PERFORM core.record_tenant_event(a.tenant_id, 'attempt.completed', result);
  PERFORM core.finish_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.completed', p_key, 200,
    result, 'attempt', p_attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) TO agentdb_api;

-- A failed attempt returns its row to `ready` after a backoff with a new generation, or, when
-- the attempts are exhausted or the failure is not retryable, moves it to `dead`.
CREATE FUNCTION core.cmd_fail_attempt(p_attempt uuid, p_generation integer, p_key text, p_hash bytea,
  p_reason text DEFAULT NULL, p_retryable boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts;
  q core.queue;
  result jsonb := core.attempt_receipt(p_attempt, 'attempt.failed', p_key, p_hash);
  outcome text;
BEGIN
  IF result IS NOT NULL THEN RETURN result; END IF;
  a := core.live_worker_attempt(p_attempt, p_generation);
  result := core.claim_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.failed', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO q FROM core.queue WHERE tenant_id = a.tenant_id AND item_id = a.work_item_id
    AND state = 'claimed' AND generation = p_generation FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'queue row'); END IF;
  UPDATE core.work_attempts SET lifecycle = 'failed', finished_at = clock_timestamp(),
      error_code = left(p_reason, 128)
    WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt;
  UPDATE core.executions SET status = 'failed', finished_at = clock_timestamp()
    WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt AND status = 'running';
  IF coalesce(p_retryable, true) AND q.attempt_count < q.max_attempts THEN
    UPDATE core.queue SET state = 'ready', generation = generation + 1,
        available_at = clock_timestamp() + core.queue_retry_backoff(q.attempt_count),
        updated_at = clock_timestamp()
      WHERE tenant_id = q.tenant_id AND item_id = q.item_id;
    UPDATE core.runs SET lifecycle = 'queued', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = a.tenant_id AND run_id = a.run_id AND lifecycle = 'running';
    outcome := 'retry';
  ELSE
    PERFORM core.queue_dead_letter(q.tenant_id, q.item_id,
      CASE WHEN coalesce(p_retryable, true) THEN 'attempts_exhausted' ELSE coalesce(p_reason, 'not_retryable') END,
      p_attempt);
    outcome := 'dead';
  END IF;
  result := jsonb_build_object('attemptId', p_attempt, 'generation', p_generation, 'lifecycle', 'failed',
    'runId', a.run_id, 'itemState', CASE outcome WHEN 'retry' THEN 'ready' ELSE 'dead' END);
  PERFORM core.record_tenant_event(a.tenant_id, 'attempt.failed', result);
  PERFORM core.finish_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.failed', p_key, 200,
    result, 'attempt', p_attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea, text, boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea, text, boolean) TO agentdb_api;

-- The next generation of a row: a new `ready` row in the same lineage carrying the resume
-- descriptor. The predecessor is `done`. Callers hold the predecessor lock.
CREATE FUNCTION core.queue_continue(p_tenant uuid, p_item_id uuid, p_resume jsonb)
RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  p_item core.queue;
  successor uuid := gen_random_uuid();
BEGIN
  SELECT * INTO p_item FROM core.queue WHERE tenant_id = p_tenant AND item_id = p_item_id FOR UPDATE;
  INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, task_id,
                          run_id, parent_item_id, root_item_id, generation, state, priority,
                          max_attempts, payload)
  VALUES (p_item.tenant_id, successor, p_item.definition_id, p_item.installation_id, 'work',
          p_item.case_id, p_item.task_id, p_item.run_id, p_item.item_id,
          coalesce(p_item.root_item_id, p_item.item_id), p_item.generation + 1, 'ready',
          p_item.priority, p_item.max_attempts,
          (p_item.payload - 'resume') || CASE WHEN p_resume IS NULL THEN '{}'::jsonb
                                              ELSE jsonb_build_object('resume', p_resume) END);
  UPDATE core.queue SET state = 'done', updated_at = clock_timestamp()
   WHERE tenant_id = p_item.tenant_id AND item_id = p_item.item_id;
  UPDATE core.runs SET lifecycle = 'queued', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_item.tenant_id AND run_id = p_item.run_id AND lifecycle IN ('running', 'waiting');
  RETURN successor;
END;
$$;
ALTER FUNCTION core.queue_continue(uuid, uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_continue(uuid, uuid, jsonb) FROM PUBLIC;

-- Park on the current v2 checkpoint. With a pending wait the row is `parked` until the wait
-- settles (signal trigger or timer sweep); without one it continues at once as the next
-- generation. A repeated park with the same key returns the original receipt.
CREATE FUNCTION core.cmd_park_attempt(p_attempt uuid, p_generation integer, p_checkpoint uuid,
  p_key text DEFAULT NULL, p_hash bytea DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  a core.work_attempts;
  item core.queue;
  cp core.checkpoints;
  waiting boolean;
  successor uuid;
  resume jsonb;
  result jsonb := core.attempt_receipt(p_attempt, 'attempt.parked', p_key, p_hash);
BEGIN
  IF result IS NOT NULL THEN RETURN result; END IF;
  a := core.live_worker_attempt(p_attempt, p_generation);
  PERFORM core.queue_require_recovery_active();
  IF p_key IS NOT NULL THEN
    result := core.claim_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.parked', p_key, p_hash);
    IF result IS NOT NULL THEN RETURN result; END IF;
  END IF;
  SELECT * INTO item FROM core.queue WHERE tenant_id = a.tenant_id AND run_id = a.run_id
    AND item_id = a.work_item_id AND generation = p_generation AND state = 'claimed' FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'park predecessor'); END IF;
  SELECT c.* INTO cp FROM core.checkpoints c
    JOIN core.executions e USING (tenant_id, run_id, work_item_id, attempt_id, generation, execution_id)
    WHERE c.tenant_id = a.tenant_id AND c.attempt_id = p_attempt AND c.run_id = a.run_id
      AND c.work_item_id = a.work_item_id AND c.generation = p_generation AND e.status = 'running'
    ORDER BY c.created_at DESC, c.checkpoint_id DESC LIMIT 1;
  IF NOT FOUND OR cp.checkpoint_id IS DISTINCT FROM p_checkpoint OR cp.format_version <> 2
    OR cp.state->>'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
    OR cp.state->>'resumeFormat' IS DISTINCT FROM 'agentdb.checkpoint.v2'
    OR octet_length(convert_to(cp.state::text, 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('invalid_transition', 'current checkpoint v2 required');
  END IF;
  waiting := cp.state->'pendingWaits' IS DISTINCT FROM '[]'::jsonb OR EXISTS (
    SELECT FROM core.waits w WHERE w.tenant_id = a.tenant_id AND w.status = 'waiting'
      AND (w.run_id = a.run_id OR w.case_id = item.case_id OR w.task_id = item.task_id));
  resume := core.checkpoint_resume(cp);
  UPDATE core.executions SET status = 'parked', finished_at = clock_timestamp()
    WHERE tenant_id = a.tenant_id AND execution_id = cp.execution_id;
  UPDATE core.work_attempts SET lifecycle = 'parked', finished_at = clock_timestamp()
    WHERE tenant_id = a.tenant_id AND attempt_id = p_attempt;
  IF waiting THEN
    UPDATE core.queue SET state = 'parked', payload = item.payload || jsonb_build_object('resume', resume),
        updated_at = clock_timestamp()
      WHERE tenant_id = a.tenant_id AND item_id = item.item_id;
    UPDATE core.runs SET lifecycle = 'waiting', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = a.tenant_id AND run_id = a.run_id AND lifecycle = 'running';
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition', 'park run'); END IF;
  ELSE
    successor := core.queue_continue(item.tenant_id, item.item_id, resume);
  END IF;
  result := jsonb_strip_nulls(jsonb_build_object('attemptId', p_attempt, 'lifecycle', 'parked',
    'checkpointId', p_checkpoint, 'priorExecutionId', cp.execution_id, 'waiting', waiting,
    'successorDispatchId', successor));
  IF p_key IS NOT NULL THEN
    PERFORM core.finish_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.parked', p_key, 200,
      result, 'attempt', p_attempt);
  END IF;
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_park_attempt(uuid, integer, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid, integer, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid, integer, uuid, text, bytea) TO agentdb_api;

-- A parked row whose waits have all settled continues as exactly one next-generation row.
-- Signal-satisfied waits (000900 trigger) and the timer sweep both end here; the wait row
-- records the continuation once (waits_continuation_once_uidx).
CREATE FUNCTION core.queue_release_parked(p_tenant uuid, p_wait uuid, p_key text)
RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  w core.waits;
  item core.queue;
  successor uuid;
BEGIN
  SELECT * INTO w FROM core.waits WHERE tenant_id = p_tenant AND wait_id = p_wait;
  IF w.work_item_id IS NULL OR w.continuation_work_item_id IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO item FROM core.queue WHERE tenant_id = p_tenant AND item_id = w.work_item_id
    AND state = 'parked' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF EXISTS (SELECT FROM core.waits o WHERE o.tenant_id = p_tenant AND o.status = 'waiting'
      AND o.wait_id <> p_wait AND o.work_item_id = item.item_id) THEN
    RETURN NULL;
  END IF;
  successor := core.queue_continue(item.tenant_id, item.item_id, item.payload->'resume');
  UPDATE core.waits SET continuation_work_item_id = successor, continuation_key = p_key
   WHERE tenant_id = p_tenant AND wait_id = p_wait;
  RETURN successor;
END;
$$;
ALTER FUNCTION core.queue_release_parked(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_parked(uuid, uuid, text) FROM PUBLIC;

------------------------------------------------------------------------------
-- 7. Claim artifacts and execution artifacts
------------------------------------------------------------------------------

-- A claim may read its own row's input and context, artifacts its own executions wrote, the
-- completed-step evidence its exact resume checkpoint commits from the parent row, and the
-- journal evidence of a failed earlier generation that the checkpoint names.
CREATE FUNCTION core.cmd_get_claim_artifact(p_attempt uuid, p_artifact uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt, p_token);
  SELECT core.artifact_resource(ar) || jsonb_build_object('handle', ar.storage_handle) INTO result
    FROM core.work_attempts wa
    JOIN core.queue i ON i.tenant_id = wa.tenant_id AND i.item_id = wa.work_item_id
     AND i.run_id = wa.run_id AND i.generation = wa.generation
    JOIN core.artifacts ar ON ar.tenant_id = i.tenant_id AND ar.run_id = i.run_id
    LEFT JOIN core.executions e ON e.tenant_id = i.tenant_id AND e.run_id = i.run_id
      AND e.work_item_id = ar.work_item_id AND e.execution_id::text = ar.metadata->>'executionId'
    LEFT JOIN core.checkpoints cp ON cp.tenant_id = i.tenant_id AND cp.run_id = i.run_id
      AND cp.work_item_id = ar.work_item_id
      AND cp.checkpoint_id = (i.payload#>>'{resume,checkpointId}')::uuid AND cp.execution_id = e.execution_id
      AND cp.execution_id::text = i.payload#>>'{resume,priorExecutionId}' AND cp.attempt_id = e.attempt_id
      AND cp.generation = e.generation
    CROSS JOIN LATERAL (SELECT jsonb_build_object('id', ar.artifact_id, 'size', ar.byte_size,
      'mime_type', ar.media_type, 'metadata', jsonb_build_object('hash', encode(ar.content_sha256, 'hex'))) AS ref) evidence
    WHERE wa.tenant_id = core.current_tenant_id() AND wa.attempt_id = p_attempt AND ar.artifact_id = p_artifact
      AND ar.status = 'finalized'
      AND wa.worker_id = coalesce(nullif(current_setting('agentdb.worker_id', true), '')::uuid, wa.worker_id)
      AND ((ar.work_item_id = i.item_id AND (e.attempt_id = wa.attempt_id OR
        ar.artifact_id::text IN (i.payload#>>'{input,artifactId}', i.payload#>>'{context,snapshot,artifactId}')))
        OR (ar.work_item_id = i.parent_item_id AND EXISTS (SELECT FROM jsonb_path_query(cp.state,
          'strict $.runtime.pipelines.*.steps.* ? (@.phase == "completed").result', '{}', true) step
          WHERE step @> evidence.ref))
        OR (ar.work_item_id = i.item_id AND e.status = 'failed' AND e.generation < wa.generation AND (
          cp.state#>'{runtime,index}' @> evidence.ref
          OR (cp.state#>>'{runtime,format}' = 'cogit.runtime.continuation.v2' AND ar.media_type = 'application/json'
            AND cp.state#>'{runtime,artifacts}' @> jsonb_build_array(jsonb_build_array(ar.artifact_id,
              encode(ar.content_sha256, 'hex'), ar.byte_size)))
          OR (NOT (cp.state->'runtime' ? 'index') AND EXISTS (SELECT FROM unnest(ARRAY['model_slots.*.response',
            'pipelines.*.steps.*.result', 'loops.*.initial', 'loops.*.snapshot', 'loop_tools.*.request',
            'loop_tools.*.result']) path,
            LATERAL jsonb_path_query(cp.state, ('strict $.runtime.' || path)::jsonpath, '{}', true) obj
            WHERE obj @> evidence.ref)))));
  IF NOT FOUND OR result IS NULL THEN PERFORM core.fail_closed('not_found', 'claim artifact'); END IF;
  RETURN result;
END $$;
ALTER FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) TO agentdb_api;

CREATE FUNCTION core.cmd_allocate_execution_artifact(p_execution uuid, p_generation integer, p_media text,
  p_sha text, p_size bigint, p_key text, p_hash bytea, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
  result jsonb;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id = core.current_tenant_id() AND execution_id = p_execution;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  PERFORM core.bind_worker_attempt(e.attempt_id, p_token);
  PERFORM core.live_worker_execution(p_execution, p_generation);
  PERFORM set_config('agentdb.scope', 'tenant', true);
  result := core.cmd_allocate_artifact_upload(gen_random_uuid(), p_media, 'internal', p_sha, p_size, p_key, p_hash);
  PERFORM set_config('agentdb.scope', 'worker', true);
  UPDATE core.artifacts SET work_item_id = e.work_item_id, run_id = e.run_id,
    metadata = metadata || jsonb_build_object('executionId', p_execution)
    WHERE tenant_id = e.tenant_id AND artifact_id = (result->>'uploadId')::uuid
      AND coalesce(metadata->>'executionId', p_execution::text) = p_execution::text;
  IF NOT FOUND THEN PERFORM core.fail_closed('idempotency_conflict', 'execution'); END IF;
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) TO agentdb_api;

CREATE FUNCTION core.cmd_finalize_execution_artifact(p_execution uuid, p_generation integer, p_upload uuid,
  p_sha text, p_size bigint, p_key text, p_hash bytea, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
  result jsonb;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id = core.current_tenant_id() AND execution_id = p_execution;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  PERFORM core.bind_worker_attempt(e.attempt_id, p_token);
  PERFORM core.live_worker_execution(p_execution, p_generation);
  IF NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = e.tenant_id AND artifact_id = p_upload
      AND metadata->>'executionId' = p_execution::text) THEN
    PERFORM core.fail_closed('not_found', 'execution upload');
  END IF;
  PERFORM set_config('agentdb.scope', 'tenant', true);
  result := core.cmd_finalize_artifact_upload(p_upload, p_upload, p_sha, p_size, p_key, p_hash);
  PERFORM set_config('agentdb.scope', 'worker', true);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) TO agentdb_api;

CREATE FUNCTION core.cmd_get_execution_artifact_upload(p_execution uuid, p_upload uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
  result jsonb;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id = core.current_tenant_id() AND execution_id = p_execution;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  PERFORM core.bind_worker_attempt(e.attempt_id, p_token);
  PERFORM core.live_worker_execution(p_execution, e.generation);
  IF NOT EXISTS (SELECT FROM core.artifacts WHERE tenant_id = e.tenant_id AND artifact_id = p_upload
      AND metadata->>'executionId' = p_execution::text) THEN
    PERFORM core.fail_closed('not_found', 'execution upload');
  END IF;
  PERFORM set_config('agentdb.scope', 'tenant', true);
  result := core.get_artifact_upload(p_upload);
  PERFORM set_config('agentdb.scope', 'worker', true);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) TO agentdb_api;

------------------------------------------------------------------------------
-- 8. Coordinator maintenance sweeps (CONTEXT 3.4)
------------------------------------------------------------------------------

-- Due timer waits settle and release their parked row as exactly one continuation. Each wait
-- is locked with SKIP LOCKED, so concurrent coordinators never fire the same timer twice.
CREATE FUNCTION core.sweep_due_timer_waits(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  w core.waits;
  successor uuid;
  fired jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR w IN SELECT * FROM core.waits
      WHERE status = 'waiting' AND wait_kind = 'timer' AND wake_at IS NOT NULL
        AND wake_at <= clock_timestamp()
      ORDER BY wake_at, wait_id
      LIMIT LEAST(GREATEST(coalesce(p_limit, 100), 1), 1000)
      FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE core.waits SET status = 'satisfied', satisfied_at = clock_timestamp()
     WHERE tenant_id = w.tenant_id AND wait_id = w.wait_id AND status = 'waiting';
    successor := core.queue_release_parked(w.tenant_id, w.wait_id, 'timer');
    PERFORM core.record_tenant_event(w.tenant_id, 'timer.fired', jsonb_build_object('waitId', w.wait_id,
      'runId', w.run_id, 'workItemId', w.work_item_id, 'continuationItemId', successor));
    IF w.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = w.tenant_id
        AND case_id = w.case_id AND status = 'waiting') THEN
      UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = w.tenant_id AND case_id = w.case_id AND lifecycle = 'waiting';
    END IF;
    fired := fired || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('tenantId', w.tenant_id,
      'waitId', w.wait_id, 'continuationItemId', successor)));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN fired;
END;
$$;
ALTER FUNCTION core.sweep_due_timer_waits(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.sweep_due_timer_waits(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.sweep_due_timer_waits(integer) TO agentdb_coordinator;

-- Expired attempt leases: the attempt expires and its row is redelivered exactly once as the
-- next generation with the verified crash checkpoint, or goes to `dead` when the attempts are
-- exhausted or the checkpoint cannot be verified (poison).
CREATE FUNCTION core.sweep_expired_leases(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  a core.work_attempts;
  q core.queue;
  resume jsonb;
  poison text;
  swept jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR a IN SELECT * FROM core.work_attempts
      WHERE lifecycle = 'active' AND lease_expires_at <= clock_timestamp()
      ORDER BY lease_expires_at, attempt_id
      LIMIT LEAST(GREATEST(coalesce(p_limit, 100), 1), 1000)
      FOR UPDATE SKIP LOCKED
  LOOP
    SELECT * INTO q FROM core.queue WHERE tenant_id = a.tenant_id AND item_id = a.work_item_id
      AND state = 'claimed' AND generation = a.generation FOR UPDATE SKIP LOCKED;
    resume := NULL;
    poison := NULL;
    IF FOUND THEN
      BEGIN
        resume := core.verified_crash_resume(a, q.tenant_id, q.item_id);
      EXCEPTION WHEN OTHERS THEN
        poison := 'unverified_checkpoint';
      END;
    END IF;
    UPDATE core.work_attempts SET lifecycle = 'expired', finished_at = clock_timestamp(),
        error_code = coalesce(poison, 'lease_expired')
     WHERE tenant_id = a.tenant_id AND attempt_id = a.attempt_id;
    UPDATE core.executions SET status = 'failed', finished_at = clock_timestamp()
     WHERE tenant_id = a.tenant_id AND attempt_id = a.attempt_id AND status = 'running';
    IF q.item_id IS NULL THEN
      CONTINUE;
    ELSIF poison IS NOT NULL OR q.attempt_count >= q.max_attempts THEN
      PERFORM core.queue_dead_letter(q.tenant_id, q.item_id, coalesce(poison, 'lease_expired_attempts_exhausted'),
        a.attempt_id);
    ELSE
      UPDATE core.queue SET state = 'ready', generation = generation + 1, available_at = clock_timestamp(),
          payload = CASE WHEN resume IS NULL THEN payload ELSE payload || jsonb_build_object('resume', resume) END,
          updated_at = clock_timestamp()
       WHERE tenant_id = q.tenant_id AND item_id = q.item_id;
      UPDATE core.runs SET lifecycle = 'queued', version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = q.tenant_id AND run_id = q.run_id AND lifecycle = 'running';
    END IF;
    PERFORM core.record_tenant_event(a.tenant_id, 'attempt.expired', jsonb_strip_nulls(jsonb_build_object(
      'attemptId', a.attempt_id, 'workItemId', a.work_item_id, 'generation', a.generation,
      'resumed', resume IS NOT NULL, 'poison', poison)));
    swept := swept || jsonb_build_array(jsonb_build_object('tenantId', a.tenant_id,
      'attemptId', a.attempt_id, 'itemId', a.work_item_id));
    q := NULL;
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN swept;
END;
$$;
ALTER FUNCTION core.sweep_expired_leases(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.sweep_expired_leases(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.sweep_expired_leases(integer) TO agentdb_coordinator;

-- Retention: `done` rows and discarded `dead` rows (dead_reason 'discarded') older than the
-- window are deleted in small SKIP LOCKED batches with their attempts and executions.
-- Undiscarded dead rows are never deleted. Rows still referenced by checkpoints, artifacts,
-- actions, waits or a surviving lineage row stay until those go.
CREATE FUNCTION core.sweep_queue_retention(p_window interval DEFAULT interval '7 days',
  p_limit integer DEFAULT 500)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  cutoff timestamptz := clock_timestamp() - coalesce(p_window, interval '7 days');
  deleted integer;
BEGIN
  IF p_window IS NOT NULL AND p_window < interval '0' THEN
    PERFORM core.fail_closed('validation_failed', 'retention window');
  END IF;
  PERFORM set_config('agentdb.scope', 'platform', true);
  CREATE TEMP TABLE IF NOT EXISTS queue_retention_batch (tenant_id uuid, item_id uuid) ON COMMIT DROP;
  TRUNCATE queue_retention_batch;
  INSERT INTO queue_retention_batch
    SELECT q.tenant_id, q.item_id FROM core.queue q
     WHERE ((q.state = 'done' AND q.updated_at < cutoff)
         OR (q.state = 'dead' AND q.dead_reason = 'discarded' AND q.dead_at < cutoff))
       AND NOT EXISTS (SELECT FROM core.checkpoints c WHERE c.tenant_id = q.tenant_id AND c.work_item_id = q.item_id)
       AND NOT EXISTS (SELECT FROM core.artifacts r WHERE r.tenant_id = q.tenant_id AND r.work_item_id = q.item_id)
       AND NOT EXISTS (SELECT FROM core.actions x WHERE x.tenant_id = q.tenant_id AND x.work_item_id = q.item_id)
       AND NOT EXISTS (SELECT FROM core.waits w WHERE w.tenant_id = q.tenant_id
         AND (w.work_item_id = q.item_id OR w.continuation_work_item_id = q.item_id))
       AND NOT EXISTS (SELECT FROM core.attention_items n WHERE n.tenant_id = q.tenant_id AND n.work_item_id = q.item_id)
     ORDER BY q.updated_at
     LIMIT LEAST(GREATEST(coalesce(p_limit, 500), 1), 5000)
     FOR UPDATE OF q SKIP LOCKED;
  -- Lineage: keep a row while a row outside the batch still points at it.
  DELETE FROM queue_retention_batch b WHERE EXISTS (SELECT FROM core.queue c
    WHERE c.tenant_id = b.tenant_id AND (c.parent_item_id = b.item_id OR c.root_item_id = b.item_id)
      AND c.item_id <> b.item_id
      AND NOT EXISTS (SELECT FROM queue_retention_batch o WHERE o.tenant_id = c.tenant_id AND o.item_id = c.item_id));
  DELETE FROM core.executions e USING queue_retention_batch b
   WHERE e.tenant_id = b.tenant_id AND e.work_item_id = b.item_id;
  DELETE FROM core.work_attempts a USING queue_retention_batch b
   WHERE a.tenant_id = b.tenant_id AND a.work_item_id = b.item_id;
  DELETE FROM core.queue q USING queue_retention_batch b
   WHERE q.tenant_id = b.tenant_id AND q.item_id = b.item_id;
  GET DIAGNOSTICS deleted = ROW_COUNT;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN deleted;
END;
$$;
ALTER FUNCTION core.sweep_queue_retention(interval, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.sweep_queue_retention(interval, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.sweep_queue_retention(interval, integer) TO agentdb_coordinator;

-- Attempt credential binding for the worker request path (begin-request, runtime audit, attempt credential).
CREATE OR REPLACE FUNCTION core.bind_worker_attempt(p_attempt_id uuid, p_attempt_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_principal uuid := core.current_principal_id();
  v_tenant uuid;
BEGIN
  IF core.current_scope() IS DISTINCT FROM 'worker' OR v_principal IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'worker context required');
  END IF;
  IF p_attempt_id IS NULL OR p_attempt_token IS NULL OR btrim(p_attempt_token) = '' THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  -- Attempts are tenant rows: read them with platform visibility, then narrow to the tenant.
  PERFORM set_config('agentdb.scope', 'platform', true);
  SELECT wa.tenant_id INTO v_tenant
    FROM core.work_attempts wa
    LEFT JOIN core.pool_workers pw
      ON pw.tenant_id = wa.tenant_id AND pw.worker_id = wa.worker_id
   WHERE wa.attempt_id = p_attempt_id
     AND wa.attempt_token_sha256 = sha256(convert_to(btrim(p_attempt_token), 'UTF8'))
     AND wa.lifecycle = 'active'
     AND wa.lease_expires_at > clock_timestamp()
     AND (
       wa.worker_id IS NULL
       OR (pw.principal_id = v_principal AND pw.revoked_at IS NULL AND pw.status <> 'revoked')
     );
  PERFORM set_config('agentdb.scope', 'worker', true);
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  PERFORM set_config('agentdb.tenant_id', v_tenant::text, true);
  PERFORM set_config('agentdb.attempt_id', p_attempt_id::text, true);
END;
$$;
CREATE OR REPLACE FUNCTION core.verify_worker_attempt(
  p_attempt_id uuid,
  p_attempt_token_sha256 bytea,
  p_worker_principal_id uuid,
  p_bind_tenant boolean
)
RETURNS TABLE (
  tenant_id uuid,
  attempt_id uuid,
  work_item_id uuid,
  run_id uuid,
  generation integer,
  lease_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row record;
BEGIN
  SELECT wa.tenant_id, wa.attempt_id, wa.work_item_id, wa.run_id, wa.generation,
         wa.lease_expires_at
    INTO v_row
    FROM core.work_attempts wa
    LEFT JOIN core.pool_workers pw
      ON pw.tenant_id = wa.tenant_id AND pw.worker_id = wa.worker_id
   WHERE wa.attempt_id = p_attempt_id
     AND wa.attempt_token_sha256 = p_attempt_token_sha256
     AND (nullif(current_setting('agentdb.worker_id',true),'') IS NULL
          OR wa.worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid)
     AND wa.lifecycle = 'active'
     AND wa.lease_expires_at > clock_timestamp()
     AND (
       wa.worker_id IS NULL
       OR (
         p_worker_principal_id IS NOT NULL
         AND pw.principal_id = p_worker_principal_id
         AND pw.revoked_at IS NULL
         AND pw.status <> 'revoked'
       )
     );
  IF NOT FOUND THEN
    RETURN;
  END IF;
  PERFORM set_config('agentdb.attempt_id',p_attempt_id::text,true);
  IF p_bind_tenant THEN
    PERFORM set_config('agentdb.scope', 'worker', true);
    PERFORM set_config('agentdb.tenant_id', v_row.tenant_id::text, true);
  END IF;
  tenant_id := v_row.tenant_id;
  attempt_id := v_row.attempt_id;
  work_item_id := v_row.work_item_id;
  run_id := v_row.run_id;
  generation := v_row.generation;
  lease_expires_at := v_row.lease_expires_at;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION core.bind_worker_attempt(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bind_worker_attempt(uuid, text) TO agentdb_api, agentdb_coordinator;
REVOKE ALL ON FUNCTION core.verify_worker_attempt(uuid, bytea, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.verify_worker_attempt(uuid, bytea, uuid, boolean)
  TO agentdb_api, agentdb_coordinator;
