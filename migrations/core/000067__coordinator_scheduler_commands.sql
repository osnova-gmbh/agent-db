-- Bounded coordinator scheduler: maintenance claims, due timers, and stale attempt expiry.

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('attempt.expired', 'Work attempt lease expired')
ON CONFLICT (type_key) DO NOTHING;

CREATE TABLE core.maintenance_claims (
  id uuid PRIMARY KEY,
  tenant_id uuid,
  job_kind text NOT NULL,
  resource_type text NOT NULL,
  resource_id uuid NOT NULL,
  claimed_by text NOT NULL,
  claim_token_hash bytea NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  claim_expires_at timestamptz NOT NULL,
  status text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 1,
  last_error jsonb,
  CONSTRAINT maintenance_claims_status_check
    CHECK (status IN ('claimed', 'succeeded', 'failed', 'superseded')),
  CONSTRAINT maintenance_claims_token_check CHECK (octet_length(claim_token_hash) = 32)
);
CREATE UNIQUE INDEX maintenance_claims_active_uidx
  ON core.maintenance_claims (job_kind, resource_type, resource_id)
  WHERE status = 'claimed';
CREATE INDEX maintenance_claims_tenant_id_idx ON core.maintenance_claims (tenant_id);
ALTER TABLE core.maintenance_claims OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.maintenance_claims FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.maintenance_claims
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_claim_maintenance(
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
  PERFORM core.adopt_system_context();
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
    p_token_hash, clock_timestamp() + make_interval(secs => GREATEST(p_lease_seconds, 5)),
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
REVOKE ALL ON FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_maintenance(text, text, uuid, text, bytea, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finish_maintenance(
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
  PERFORM core.adopt_system_context();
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
REVOKE ALL ON FUNCTION core.cmd_finish_maintenance(uuid, bytea, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_maintenance(uuid, bytea, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_fail_maintenance(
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
  PERFORM core.adopt_system_context();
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
REVOKE ALL ON FUNCTION core.cmd_fail_maintenance(uuid, bytea, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_maintenance(uuid, bytea, integer, jsonb)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_finish_queue_outbox(
  p_outbox_id uuid,
  p_generation integer DEFAULT NULL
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
  PERFORM core.adopt_system_context();
  SELECT * INTO v_row FROM core.outbox_messages WHERE outbox_id = p_outbox_id FOR UPDATE;
  IF v_row.outbox_id IS NULL OR v_row.destination <> 'queue.publication' THEN
    PERFORM core.fail_closed('not_found', 'outbox');
  END IF;
  IF p_generation IS NOT NULL
     AND (v_row.generation IS DISTINCT FROM p_generation OR v_row.lifecycle <> 'publishing') THEN
    PERFORM core.fail_closed('stale_attempt', 'outbox');
  END IF;
  IF v_row.lifecycle = 'published' THEN
    RETURN jsonb_build_object('outboxId', p_outbox_id, 'lifecycle', 'published', 'idempotent', true);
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

CREATE FUNCTION core.cmd_claim_due_timers(p_limit integer)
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
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_timer IN
    SELECT t.*
      FROM core.timers t
      JOIN core.waits w ON w.tenant_id = t.tenant_id AND w.wait_id = t.wait_id
     WHERE t.lifecycle = 'scheduled'
       AND w.lifecycle = 'pending'
       AND w.kind = 'time'
       AND t.due_at <= core.now()
     ORDER BY t.due_at
     LIMIT GREATEST(COALESCE(p_limit, 20), 1)
     FOR UPDATE OF t SKIP LOCKED
  LOOP
    SELECT * INTO v_wait
      FROM core.waits
     WHERE tenant_id = v_timer.tenant_id AND wait_id = v_timer.wait_id
     FOR UPDATE;
    UPDATE core.waits
       SET lifecycle = 'expired', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_wait.tenant_id AND wait_id = v_wait.wait_id;
    UPDATE core.timers
       SET lifecycle = 'fired', fired_at = core.now()
     WHERE tenant_id = v_timer.tenant_id AND timer_id = v_timer.timer_id;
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
REVOKE ALL ON FUNCTION core.cmd_claim_due_timers(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_due_timers(integer) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_expire_stale_work_attempts(p_limit integer)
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
     LIMIT GREATEST(COALESCE(p_limit, 20), 1)
     FOR UPDATE OF a SKIP LOCKED
  LOOP
    UPDATE core.work_attempts
       SET lifecycle = 'expired', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id AND attempt_id = v_attempt.attempt_id;
    UPDATE core.work_items
       SET lifecycle = 'queued',
           current_attempt_id = NULL,
           generation = generation + 1,
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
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
REVOKE ALL ON FUNCTION core.cmd_expire_stale_work_attempts(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_expire_stale_work_attempts(integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_read_recovery_mode()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT core.recovery_mode();
$$;
ALTER FUNCTION core.cmd_read_recovery_mode() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_read_recovery_mode() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_read_recovery_mode() TO agentdb_api, agentdb_coordinator;

DROP FUNCTION IF EXISTS core.cmd_get_run_events(uuid);
DROP FUNCTION IF EXISTS core.cmd_get_case_timeline(uuid);

CREATE OR REPLACE FUNCTION core.cmd_get_run_events(
  p_run_id uuid,
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 4096), 1), 4096);
  v_after_pos bigint;
  v_items jsonb;
  v_cursor bigint;
  v_fetched integer;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.events');
  IF p_after IS NOT NULL AND p_after <> '' THEN
    BEGIN
      v_after_pos := p_after::bigint;
    EXCEPTION
      WHEN others THEN
        PERFORM core.fail_closed('validation_failed', 'after');
    END;
    IF v_after_pos < 0 THEN
      PERFORM core.fail_closed('validation_failed', 'after');
    END IF;
  END IF;
  SELECT COALESCE(jsonb_agg(row_payload ORDER BY position), '[]'::jsonb),
         COUNT(*)
    INTO v_items, v_fetched
    FROM (
      SELECT jsonb_build_object(
               'eventId', e.event_id,
               'typeKey', e.type_key,
               'occurredAt', e.occurred_at,
               'payload', e.payload,
               'position', en.position
             ) AS row_payload,
             en.position
        FROM core.event_stream_entries en
        JOIN core.events e ON e.event_id = en.event_id
       WHERE en.stream_id = p_run_id
         AND en.tenant_id = v_tenant
         AND (v_after_pos IS NULL OR en.position > v_after_pos)
       ORDER BY en.position
       LIMIT v_limit + 1
    ) page;
  IF v_fetched > v_limit THEN
    SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb),
           MAX((elem->>'position')::bigint)
      INTO v_items, v_cursor
      FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(elem, ord)
     WHERE ord <= v_limit;
    RETURN jsonb_build_object('items', v_items, 'after', v_cursor::text);
  END IF;
  RETURN jsonb_build_object('items', COALESCE(v_items, '[]'::jsonb));
END;
$$;
ALTER FUNCTION core.cmd_get_run_events(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_run_events(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_run_events(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_get_case_timeline(
  p_case_id uuid,
  p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 4096), 1), 4096);
  v_after_pos bigint;
  v_items jsonb;
  v_cursor bigint;
  v_fetched integer;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_case_participant(p_case_id);
  IF p_after IS NOT NULL AND p_after <> '' THEN
    BEGIN
      v_after_pos := p_after::bigint;
    EXCEPTION
      WHEN others THEN
        PERFORM core.fail_closed('validation_failed', 'after');
    END;
    IF v_after_pos < 0 THEN
      PERFORM core.fail_closed('validation_failed', 'after');
    END IF;
  END IF;
  SELECT COALESCE(jsonb_agg(row_payload ORDER BY position), '[]'::jsonb),
         COUNT(*)
    INTO v_items, v_fetched
    FROM (
      SELECT jsonb_build_object(
               'eventId', e.event_id,
               'typeKey', e.type_key,
               'payload', e.payload,
               'position', se.position
             ) AS row_payload,
             se.position
        FROM core.event_stream_entries se
        JOIN core.events e ON e.tenant_id = se.tenant_id AND e.event_id = se.event_id
       WHERE se.tenant_id = core.current_tenant_id()
         AND se.stream_id = p_case_id
         AND (v_after_pos IS NULL OR se.position > v_after_pos)
       ORDER BY se.position
       LIMIT v_limit + 1
    ) page;
  IF v_fetched > v_limit THEN
    SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb),
           MAX((elem->>'position')::bigint)
      INTO v_items, v_cursor
      FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(elem, ord)
     WHERE ord <= v_limit;
    RETURN jsonb_build_object(
      'caseId', p_case_id,
      'items', v_items,
      'after', v_cursor::text
    );
  END IF;
  RETURN jsonb_build_object(
    'caseId', p_case_id,
    'items', COALESCE(v_items, '[]'::jsonb)
  );
END;
$$;
ALTER FUNCTION core.cmd_get_case_timeline(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_case_timeline(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_case_timeline(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000067__coordinator_scheduler_commands',
       recorded_at = now()
 WHERE component = 'schema';

UPDATE core.component_versions
   SET version = 'da95dfd17fd93e485e56e1fa0f223314307d9baf271fc8bb8fa259740f735217',
       recorded_at = now()
 WHERE component = 'openapi';
