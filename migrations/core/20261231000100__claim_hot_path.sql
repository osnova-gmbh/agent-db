SET LOCAL check_function_bodies = off;
-- Claim and run-admission hot path (docs/reports/job-throughput-assessment.md, candidates 01-04
-- in scripts/bench/candidates). Results, authority checks and replay answers are unchanged.
--
-- 1. Run admission takes the per-tenant module-admission lock (168) SHARED. Concurrent run
--    inserts of one tenant no longer serialize; module install and upgrade still take it
--    EXCLUSIVE (commands/module-control.ts, deployment modules/session.ts), so they still
--    exclude every concurrent run insert and wait for the ones in flight.
-- 2. queue_ready_head_idx orders a tenant's ready set like the claim's ORDER BY, and the claim
--    filters it with the pool's active (definition, installation) pairs resolved into arrays
--    once, so the FOR UPDATE SKIP LOCKED pick reads the head instead of sorting the backlog.
--    The dispatch branch is its own exact-item query. An empty poll writes nothing.
-- 3. worker_module_grants and worker_installation_ready are plpgsql (cached plans per
--    connection) with a fast path for an installation without bound modules; the claim calls
--    worker_module_grants once and derives readiness from that result.
-- 4. A claim that creates its run inserts it running and sets queue.run_id in the claiming
--    UPDATE; query admission inserts runs.input and queue.payload with their final values.
-- 5. Query admission, claim and completion write one completed idempotency record at the end
--    instead of an in-progress INSERT and a completing UPDATE. Each caller already holds the
--    per-key lock (lock_request_key, the claim's per-key advisory lock, the attempt row lock),
--    replays and conflicts are answered from the same read first, and a racing writer without
--    the lock fails on the primary key, as before.
-- 6. core.cmd_claim_work_batch claims up to 64 rows in one transaction under one idempotency
--    key; cmd_claim_work keeps its signature and answers.
-- 7. live_worker_attempt reads the attempt by its primary key and checks the rest after.
-- 8. Attempt lookups get the indexes they filter on: executions (tenant_id, attempt_id) and a
--    unique work_attempts (attempt_id) (attempt ids are server-minted UUIDs).

CREATE OR REPLACE FUNCTION core.lock_approved_module_admission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(NEW.tenant_id::text,168));
  RETURN NEW;
END $$;

CREATE INDEX queue_ready_head_idx ON core.queue (tenant_id, priority DESC, available_at)
  INCLUDE (definition_id, installation_id) WHERE state = 'ready';
CREATE INDEX executions_attempt_idx ON core.executions (tenant_id, attempt_id);
CREATE UNIQUE INDEX work_attempts_attempt_uidx ON core.work_attempts (attempt_id);

-- The stored answer of a completed key, NULL when none; a different request under the key
-- fails closed. Reads only: the caller holds the per-key lock and writes the record once.
CREATE FUNCTION core.replay_idempotency(p_tenant_id uuid, p_principal_id uuid, p_operation text,
  p_idempotency_key text, p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_row core.idempotency_records%ROWTYPE;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'Idempotency-Key required');
  END IF;
  IF p_tenant_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM core.idempotency_records
   WHERE tenant_id = p_tenant_id AND principal_id = p_principal_id
     AND operation = p_operation AND idempotency_key = p_idempotency_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_row.request_sha256 <> p_request_hash THEN
    PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
  END IF;
  RETURN CASE WHEN v_row.status = 'completed' THEN v_row.response END;
