-- WS3-T03: rotate active attempt credentials for same-worker claim replay.

CREATE FUNCTION core.claim_rotate_active_attempt(
  p_tenant uuid,
  p_work core.work_items,
  p_dispatch core.queue_dispatches,
  p_attempt core.work_attempts,
  p_worker uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_token_secret bytea;
  v_lease timestamptz;
BEGIN
  IF p_attempt.attempt_id IS NULL
     OR p_attempt.tenant_id IS DISTINCT FROM p_tenant
     OR p_attempt.work_item_id IS DISTINCT FROM p_work.work_item_id
     OR p_attempt.dispatch_id IS DISTINCT FROM p_dispatch.dispatch_id
     OR p_attempt.worker_principal_id IS DISTINCT FROM p_worker
     OR p_attempt.generation IS DISTINCT FROM p_work.generation
     OR p_work.current_attempt_id IS DISTINCT FROM p_attempt.attempt_id
     OR p_work.lifecycle IS DISTINCT FROM 'claimed'
     OR p_attempt.lifecycle IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('stale_attempt', 'claim replay fence');
  END IF;
  IF p_dispatch.lifecycle NOT IN ('pending', 'published') THEN
    PERFORM core.fail_closed('invalid_transition', 'dispatch');
  END IF;
  IF p_attempt.lease_expires_at <= core.now() THEN
    PERFORM core.fail_closed('stale_attempt', 'attempt lease');
  END IF;

  v_token_secret := core.gen_bearer_secret_32();
  v_lease := p_attempt.lease_expires_at;
  UPDATE core.work_attempts
     SET token_hash = core.hash_attempt_token(v_token_secret),
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = p_tenant
     AND attempt_id = p_attempt.attempt_id
     AND lifecycle = 'active'
     AND worker_principal_id = p_worker
     AND generation = p_attempt.generation;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('stale_attempt', 'claim replay update');
  END IF;

  RETURN core.claim_assemble_resource(
    p_tenant,
    p_work,
    p_dispatch,
    p_attempt.attempt_id,
    p_attempt.generation,
    encode(v_token_secret, 'hex'),
    v_lease
  );
END;
$$;
ALTER FUNCTION core.claim_rotate_active_attempt(
  uuid, core.work_items, core.queue_dispatches, core.work_attempts, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_rotate_active_attempt(
  uuid, core.work_items, core.queue_dispatches, core.work_attempts, uuid
) FROM PUBLIC, agentdb_api, agentdb_coordinator;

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
  v_tenant uuid;
  v_lifecycle text;
  v_pool uuid;
  v_result jsonb;
  v_lease timestamptz;
  v_target_dispatch uuid;
  v_replay_attempt uuid;
BEGIN
  PERFORM core.require_scope('worker');
  v_replay := core.claim_idempotency(
    NULL, v_worker, 'worker.claims', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    BEGIN
      v_target_dispatch := (v_replay ->> 'dispatchId')::uuid;
      v_replay_attempt := (v_replay ->> 'attemptId')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      PERFORM core.fail_closed('validation_failed', 'claim replay metadata');
    END;
    IF v_target_dispatch IS NULL OR v_replay_attempt IS NULL THEN
      PERFORM core.fail_closed('validation_failed', 'claim replay metadata');
    END IF;
    IF p_dispatch_id IS NOT NULL AND p_dispatch_id IS DISTINCT FROM v_target_dispatch THEN
      PERFORM core.fail_closed('idempotency_conflict', 'claim dispatch changed');
    END IF;
  ELSE
    v_target_dispatch := p_dispatch_id;
  END IF;

  IF v_target_dispatch IS NULL THEN
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w
        ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r
        ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker
       AND pw.status = 'active'
     WHERE d.lifecycle IN ('pending', 'published')
       AND w.lifecycle = 'queued'
     ORDER BY d.created_at, d.dispatch_id
     LIMIT 1
     FOR UPDATE OF d;
  ELSE
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w
        ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r
        ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker
       AND pw.status = 'active'
     WHERE d.dispatch_id = v_target_dispatch
       AND d.lifecycle IN ('pending', 'published')
       AND w.lifecycle IN ('queued', 'claimed')
     FOR UPDATE OF d;
  END IF;
  IF v_dispatch.dispatch_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;

  v_tenant := v_dispatch.tenant_id;
  SELECT lifecycle INTO v_lifecycle
    FROM core.tenants
   WHERE tenant_id = v_tenant;
  IF v_lifecycle IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_tenant
     AND work_item_id = v_dispatch.work_item_id
   FOR UPDATE;
  IF v_work.work_item_id IS NULL
     OR v_work.work_item_id IS DISTINCT FROM v_dispatch.work_item_id THEN
    PERFORM core.fail_closed('validation_failed', 'dispatch work mismatch');
  END IF;

  SELECT COALESCE(r.pool_id, v_work.pool_id) INTO v_pool
    FROM core.work_items w
    LEFT JOIN core.runs r
      ON r.tenant_id = w.tenant_id AND r.run_id = w.run_id
   WHERE w.tenant_id = v_tenant
     AND w.work_item_id = v_work.work_item_id;
  IF v_pool IS NULL THEN
    PERFORM core.fail_closed('route_not_found', 'pool');
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM core.pool_workers pw
     WHERE pw.pool_id = v_pool
       AND pw.principal_id = v_worker
       AND pw.status = 'active'
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'pool worker');
  END IF;

  IF v_work.current_attempt_id IS NOT NULL THEN
    SELECT * INTO v_current
      FROM core.work_attempts
     WHERE tenant_id = v_tenant
       AND attempt_id = v_work.current_attempt_id
     FOR UPDATE;
    IF v_current.lifecycle = 'active'
       AND v_current.worker_principal_id IS DISTINCT FROM v_worker THEN
      PERFORM core.fail_closed('invalid_transition', 'already claimed');
    END IF;
    IF v_current.lifecycle = 'active' THEN
      IF v_replay_attempt IS NOT NULL
         AND v_replay_attempt IS DISTINCT FROM v_current.attempt_id THEN
        PERFORM core.fail_closed('stale_attempt', 'claim replay attempt');
      END IF;
      v_result := core.claim_rotate_active_attempt(
        v_tenant, v_work, v_dispatch, v_current, v_worker
      );
      PERFORM core.finish_idempotency(
        NULL, v_worker, 'worker.claims', p_idempotency_key, 200,
        core.claim_redact_for_idempotency(v_result), 'attempt', v_current.attempt_id
      );
      RETURN v_result;
    END IF;
  END IF;
  IF v_replay IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'claim attempt is no longer active');
  END IF;
  IF v_work.lifecycle IS DISTINCT FROM 'queued' THEN
    PERFORM core.fail_closed('invalid_transition', v_work.lifecycle);
  END IF;

  v_lease := core.now() + interval '15 minutes';
  v_token_secret := core.gen_bearer_secret_32();
  v_result := core.claim_assemble_resource(
    v_tenant,
    v_work,
    v_dispatch,
    p_attempt_id,
    v_work.generation,
    encode(v_token_secret, 'hex'),
    v_lease
  );
  INSERT INTO core.work_attempts (
    tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
    generation, token_hash, lease_expires_at, lifecycle
  ) VALUES (
    v_tenant, p_attempt_id, v_work.work_item_id, v_dispatch.dispatch_id, v_worker,
    v_work.generation, core.hash_attempt_token(v_token_secret), v_lease, 'active'
  );
  UPDATE core.work_items
     SET lifecycle = 'claimed',
         current_attempt_id = p_attempt_id,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND work_item_id = v_work.work_item_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'running',
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_tenant
       AND run_id = v_work.run_id
       AND lifecycle IN ('accepted', 'queued');
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_tenant,
    gen_random_uuid(),
    'work.claimed',
    jsonb_build_object(
      'workItemId', v_work.work_item_id,
      'dispatchId', v_dispatch.dispatch_id,
      'attemptId', p_attempt_id,
      'generation', v_work.generation
    ),
    v_work.parent_shape,
    v_work.run_id,
    v_work.case_id,
    v_work.task_id,
    NULL,
    p_idempotency_key,
    NULL,
    NULL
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

UPDATE core.component_versions
   SET version = '000101__claim_replay',
       recorded_at = now()
 WHERE component = 'schema';
