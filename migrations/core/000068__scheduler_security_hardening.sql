-- Harden attempt credentials, coordinator scheduler ACLs, outbox claiming, and maintenance fencing.

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key = 'attempt.expired'
   AND type_key NOT IN (SELECT type_key FROM core.event_type_versions);

CREATE FUNCTION core.require_coordinator_role()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF current_user NOT IN ('agentdb_coordinator', 'agentdb_owner', 'agentdb_migrator') THEN
    PERFORM core.fail_closed('permission_denied', 'coordinator role required');
  END IF;
END;
$$;
ALTER FUNCTION core.require_coordinator_role() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_coordinator_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_coordinator_role() TO agentdb_coordinator;

CREATE FUNCTION core.hash_attempt_token(p_token bytea)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT sha256(p_token);
$$;
ALTER FUNCTION core.hash_attempt_token(bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.hash_attempt_token(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.hash_attempt_token(bytea) TO agentdb_api, agentdb_coordinator;

REVOKE ALL ON TABLE core.maintenance_claims FROM agentdb_api, agentdb_coordinator;

ALTER TABLE core.outbox_messages
  ADD COLUMN IF NOT EXISTS claimed_by text,
  ADD COLUMN IF NOT EXISTS claim_token_hash bytea,
  ADD CONSTRAINT outbox_messages_claim_token_check
    CHECK (claim_token_hash IS NULL OR octet_length(claim_token_hash) = 32);

CREATE OR REPLACE FUNCTION core.verify_attempt_credential(
  p_worker_principal_id uuid,
  p_token_hex text,
  p_attempt_id uuid,
  p_execution_id uuid
)
RETURNS TABLE (attempt_id uuid, generation integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt_id uuid := p_attempt_id;
  v_token bytea;
  v_digest bytea;
  v_attempt core.work_attempts%ROWTYPE;
BEGIN
  IF p_token_hex IS NULL OR length(trim(p_token_hex)) <> 64 THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  BEGIN
    v_token := decode(trim(p_token_hex), 'hex');
  EXCEPTION WHEN OTHERS THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END;
  IF octet_length(v_token) <> 32 THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  v_digest := core.hash_attempt_token(v_token);
  IF v_attempt_id IS NULL AND p_execution_id IS NOT NULL THEN
    SELECT e.attempt_id INTO v_attempt_id
      FROM core.executions e
     WHERE e.execution_id = p_execution_id;
  END IF;
  IF v_attempt_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  SELECT * INTO v_attempt
    FROM core.work_attempts
   WHERE work_attempts.attempt_id = v_attempt_id;
  IF v_attempt.attempt_id IS NULL
     OR v_attempt.worker_principal_id IS DISTINCT FROM p_worker_principal_id
     OR v_attempt.token_hash IS DISTINCT FROM v_digest THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  attempt_id := v_attempt_id;
  generation := v_attempt.generation;
  RETURN NEXT;
END;
$$;
ALTER FUNCTION core.verify_attempt_credential(uuid, text, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.verify_attempt_credential(uuid, text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.verify_attempt_credential(uuid, text, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.require_current_attempt(p_attempt_id uuid, p_generation integer)
RETURNS core.work_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_worker uuid := core.current_principal_id();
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
  IF v_attempt.lease_expires_at <= clock_timestamp() THEN
    PERFORM core.fail_closed('stale_attempt', 'lease expired');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.work_items w
     WHERE w.tenant_id = v_attempt.tenant_id
       AND w.work_item_id = v_attempt.work_item_id
       AND w.current_attempt_id = p_attempt_id
  ) THEN
    PERFORM core.fail_closed('stale_attempt', 'replaced');
  END IF;
  RETURN v_attempt;
END;
$$;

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
      PERFORM core.fail_closed('invalid_transition', 'active attempt requires idempotency replay');
    END IF;
    IF v_current.lifecycle = 'active' THEN
      PERFORM core.fail_closed('invalid_transition', 'already claimed');
    END IF;
  END IF;
  IF v_work.lifecycle <> 'queued' THEN
    PERFORM core.fail_closed('invalid_transition', v_work.lifecycle);
  END IF;
  v_token_secret := sha256(convert_to(
    gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text
      || pg_backend_pid()::text || clock_timestamp()::text,
    'UTF8'
  ));
  v_token_hash := core.hash_attempt_token(v_token_secret);
  INSERT INTO core.work_attempts (
    tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
    generation, token_hash, lease_expires_at, lifecycle
  ) VALUES (
    v_tenant, p_attempt_id, v_work.work_item_id, v_dispatch.dispatch_id, v_worker,
    v_work.generation, v_token_hash, core.now() + interval '15 minutes', 'active'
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
    'token', encode(v_token_secret, 'hex'), 'dispatchId', v_dispatch.dispatch_id,
    'runId', v_work.run_id, 'tenantDerived', true
  );
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.claims', p_idempotency_key, 201, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_heartbeat_attempt(p_attempt_id uuid, p_generation integer)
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
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id
     AND lifecycle = 'active'
     AND lease_expires_at > clock_timestamp();
  IF NOT FOUND THEN
    PERFORM core.fail_closed('stale_attempt', 'lease expired');
  END IF;
  RETURN jsonb_build_object('attemptId', p_attempt_id, 'generation', p_generation, 'alive', true);
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_claim_maintenance(
  p_job_kind text,
  p_resource_type text,
  p_resource_id uuid,
  p_claimed_by text,
  p_token_hash bytea,
  p_lease_seconds integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_existing core.maintenance_claims%ROWTYPE;
  v_id uuid := gen_random_uuid();
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_job_kind IS NULL OR length(btrim(p_job_kind)) = 0 OR length(p_job_kind) > 64
     OR p_resource_type IS NULL OR length(btrim(p_resource_type)) = 0 OR length(p_resource_type) > 64
     OR p_claimed_by IS NULL OR length(btrim(p_claimed_by)) = 0 OR length(p_claimed_by) > 128
     OR p_resource_id IS NULL
     OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
    PERFORM core.fail_closed('validation_failed', 'maintenance claim');
  END IF;
  SELECT * INTO v_existing
    FROM core.maintenance_claims
   WHERE job_kind = p_job_kind
     AND resource_type = p_resource_type
     AND resource_id = p_resource_id
     AND status = 'claimed'
   FOR UPDATE;
  IF v_existing.id IS NOT NULL THEN
    IF v_existing.claim_expires_at > clock_timestamp()
       AND v_existing.claimed_by = p_claimed_by
       AND v_existing.claim_token_hash = p_token_hash THEN
      RETURN jsonb_build_object(
        'claimId', v_existing.id, 'generation', v_existing.attempt_count, 'renewed', true
      );
    END IF;
    IF v_existing.claim_expires_at > clock_timestamp() THEN
      PERFORM core.fail_closed('conflict', 'maintenance claim');
    END IF;
    UPDATE core.maintenance_claims
       SET status = 'superseded'
     WHERE id = v_existing.id;
  END IF;
  INSERT INTO core.maintenance_claims (
    id, tenant_id, job_kind, resource_type, resource_id, claimed_by,
    claim_token_hash, claim_expires_at, status, attempt_count
  ) VALUES (
    v_id, NULL, p_job_kind, p_resource_type, p_resource_id, p_claimed_by,
    p_token_hash, clock_timestamp() + make_interval(secs => LEAST(GREATEST(p_lease_seconds, 5), 3600)),
    'claimed', COALESCE(v_existing.attempt_count, 0) + 1
  );
  RETURN jsonb_build_object(
    'claimId', v_id,
    'generation', COALESCE(v_existing.attempt_count, 0) + 1,
    'renewed', false
  );
END;
$$;
ALTER FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer)
  TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_finish_maintenance(
  p_claim_id uuid,
  p_token_hash bytea,
  p_generation integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claim core.maintenance_claims%ROWTYPE;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_claim_id IS NULL OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32
     OR p_generation IS NULL OR p_generation < 1 THEN
    PERFORM core.fail_closed('validation_failed', 'maintenance claim');
  END IF;
  SELECT * INTO v_claim FROM core.maintenance_claims WHERE id = p_claim_id FOR UPDATE;
  IF v_claim.id IS NULL OR v_claim.status <> 'claimed' THEN
    PERFORM core.fail_closed('stale_attempt', 'maintenance claim');
  END IF;
  IF v_claim.claim_token_hash IS DISTINCT FROM p_token_hash
     OR v_claim.attempt_count IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt', 'maintenance claim');
  END IF;
  UPDATE core.maintenance_claims
     SET status = 'succeeded', claim_expires_at = clock_timestamp()
   WHERE id = p_claim_id;
  RETURN jsonb_build_object('claimId', p_claim_id, 'status', 'succeeded');
END;
$$;
ALTER FUNCTION core.cmd_finish_maintenance(uuid, bytea, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_maintenance(uuid, bytea, integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_finish_maintenance(uuid, bytea, integer)
  TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_fail_maintenance(
  p_claim_id uuid,
  p_token_hash bytea,
  p_generation integer,
  p_error jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claim core.maintenance_claims%ROWTYPE;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_claim_id IS NULL OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32
     OR p_generation IS NULL OR p_generation < 1 THEN
    PERFORM core.fail_closed('validation_failed', 'maintenance claim');
  END IF;
  SELECT * INTO v_claim FROM core.maintenance_claims WHERE id = p_claim_id FOR UPDATE;
  IF v_claim.id IS NULL OR v_claim.status <> 'claimed' THEN
    PERFORM core.fail_closed('stale_attempt', 'maintenance claim');
  END IF;
  IF v_claim.claim_token_hash IS DISTINCT FROM p_token_hash
     OR v_claim.attempt_count IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt', 'maintenance claim');
  END IF;
  UPDATE core.maintenance_claims
     SET status = 'failed', last_error = p_error, claim_expires_at = clock_timestamp()
   WHERE id = p_claim_id;
  RETURN jsonb_build_object('claimId', p_claim_id, 'status', 'failed');
END;
$$;
ALTER FUNCTION core.cmd_fail_maintenance(uuid, bytea, integer, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_maintenance(uuid, bytea, integer, jsonb) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_fail_maintenance(uuid, bytea, integer, jsonb)
  TO agentdb_coordinator;

DROP FUNCTION IF EXISTS core.cmd_finish_queue_outbox(uuid);
DROP FUNCTION IF EXISTS core.cmd_finish_queue_outbox(uuid, integer);

DROP FUNCTION IF EXISTS core.cmd_claim_queue_outbox(integer);

CREATE OR REPLACE FUNCTION core.cmd_claim_queue_outbox(
  p_limit integer,
  p_claimed_by text,
  p_token_hash bytea,
  p_lease_seconds integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_claimed_by IS NULL OR length(btrim(p_claimed_by)) = 0 OR length(p_claimed_by) > 128
     OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
    PERFORM core.fail_closed('validation_failed', 'outbox claim');
  END IF;
  WITH candidates AS (
    SELECT o.outbox_id
      FROM core.outbox_messages o
     WHERE o.destination = 'queue.publication'
       AND (
         o.lifecycle = 'pending'
         OR (o.lifecycle = 'publishing' AND o.lease_expires_at <= clock_timestamp())
       )
     ORDER BY o.created_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 100)
     FOR UPDATE SKIP LOCKED
  ),
  updated AS (
    UPDATE core.outbox_messages o
       SET lifecycle = 'publishing',
           generation = o.generation + 1,
           claimed_by = p_claimed_by,
           claim_token_hash = p_token_hash,
           lease_expires_at = clock_timestamp()
             + make_interval(secs => LEAST(GREATEST(p_lease_seconds, 5), 3600)),
           updated_at = clock_timestamp()
      FROM candidates c
     WHERE o.outbox_id = c.outbox_id
       AND (
         o.lifecycle = 'pending'
         OR (o.lifecycle = 'publishing' AND o.lease_expires_at <= clock_timestamp())
       )
    RETURNING o.outbox_id, o.tenant_id, o.payload, o.generation
  )
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object(
      'outboxId', u.outbox_id,
      'tenantId', u.tenant_id,
      'payload', u.payload,
      'generation', u.generation
    )),
    '[]'::jsonb
  )
    INTO v_claimed
    FROM updated u;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_queue_outbox(integer, text, bytea, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_queue_outbox(integer, text, bytea, integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_claim_queue_outbox(integer, text, bytea, integer)
  TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_finish_queue_outbox(
  p_outbox_id uuid,
  p_generation integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_job text;
  v_row core.outbox_messages%ROWTYPE;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_generation IS NULL OR p_generation < 1 THEN
    PERFORM core.fail_closed('validation_failed', 'outbox generation');
  END IF;
  SELECT * INTO v_row FROM core.outbox_messages WHERE outbox_id = p_outbox_id FOR UPDATE;
  IF v_row.outbox_id IS NULL OR v_row.destination <> 'queue.publication' THEN
    PERFORM core.fail_closed('not_found', 'outbox');
  END IF;
  IF v_row.lifecycle = 'published' THEN
    RETURN jsonb_build_object('outboxId', p_outbox_id, 'lifecycle', 'published', 'idempotent', true);
  END IF;
  IF v_row.generation IS DISTINCT FROM p_generation OR v_row.lifecycle <> 'publishing' THEN
    PERFORM core.fail_closed('stale_attempt', 'outbox');
  END IF;
  UPDATE core.outbox_messages
     SET lifecycle = 'published', updated_at = clock_timestamp()
   WHERE outbox_id = p_outbox_id;
  SELECT payload ->> 'jobId' INTO v_job FROM core.outbox_messages WHERE outbox_id = p_outbox_id;
  INSERT INTO core.outbox_delivery_evidence (outbox_id, job_id)
  VALUES (p_outbox_id, COALESCE(v_job, p_outbox_id::text))
  ON CONFLICT (outbox_id) DO NOTHING;
  UPDATE core.queue_dispatches d
     SET lifecycle = 'published'
    FROM core.outbox_messages o
   WHERE o.outbox_id = p_outbox_id
     AND d.dispatch_id = (o.payload ->> 'dispatchId')::uuid
     AND d.lifecycle = 'pending';
  RETURN jsonb_build_object('outboxId', p_outbox_id, 'lifecycle', 'published');
END;
$$;
ALTER FUNCTION core.cmd_finish_queue_outbox(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_queue_outbox(uuid, integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_finish_queue_outbox(uuid, integer)
  TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_claim_due_timers(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_timer core.timers%ROWTYPE;
  v_wait core.waits%ROWTYPE;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_wait IN
    SELECT w.*
      FROM core.waits w
      JOIN core.timers t ON t.tenant_id = w.tenant_id AND t.wait_id = w.wait_id
     WHERE w.lifecycle = 'pending'
       AND w.kind = 'time'
       AND t.lifecycle = 'scheduled'
       AND t.due_at <= core.now()
     ORDER BY t.due_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
     FOR UPDATE OF w SKIP LOCKED
  LOOP
    SELECT * INTO v_timer
      FROM core.timers
     WHERE tenant_id = v_wait.tenant_id AND timer_id = (
       SELECT timer_id FROM core.timers
        WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id AND lifecycle = 'scheduled'
        ORDER BY due_at LIMIT 1
     )
     FOR UPDATE;
    IF v_timer.timer_id IS NULL OR v_timer.lifecycle <> 'scheduled' THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_wait
      FROM core.waits
     WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id
     FOR UPDATE;
    IF v_wait.lifecycle <> 'pending' THEN
      CONTINUE;
    END IF;
    UPDATE core.waits
       SET lifecycle = 'expired', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id
       AND lifecycle = 'pending';
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    UPDATE core.timers
       SET lifecycle = 'fired', fired_at = core.now()
     WHERE tenant_id = v_timer.tenant_id AND timer_id = v_timer.timer_id
       AND lifecycle = 'scheduled';
    PERFORM core.append_event(
      v_wait.tenant_id, gen_random_uuid(), 'timer.fired',
      jsonb_build_object('waitId', v_wait.wait_id, 'timerId', v_timer.timer_id),
      v_wait.case_id, 'subject', v_wait.case_id, NULL, NULL, NULL
    );
    PERFORM core.append_event(
      v_wait.tenant_id, gen_random_uuid(), 'wait.expired',
      jsonb_build_object('waitId', v_wait.wait_id),
      v_wait.case_id, 'subject', v_wait.case_id, NULL, NULL, NULL
    );
    IF NOT EXISTS (
      SELECT 1 FROM core.waits
       WHERE tenant_id = v_wait.tenant_id AND case_id = v_wait.case_id AND lifecycle = 'pending'
    ) THEN
      UPDATE core.cases
         SET lifecycle = 'open', version = version + 1, updated_at = core.now()
       WHERE tenant_id = v_wait.tenant_id AND case_id = v_wait.case_id AND lifecycle = 'waiting';
    END IF;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'timerId', v_timer.timer_id, 'waitId', v_wait.wait_id, 'caseId', v_wait.case_id
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_due_timers(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_due_timers(integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_claim_due_timers(integer) TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_expire_stale_work_attempts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_attempt core.work_attempts%ROWTYPE;
  v_new_dispatch uuid;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_attempt IN
    SELECT a.*
      FROM core.work_attempts a
      JOIN core.work_items w
        ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
     WHERE a.lifecycle = 'active'
       AND a.lease_expires_at <= clock_timestamp()
       AND w.current_attempt_id = a.attempt_id
     ORDER BY a.lease_expires_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
     FOR UPDATE OF a SKIP LOCKED
  LOOP
    UPDATE core.executions
       SET lifecycle = 'interrupted', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'running';
    UPDATE core.work_attempts
       SET lifecycle = 'expired', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'active';
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    UPDATE core.work_items
       SET lifecycle = 'queued',
           current_attempt_id = NULL,
           generation = generation + 1,
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id
       AND current_attempt_id = v_attempt.attempt_id;
    v_new_dispatch := gen_random_uuid();
    PERFORM core.cmd_replace_dispatch(v_attempt.dispatch_id, v_new_dispatch);
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'attempt.expired',
      jsonb_build_object(
        'attemptId', v_attempt.attempt_id,
        'dispatchId', v_attempt.dispatch_id,
        'replacementDispatchId', v_new_dispatch
      ),
      NULL, NULL, NULL, NULL, NULL, NULL
    );
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'attemptId', v_attempt.attempt_id,
      'replacementDispatchId', v_new_dispatch
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_expire_stale_work_attempts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_expire_stale_work_attempts(integer) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_expire_stale_work_attempts(integer)
  TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_read_recovery_mode()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_mode text;
BEGIN
  PERFORM core.require_coordinator_role();
  SELECT mode INTO v_mode FROM core.recovery_state WHERE state_key = 'singleton';
  IF v_mode IS NULL THEN
    PERFORM core.fail_closed('not_found', 'recovery state');
  END IF;
  RETURN v_mode;
END;
$$;
ALTER FUNCTION core.cmd_read_recovery_mode() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_read_recovery_mode() FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_read_recovery_mode() TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_replace_dispatch(p_old uuid, p_new uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_old core.queue_dispatches%ROWTYPE;
  v_existing core.queue_dispatches%ROWTYPE;
  v_job text;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  SELECT * INTO v_old FROM core.queue_dispatches WHERE dispatch_id = p_old FOR UPDATE;
  IF v_old.dispatch_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  IF v_old.lifecycle = 'obsolete' THEN
    SELECT * INTO v_existing
      FROM core.queue_dispatches
     WHERE supersedes_dispatch_id = p_old
       AND lifecycle IN ('pending', 'published')
     ORDER BY created_at DESC
     LIMIT 1;
    IF v_existing.dispatch_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'dispatchId', v_existing.dispatch_id,
        'supersedesDispatchId', p_old,
        'jobId', v_existing.job_id,
        'idempotent', true
      );
    END IF;
    PERFORM core.fail_closed('invalid_transition', 'dispatch already replaced');
  END IF;
  IF v_old.lifecycle NOT IN ('pending', 'published') THEN
    PERFORM core.fail_closed('invalid_transition', v_old.lifecycle);
  END IF;
  UPDATE core.queue_dispatches
     SET lifecycle = 'obsolete'
   WHERE tenant_id = v_old.tenant_id AND dispatch_id = p_old
     AND lifecycle IN ('pending', 'published');
  IF NOT FOUND THEN
    PERFORM core.fail_closed('conflict', 'dispatch replace race');
  END IF;
  v_job := core.queue_job_id(p_new);
  INSERT INTO core.queue_dispatches (
    tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle,
    supersedes_dispatch_id
  ) VALUES (
    v_old.tenant_id, p_new, v_old.work_item_id, v_old.queue_name, v_job, v_old.generation + 1,
    'pending', p_old
  );
  PERFORM core.write_outbox_dest(
    v_old.tenant_id, 'queue.publication',
    jsonb_build_object(
      'kind', 'queue.publication', 'dispatchId', p_new, 'jobId', v_job,
      'queueName', v_old.queue_name, 'workItemId', v_old.work_item_id
    )
  );
  RETURN jsonb_build_object(
    'dispatchId', p_new, 'supersedesDispatchId', p_old, 'jobId', v_job
  );
END;
$$;
ALTER FUNCTION core.cmd_replace_dispatch(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_replace_dispatch(uuid, uuid) FROM PUBLIC, agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_replace_dispatch(uuid, uuid)
  TO agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000068__scheduler_security_hardening',
       recorded_at = now()
 WHERE component = 'schema';

UPDATE core.component_versions
   SET version = '55a810cffaab680e32b439d125a48e4dd22ba78e52681e1b29faf5a15f7d4fbd',
       recorded_at = now()
 WHERE component = 'openapi';
