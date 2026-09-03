-- Worker claim, heartbeat, park, and stale-attempt fencing.

CREATE FUNCTION core.require_current_attempt(p_attempt_id uuid, p_generation integer)
RETURNS core.work_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_worker uuid := core.current_principal_id();
  v_expected bytea;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO v_attempt
    FROM core.work_attempts
   WHERE attempt_id = p_attempt_id
   FOR UPDATE;
  IF v_attempt.attempt_id IS NULL THEN
    PERFORM core.fail_closed('stale_attempt', 'attempt');
  END IF;
  IF v_attempt.worker_principal_id IS DISTINCT FROM v_worker
     OR v_attempt.lifecycle <> 'active'
     OR v_attempt.generation IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt', 'attempt');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.work_items w
     WHERE w.tenant_id = v_attempt.tenant_id
       AND w.work_item_id = v_attempt.work_item_id
       AND w.current_attempt_id = p_attempt_id
  ) THEN
    PERFORM core.fail_closed('stale_attempt', 'replaced');
  END IF;
  v_expected := core.attempt_token_hash(p_attempt_id, p_generation, v_worker);
  IF v_attempt.token_hash IS DISTINCT FROM v_expected THEN
    PERFORM core.fail_closed('stale_attempt', 'token');
  END IF;
  RETURN v_attempt;
END;
$$;
ALTER FUNCTION core.require_current_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_current_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_current_attempt(uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_claim_work(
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
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.claims', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF p_dispatch_id IS NULL THEN
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      JOIN core.runs r ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw ON pw.pool_id = r.pool_id AND pw.principal_id = v_worker AND pw.status = 'active'
     WHERE d.lifecycle IN ('pending', 'published')
       AND w.lifecycle = 'queued'
     ORDER BY d.created_at
     LIMIT 1
     FOR UPDATE OF d;
  ELSE
    SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE dispatch_id = p_dispatch_id FOR UPDATE;
  END IF;
  IF v_dispatch.dispatch_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  v_tenant := v_dispatch.tenant_id;
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = v_tenant;
  IF v_lifecycle IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_tenant AND work_item_id = v_dispatch.work_item_id
   FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1
      FROM core.runs r
      JOIN core.pool_workers pw ON pw.pool_id = r.pool_id
     WHERE r.tenant_id = v_tenant AND r.run_id = v_work.run_id
       AND pw.principal_id = v_worker AND pw.status = 'active'
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'pool worker');
  END IF;
  IF v_work.current_attempt_id IS NOT NULL THEN
    SELECT * INTO v_current
      FROM core.work_attempts
     WHERE tenant_id = v_tenant AND attempt_id = v_work.current_attempt_id;
    IF v_current.lifecycle = 'active' AND v_current.worker_principal_id = v_worker THEN
      v_result := jsonb_build_object(
        'attemptId', v_current.attempt_id,
        'generation', v_current.generation,
        'token', encode(v_current.token_hash, 'hex'),
        'dispatchId', v_current.dispatch_id,
        'runId', v_work.run_id,
        'tenantDerived', true
      );
      PERFORM core.finish_idempotency(
        NULL, v_worker, 'worker.claims', p_idempotency_key, 200, v_result, 'attempt', v_current.attempt_id
      );
      RETURN v_result;
    END IF;
    IF v_current.lifecycle = 'active' THEN
      PERFORM core.fail_closed('invalid_transition', 'already claimed');
    END IF;
  END IF;
  IF v_work.lifecycle NOT IN ('queued', 'parked') THEN
    PERFORM core.fail_closed('invalid_transition', v_work.lifecycle);
  END IF;
  v_token := core.attempt_token_hash(p_attempt_id, v_work.generation, v_worker);
  INSERT INTO core.work_attempts (
    tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
    generation, token_hash, lease_expires_at, lifecycle
  ) VALUES (
    v_tenant, p_attempt_id, v_work.work_item_id, v_dispatch.dispatch_id, v_worker,
    v_work.generation, v_token, clock_timestamp() + interval '15 minutes', 'active'
  );
  UPDATE core.work_items
     SET lifecycle = 'claimed',
         current_attempt_id = p_attempt_id,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND work_item_id = v_work.work_item_id;
  UPDATE core.runs
     SET lifecycle = 'running', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND run_id = v_work.run_id AND lifecycle IN ('accepted', 'queued');
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'work.claimed',
    jsonb_build_object('attemptId', p_attempt_id),
    v_work.run_id, 'subject', v_work.run_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id,
    'generation', v_work.generation,
    'token', encode(v_token, 'hex'),
    'dispatchId', v_dispatch.dispatch_id,
    'runId', v_work.run_id,
    'tenantDerived', true
  );
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.claims', p_idempotency_key, 201, v_result, 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_heartbeat_attempt(p_attempt_id uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  UPDATE core.work_attempts
     SET lease_expires_at = clock_timestamp() + interval '15 minutes',
         updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  RETURN jsonb_build_object('attemptId', p_attempt_id, 'generation', p_generation, 'alive', true);
END;
$$;
ALTER FUNCTION core.cmd_heartbeat_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_heartbeat_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_heartbeat_attempt(uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_park_attempt(p_attempt_id uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_checkpoint uuid := gen_random_uuid();
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  INSERT INTO core.checkpoints (tenant_id, checkpoint_id, attempt_id, payload)
  VALUES (v_attempt.tenant_id, v_checkpoint, p_attempt_id, jsonb_build_object('parked', true));
  UPDATE core.work_attempts
     SET lifecycle = 'parked', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'queued',
         current_attempt_id = NULL,
         generation = generation + 1,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'work.parked',
    jsonb_build_object('attemptId', p_attempt_id),
    NULL, NULL, NULL, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('attemptId', p_attempt_id, 'lifecycle', 'parked', 'checkpointId', v_checkpoint);
END;
$$;
ALTER FUNCTION core.cmd_park_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid, integer)
  TO agentdb_api, agentdb_coordinator;
