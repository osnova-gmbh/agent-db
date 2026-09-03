-- Claim and execution start support task-only work and resume links.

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
  v_token bytea;
  v_tenant uuid;
  v_lifecycle text;
  v_pool uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.claims', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_dispatch_id IS NULL THEN
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker AND pw.status = 'active'
     WHERE d.lifecycle IN ('pending', 'published') AND w.lifecycle = 'queued'
     ORDER BY d.created_at
     LIMIT 1
     FOR UPDATE OF d;
  ELSE
    SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE dispatch_id = p_dispatch_id FOR UPDATE;
  END IF;
  IF v_dispatch.dispatch_id IS NULL THEN PERFORM core.fail_closed('not_found', 'dispatch'); END IF;
  v_tenant := v_dispatch.tenant_id;
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = v_tenant;
  IF v_lifecycle IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_tenant AND work_item_id = v_dispatch.work_item_id FOR UPDATE;
  SELECT COALESCE(r.pool_id, v_work.pool_id) INTO v_pool
    FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id = w.tenant_id AND r.run_id = w.run_id
   WHERE w.tenant_id = v_tenant AND w.work_item_id = v_work.work_item_id;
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
      v_result := jsonb_build_object(
        'attemptId', v_current.attempt_id, 'generation', v_current.generation,
        'token', encode(v_current.token_hash, 'hex'), 'dispatchId', v_current.dispatch_id,
        'runId', v_work.run_id, 'tenantDerived', true
      );
      PERFORM core.finish_idempotency(NULL, v_worker, 'worker.claims', p_idempotency_key, 200, v_result, 'attempt', v_current.attempt_id);
      RETURN v_result;
    END IF;
    IF v_current.lifecycle = 'active' THEN
      PERFORM core.fail_closed('invalid_transition', 'already claimed');
    END IF;
  END IF;
  IF v_work.lifecycle <> 'queued' THEN
    PERFORM core.fail_closed('invalid_transition', v_work.lifecycle);
  END IF;
  v_token := core.attempt_token_hash(p_attempt_id, v_work.generation, v_worker);
  INSERT INTO core.work_attempts (
    tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
    generation, token_hash, lease_expires_at, lifecycle
  ) VALUES (
    v_tenant, p_attempt_id, v_work.work_item_id, v_dispatch.dispatch_id, v_worker,
    v_work.generation, v_token, core.now() + interval '15 minutes', 'active'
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
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'generation', v_work.generation,
    'token', encode(v_token, 'hex'), 'dispatchId', v_dispatch.dispatch_id,
    'runId', v_work.run_id, 'tenantDerived', true
  );
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.claims', p_idempotency_key, 201, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END;
$$;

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
  v_subject uuid;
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
  v_subject := COALESCE(v_work.run_id, v_work.case_id);
  IF v_subject IS NOT NULL THEN
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'execution.started',
      jsonb_build_object(
        'executionId', p_execution_id,
        'checkpointId', v_work.resume_checkpoint_id,
        'priorExecutionId', v_work.prior_execution_id
      ),
      v_subject, 'subject', v_subject, NULL, NULL, NULL
    );
  END IF;
  RETURN jsonb_build_object(
    'executionId', p_execution_id, 'attemptId', p_attempt_id, 'lifecycle', 'running',
    'checkpointId', v_work.resume_checkpoint_id, 'priorExecutionId', v_work.prior_execution_id
  );
END;
$$;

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
  v_art uuid := gen_random_uuid();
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
  INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
  VALUES (v_attempt.tenant_id, v_art, v_digest, 32, 'application/octet-stream', 'internal');
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art, v_subject, 'evidence');
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'execution.evidence',
      jsonb_build_object('artifactId', v_art),
      v_subject, 'subject', v_subject, NULL, NULL, NULL
    );
  END IF;
  RETURN jsonb_build_object('executionId', p_execution_id, 'artifactId', v_art, 'sha256', p_sha256);
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_complete_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_result_sha256 text,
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
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_art uuid := gen_random_uuid();
  v_digest bytea;
  v_result jsonb;
  v_subject uuid;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  v_digest := core.require_sha256(p_result_sha256);
  INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
  VALUES (v_attempt.tenant_id, v_art, v_digest, 32, 'application/json', 'internal');
  v_subject := COALESCE(v_work.run_id, v_work.case_id);
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art, v_subject, 'result');
  END IF;
  UPDATE core.work_attempts
     SET lifecycle = 'succeeded', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'settled', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches
     SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'succeeded', result_artifact_id = v_art, version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND run_id = v_work.run_id;
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'work.settled',
      jsonb_build_object('resultArtifactId', v_art),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key, NULL, NULL
    );
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'run.succeeded',
      jsonb_build_object('runId', v_work.run_id),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key || ':run', NULL, NULL
    );
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'runId', v_work.run_id, 'resultArtifactId', v_art,
    'lifecycle', 'succeeded', 'jobId', core.queue_job_id(v_attempt.dispatch_id)
  );
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END;
$$;
