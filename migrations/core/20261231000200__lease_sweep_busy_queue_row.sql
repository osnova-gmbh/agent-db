-- Lease recovery must not orphan a claimed queue row that is briefly locked.
-- core.sweep_expired_leases locked the queue row with SKIP LOCKED and treated a busy row
-- like a missing one: it expired the attempt and continued, leaving the row 'claimed' with
-- no active attempt. No sweep revisits such a row (the sweep starts from active attempts),
-- so the run stayed 'running' forever and its work was never redelivered. Any transaction
-- holding a row lock on the queue row (for example the FOR KEY SHARE lock a foreign-key
-- insert takes) triggered it. A busy row now leaves the attempt active and unswept; its
-- lease has expired, so the worker stays fenced, and the next sweep recovers it.
CREATE OR REPLACE FUNCTION core.sweep_expired_leases(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('agentdb.scope', true); a core.work_attempts; q core.queue;
  resume jsonb; poison text; swept integer := 0;
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR a IN SELECT * FROM core.work_attempts
      WHERE lifecycle = 'active' AND lease_expires_at <= clock_timestamp()
      ORDER BY lease_expires_at, attempt_id
      LIMIT LEAST(GREATEST(coalesce(p_limit, 100), 1), 1000)
      FOR UPDATE SKIP LOCKED
  LOOP
    q := NULL;
    SELECT * INTO q FROM core.queue WHERE tenant_id = a.tenant_id AND item_id = a.work_item_id
      AND state = 'claimed' AND generation = a.generation FOR UPDATE SKIP LOCKED;
    IF NOT FOUND AND EXISTS (SELECT FROM core.queue WHERE tenant_id = a.tenant_id
        AND item_id = a.work_item_id AND state = 'claimed' AND generation = a.generation) THEN
      -- The claimed row exists but another transaction holds it: retry on the next sweep.
      CONTINUE;
    END IF;
    resume := NULL;
    poison := NULL;
    IF q.item_id IS NOT NULL THEN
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
    swept := swept + 1;
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN swept;
END $$;