END $$;
-- Writes the completed record in one statement. A leftover unfinished record of the same
-- request is completed; a completed one or a different request fails closed.
CREATE FUNCTION core.record_idempotency(p_tenant_id uuid, p_principal_id uuid, p_operation text,
  p_idempotency_key text, p_request_hash bytea, p_status integer, p_body jsonb,
  p_resource_kind text, p_resource_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_tenant_id IS NULL THEN RETURN; END IF;
  INSERT INTO core.idempotency_records AS r (tenant_id, principal_id, operation, idempotency_key,
      request_sha256, status, http_status, response, resource_kind, resource_id, expires_at)
  VALUES (p_tenant_id, p_principal_id, p_operation, p_idempotency_key, p_request_hash, 'completed',
      p_status, p_body, p_resource_kind, p_resource_id, clock_timestamp() + interval '24 hours')
  ON CONFLICT (tenant_id, principal_id, operation, idempotency_key) DO UPDATE
     SET status = 'completed', http_status = EXCLUDED.http_status, response = EXCLUDED.response,
         resource_kind = EXCLUDED.resource_kind, resource_id = EXCLUDED.resource_id,
         updated_at = clock_timestamp()
   WHERE r.status <> 'completed' AND r.request_sha256 = EXCLUDED.request_sha256;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
  END IF;
END $$;
ALTER FUNCTION core.replay_idempotency(uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
ALTER FUNCTION core.record_idempotency(uuid, uuid, text, text, bytea, integer, jsonb, text, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.replay_idempotency(uuid, uuid, text, text, bytea),
  core.record_idempotency(uuid, uuid, text, text, bytea, integer, jsonb, text, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.worker_module_grants(t uuid, inst uuid)
RETURNS TABLE(module_key text, capability text, allowed boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT FROM core.agent_installation_modules b
      WHERE b.tenant_id = t AND b.installation_id = inst) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT DISTINCT b.module_key, ex->>'capability', EXISTS (
    SELECT FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=i.principal_id AND g.revoked_at IS NULL
      AND g.scope=jsonb_build_object('moduleKey',b.module_key) AND g.capability=ex->>'capability')
  FROM core.agent_installations i JOIN core.agent_installation_modules b USING(tenant_id,installation_id)
    JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    JOIN core.module_versions v ON v.module_key=b.module_key AND v.version=m.module_version AND v.artifact_sha256=m.artifact_sha256
    CROSS JOIN LATERAL jsonb_array_elements(v.manifest->'exports') ex
  WHERE i.tenant_id=t AND i.installation_id=inst AND m.status='active' AND ex->'callerKinds' ? 'fenced_worker'
    AND b.approved_exports @> jsonb_build_array(jsonb_build_object('key',ex->>'key',
      'kind',ex->>'kind','exportVersion',ex->>'version','contractId',ex->>'contractId'));
END $$;
CREATE OR REPLACE FUNCTION core.worker_installation_ready(t uuid, inst uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM core.agent_installation_modules b
      WHERE b.tenant_id = t AND b.installation_id = inst) THEN
    RETURN true;
  END IF;
  RETURN NOT EXISTS (SELECT FROM core.agent_installation_modules b
        JOIN core.tenant_module_installations m USING (tenant_id, module_key)
       WHERE b.tenant_id = t AND b.installation_id = inst AND m.status <> 'active')
    AND NOT EXISTS (SELECT FROM core.worker_module_grants(t, inst) w WHERE NOT w.allowed);
END $$;

-- The claim of one ready row for a verified pool worker: the head of the pool's ready set, or
-- the named row; NULL when none is ready. Shared by the single and the batch claim, which check
-- scope, membership and idempotency first and record the answer.
CREATE FUNCTION core.claim_ready_work(w core.pool_workers, p_attempt uuid, p_dispatch uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := w.tenant_id; worker uuid := w.worker_id;
  item core.queue; inst core.agent_installations; route jsonb; grants jsonb; result jsonb;
  task_only boolean; new_run boolean := false; v_defs uuid[]; v_insts uuid[];
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  deadline timestamptz := clock_timestamp() + core.queue_lease_interval();
BEGIN
  IF p_dispatch IS NULL THEN
    SELECT array_agg(d.definition_id), array_agg(d.installation_id) INTO v_defs, v_insts
      FROM core.agent_deployments d JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
       AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
     WHERE d.tenant_id = t AND d.pool_id = w.pool_id AND d.lifecycle = 'active' AND i.lifecycle = 'active';
    IF v_insts IS NULL THEN RETURN NULL; END IF;
    -- Plain = ANY filters keep the planner on queue_ready_head_idx (no sort of the backlog).
    SELECT q.* INTO item FROM core.queue q
     WHERE q.tenant_id = t AND q.state = 'ready' AND q.available_at <= clock_timestamp()
       AND q.installation_id = ANY (v_insts) AND q.definition_id = ANY (v_defs)
     ORDER BY q.priority DESC, q.available_at ASC
     LIMIT 1
     FOR UPDATE OF q SKIP LOCKED;
    -- An installation has one definition, so a row whose definition is not its installation's
    -- matches no deployment; only then does the claim take the exact pair pick.
    IF FOUND AND item.definition_id IS DISTINCT FROM v_defs[array_position(v_insts, item.installation_id)] THEN
      SELECT q.* INTO item FROM core.queue q
       WHERE q.tenant_id = t AND q.state = 'ready' AND q.available_at <= clock_timestamp()
         AND (q.definition_id, q.installation_id) IN (
           SELECT d.definition_id, d.installation_id FROM core.agent_deployments d
             JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
              AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
            WHERE d.tenant_id = t AND d.pool_id = w.pool_id
              AND d.lifecycle = 'active' AND i.lifecycle = 'active')
       ORDER BY q.priority DESC, q.available_at ASC
       LIMIT 1
       FOR UPDATE OF q SKIP LOCKED;
    END IF;
  ELSE
    SELECT q.* INTO item FROM core.queue q
     WHERE q.tenant_id = t AND q.item_id = p_dispatch AND q.state = 'ready'
       AND q.available_at <= clock_timestamp()
       AND (q.definition_id, q.installation_id) IN (
         SELECT d.definition_id, d.installation_id FROM core.agent_deployments d
           JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
            AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
          WHERE d.tenant_id = t AND d.pool_id = w.pool_id
            AND d.lifecycle = 'active' AND i.lifecycle = 'active')
     FOR UPDATE OF q SKIP LOCKED;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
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
  IF item.run_id IS NULL THEN
    item.run_id := gen_random_uuid();
    new_run := true;
    INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id,
        version_id, request_id, config_fingerprint, lifecycle, input, started_at)
    VALUES (t, item.run_id, item.case_id, item.task_id, inst.installation_id, inst.definition_id,
            inst.version_id, left(item.external_key, 128), inst.config_fingerprint, 'running',
            coalesce(item.payload->'input', '{}'::jsonb) - 'delivery', clock_timestamp());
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
  -- NULL when a bound export lacks its grant: readiness is that plus no inactive bound module.
  SELECT coalesce(jsonb_agg(jsonb_build_object('name', capability, 'scope', jsonb_build_object('moduleKey', module_key))
      ORDER BY capability, module_key), '[]') INTO grants
    FROM core.worker_module_grants(t, item.installation_id) HAVING bool_and(allowed) IS NOT FALSE;
  grants := core.claim_capabilities(t, inst.principal_id, grants);
  IF grants IS NULL OR EXISTS (SELECT FROM core.agent_installation_modules b
        JOIN core.tenant_module_installations m USING (tenant_id, module_key)
       WHERE b.tenant_id = t AND b.installation_id = item.installation_id AND m.status <> 'active') THEN
    PERFORM core.fail_closed('permission_denied', 'worker installation not ready');
  END IF;
  INSERT INTO core.work_attempts (tenant_id, attempt_id, work_item_id, run_id, worker_id,
      generation, attempt_token_sha256, lease_expires_at)
  VALUES (t, p_attempt, item.item_id, item.run_id, worker, item.generation,
          sha256(convert_to(token, 'UTF8')), deadline);
  UPDATE core.queue SET state = 'claimed', run_id = item.run_id, attempt_count = attempt_count + 1,
      updated_at = clock_timestamp()
   WHERE tenant_id = t AND item_id = item.item_id;
  IF NOT new_run THEN
    UPDATE core.runs SET lifecycle = 'running', started_at = coalesce(started_at, clock_timestamp()),
        updated_at = clock_timestamp()
     WHERE tenant_id = t AND run_id = item.run_id;
  END IF;
  result := jsonb_build_object('contractVersion', 'agentdb.claim-resource.v2', 'tenantId', t,
    'tenantDerived', true, 'principalId', route->'agentPrincipalId', 'effectiveCapabilities', grants,
    'route', route, 'kind', item.kind, 'workItemId', item.item_id, 'dispatchId', item.item_id,
    'attemptId', p_attempt, 'generation', item.generation, 'token', token,
    'leaseExpiresAt', to_char(deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'runId', item.run_id, 'parentShape', 'run',
    'parents', jsonb_build_object('parentShape', 'run', 'runId', item.run_id),
    'input', item.payload->'input', 'context', item.payload->'context', 'release', item.payload->'release');
  IF item.payload ? 'resume' THEN result := result || jsonb_build_object('resume', item.payload->'resume'); END IF;
  IF task_only THEN
    result := (result - 'runId') || jsonb_build_object('parentShape', 'task', 'parents',
      jsonb_build_object('parentShape', 'task', 'caseId', item.case_id, 'taskId', item.task_id));
  ELSIF item.task_id IS NOT NULL THEN
    result := result || jsonb_build_object('parentShape', 'run_plus_task', 'parents',
      jsonb_build_object('parentShape', 'run_plus_task', 'runId', item.run_id,
        'caseId', item.case_id, 'taskId', item.task_id));
  END IF;
  RETURN result;
END $$;
CREATE OR REPLACE FUNCTION core.cmd_claim_work(p_attempt uuid, p_dispatch uuid, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id', true), '')::uuid; w core.pool_workers;
  result jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO w FROM core.pool_workers
   WHERE tenant_id = t AND worker_id = worker AND principal_id = actor
     AND status = 'active' AND revoked_at IS NULL;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied', 'pool membership'); END IF;
  result := core.replay_idempotency(t, actor, 'queue_claim', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  result := core.claim_ready_work(w, p_attempt, p_dispatch);
  IF result IS NULL THEN RETURN NULL; END IF;
  PERFORM core.record_idempotency(t, actor, 'queue_claim', p_key, p_hash, 201, result - 'token',
    'attempt', p_attempt);
  RETURN result;
END $$;
-- Claims up to p_limit (1..64) ready rows in one transaction, each exactly as cmd_claim_work
-- would, in the same priority and FIFO order. One idempotency key covers the batch: its one
-- completed record holds the claims without tokens and their attempt ids, a replay returns
-- that list, and a different request under the key fails closed. An empty batch writes nothing.
CREATE FUNCTION core.cmd_claim_work_batch(p_limit integer, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id', true), '')::uuid; w core.pool_workers;
  result jsonb; claim jsonb; claims jsonb := '[]'; attempts jsonb := '[]'; attempt uuid;
BEGIN
  PERFORM core.require_scope('worker');
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 64 THEN
    PERFORM core.fail_closed('validation_failed', 'batch limit must be 1 to 64');
  END IF;
  SELECT * INTO w FROM core.pool_workers
   WHERE tenant_id = t AND worker_id = worker AND principal_id = actor
     AND status = 'active' AND revoked_at IS NULL;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied', 'pool membership'); END IF;
  result := core.replay_idempotency(t, actor, 'queue_claim_batch', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  FOR i IN 1 .. p_limit LOOP
    attempt := gen_random_uuid();
    claim := core.claim_ready_work(w, attempt, NULL);
    EXIT WHEN claim IS NULL;
    claims := claims || jsonb_build_array(claim);
    attempts := attempts || to_jsonb(attempt);
  END LOOP;
  result := jsonb_build_object('contractVersion', 'agentdb.claim-batch.v1', 'tenantId', t,
    'limit', p_limit, 'attemptIds', attempts, 'claims', claims);
  IF jsonb_array_length(claims) = 0 THEN RETURN result; END IF;
  PERFORM core.record_idempotency(t, actor, 'queue_claim_batch', p_key, p_hash, 201,
    result || jsonb_build_object('claims', (SELECT jsonb_agg(c - 'token' ORDER BY n)
      FROM jsonb_array_elements(claims) WITH ORDINALITY AS x(c, n))), 'attempt', NULL);
  RETURN result;
END $$;
ALTER FUNCTION core.claim_ready_work(core.pool_workers, uuid, uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_claim_work_batch(integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_ready_work(core.pool_workers, uuid, uuid),
  core.cmd_claim_work_batch(integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_work_batch(integer, text, bytea) TO agentdb_api;

-- The live attempt by its primary key, then the same checks as before: the attempt GUC, the
-- generation, an active unexpired lease, the worker GUC when set, and an active unrevoked pool
-- membership of the caller. Any mismatch is the same stale_attempt; the join it replaces could
-- keep a generic plan that scanned work_attempts.
CREATE OR REPLACE FUNCTION core.live_worker_attempt(p_attempt uuid, p_generation integer)
RETURNS core.work_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a core.work_attempts; t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  expected_attempt uuid := nullif(current_setting('agentdb.attempt_id', true), '')::uuid;
  expected_worker uuid := nullif(current_setting('agentdb.worker_id', true), '')::uuid;
BEGIN
  PERFORM core.require_scope('worker');
  IF t IS NULL OR p_attempt IS NULL OR p_attempt IS DISTINCT FROM expected_attempt THEN
    PERFORM core.fail_closed('stale_attempt', 'worker lease');
  END IF;
  SELECT wa.* INTO a FROM core.work_attempts wa
   WHERE wa.tenant_id = t AND wa.attempt_id = p_attempt FOR UPDATE;
  IF NOT FOUND OR a.generation IS DISTINCT FROM p_generation OR a.lifecycle <> 'active'
     OR NOT (a.lease_expires_at > clock_timestamp())
     OR (expected_worker IS NOT NULL AND a.worker_id IS DISTINCT FROM expected_worker)
     OR NOT EXISTS (SELECT FROM core.pool_workers w WHERE w.tenant_id = t AND w.worker_id = a.worker_id
       AND w.principal_id = actor AND w.revoked_at IS NULL AND w.status = 'active') THEN
    PERFORM core.fail_closed('stale_attempt', 'worker lease');
  END IF;
  RETURN a;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_complete_attempt(p_attempt uuid, p_generation integer, p_sha text, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a core.work_attempts;
  result jsonb := core.attempt_receipt(p_attempt, 'attempt.completed', p_key, p_hash);
BEGIN
  IF result IS NOT NULL THEN RETURN result; END IF;
  a := core.live_worker_attempt(p_attempt, p_generation);
  PERFORM core.require_sha256(p_sha);
  result := core.replay_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.completed', p_key, p_hash);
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
  PERFORM core.record_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.completed', p_key,
    p_hash, 200, result, 'attempt', p_attempt);
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION core.cmd_accept_query(p_run_id uuid, p_item_id uuid, p_input_artifact_id uuid,
  p_context_manifest_id uuid, p_input_sha256 text, p_input_text text, p_installation_id uuid,
  p_idempotency_key text, p_request_hash bytea, p_case_id uuid, p_task_id uuid, p_input_attachments jsonb,
  p_model_spend jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
  PERFORM core.lock_request_key(t, actor, 'queries.accept', p_idempotency_key);
  replay := core.replay_idempotency(t, actor, 'queries.accept', p_idempotency_key, p_request_hash);
  IF replay IS NOT NULL THEN RETURN replay; END IF;
  IF (p_case_id IS NULL) <> (p_task_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'case and task must be supplied together');
  END IF;
  IF p_case_id IS NOT NULL THEN
    PERFORM core.require_case_writer(t, actor, p_case_id);
    PERFORM 1 FROM core.tasks WHERE tenant_id = t AND case_id = p_case_id AND task_id = p_task_id
      AND lifecycle = 'ready' FOR NO KEY UPDATE;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'ready case task'); END IF;
  END IF;
  IF p_input_attachments IS NOT NULL AND jsonb_typeof(p_input_attachments) = 'array'
     AND jsonb_array_length(p_input_attachments) > 0 THEN
    PERFORM core.fail_closed('validation_failed', 'inputAttachments are not supported yet');
  END IF;
  IF p_installation_id IS NULL THEN
    SELECT count(*) INTO installations FROM core.agent_installations
     WHERE tenant_id = t AND lifecycle = 'active';
    IF installations <> 1 THEN PERFORM core.fail_closed('validation_failed', 'installationId required'); END IF;
    SELECT * INTO inst FROM core.agent_installations WHERE tenant_id = t AND lifecycle = 'active';
  ELSE
    SELECT * INTO inst FROM core.agent_installations
     WHERE tenant_id = t AND installation_id = p_installation_id AND lifecycle = 'active';
  END IF;
  IF inst.installation_id IS NULL THEN PERFORM core.fail_closed('not_found', 'active installation'); END IF;
  IF NOT EXISTS (SELECT FROM core.agent_deployments WHERE tenant_id = t
      AND installation_id = inst.installation_id AND lifecycle = 'active') THEN
    PERFORM core.fail_closed('not_found', 'active deployment');
  END IF;
  -- The input commitment and the context are computed first, so the run and the queue row are
  -- each written once with their final values; the artifacts follow (they reference both).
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
       AND (created_by_principal_id = actor OR core.processing_tenant_admin(t, actor))
     ORDER BY finalized_at DESC LIMIT 1
     FOR UPDATE;
    IF uploaded.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found', 'finalized input artifact'); END IF;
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
  context := jsonb_build_object(
    'manifest', jsonb_build_object(
      'manifestId', p_context_manifest_id, 'maxClassification', 'internal',
      'classificationRegistryVersion', 1, 'itemCount', 0, 'byteLength', 0, 'items', '[]'::jsonb),
    'snapshot', jsonb_build_object(
      'artifactId', snapshot_artifact, 'sha256', encode(sha256(snapshot_bytes), 'hex'),
      'byteLength', octet_length(snapshot_bytes), 'mediaType', 'application/json',
      'classification', 'internal', 'classificationRegistryVersion', 1,
      'snapshotId', snapshot_id, 'manifestId', p_context_manifest_id,
      'provenance', jsonb_build_object(
        'compilerVersion', 1,
        'configurationDigest', encode(sha256(convert_to(inst.config_fingerprint::text, 'UTF8')), 'hex'),
        'redactionPolicyVersion', 1), 'delivery', jsonb_build_object('inlineUtf8', snapshot_text),
      'itemVersions', '[]'::jsonb));
  INSERT INTO core.runs (tenant_id, run_id, case_id, task_id, installation_id, definition_id, version_id,
                         request_id, config_fingerprint, lifecycle, input)
  VALUES (t, p_run_id, p_case_id, p_task_id, inst.installation_id, inst.definition_id, inst.version_id,
          left(p_idempotency_key, 128), inst.config_fingerprint, 'queued', jsonb_build_object(
            'artifactId', input_commitment->'artifactId', 'sha256', input_commitment->'sha256',
            'byteLength', input_commitment->'byteLength', 'mediaType', input_commitment->'mediaType'));
  INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, case_id, task_id,
                          run_id, root_item_id, payload)
  VALUES (t, p_item_id, inst.definition_id, inst.installation_id, 'work', p_case_id, p_task_id,
          p_run_id, p_item_id, jsonb_build_object('input', input_commitment, 'context', context,
            'release', core.claim_release_compatibility()));
  IF p_input_text IS NOT NULL THEN
    INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                                byte_size, media_type, storage_backend, storage_handle,
                                classification, status, metadata, created_by_principal_id,
                                finalized_at)
    VALUES (t, p_input_artifact_id, p_run_id, p_item_id, input_sha,
            octet_length(input_bytes), input_media, 'inline', 'inline:' || p_input_artifact_id,
            'internal', 'finalized',
            jsonb_build_object('purpose', 'query_input', 'inlineUtf8', p_input_text),
            actor, clock_timestamp());
  ELSE
    UPDATE core.artifacts SET run_id = p_run_id, work_item_id = p_item_id
     WHERE tenant_id = t AND artifact_id = uploaded.artifact_id;
  END IF;
  INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id, content_sha256,
                              byte_size, media_type, storage_backend, storage_handle,
                              classification, status, metadata, created_by_principal_id,
                              finalized_at)
  VALUES (t, snapshot_artifact, p_run_id, p_item_id, sha256(snapshot_bytes),
          octet_length(snapshot_bytes), 'application/json', 'inline',
          'inline:' || snapshot_artifact, 'internal', 'finalized',
          jsonb_build_object('purpose', 'context_snapshot', 'inlineUtf8', snapshot_text,
                             'manifestId', p_context_manifest_id, 'snapshotId', snapshot_id),
          actor, clock_timestamp());
  PERFORM core.record_work_event(t, 'run.accepted', jsonb_build_object(
    'runId', p_run_id, 'itemId', p_item_id, 'installationId', inst.installation_id),
    p_case_id, p_task_id, p_run_id, p_item_id);
  result := jsonb_build_object(
    'runId', p_run_id, 'status', 'queued', 'version', 1,
    'parentShape', CASE WHEN p_task_id IS NULL THEN 'run' ELSE 'run_plus_task' END,
    'itemId', p_item_id, 'rootItemId', p_item_id, 'links', jsonb_build_object(
      'self', '/v1/runs/' || p_run_id, 'events', '/v1/runs/' || p_run_id || '/events',
      'result', '/v1/runs/' || p_run_id || '/result'));
  PERFORM core.record_idempotency(t, actor, 'queries.accept', p_idempotency_key, p_request_hash, 202,
    result, 'run', p_run_id);
  RETURN result;
END $$;
