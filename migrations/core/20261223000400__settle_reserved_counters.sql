-- Follow-up 11: a settle releases only what its reservation holds, an attempt's reservations are
-- released when the attempt ends, continuation evidence is found whatever the key order of the
-- checkpoint, and a task item's wait is a wait of its task. Released files stay unchanged
-- (append-only): the released functions are patched, and every anchor must occur exactly once.
--
-- 1. #552 review N1 (cross-tenant). A settle released its amount from the counters current at
--    settle time, not from those its reservation held: a reserve that matched no counter could
--    release other tenants' reservations from the shared system counter, and after a window
--    rollover a settle drained the new window while the old one stayed reserved. A pre-llm
--    reserve now stores the counters it reserved on and the amount on each (reserved_counters),
--    exactly as core.governance_hook_budget locked and updated them; a reserve that matched no
--    counter stores none. A settle releases only on those counters, whatever their window, and
--    at most the stored amount per counter; the actual usage is still charged to the counters
--    current at settle time. The bindings of 20261223000100 (same actor, subject and budget
--    subjects, settled once, replay unchanged, no counter movement on refusal) are kept.
-- 2. A reservation that was never settled held its counters for good. When a run attempt ends
--    (completed, failed, expired by the lease sweep, parked or cancelled), what its reservations
--    still hold is released, once, and they are marked released, so a late settle is refused
--    with invalid_transition. An attempt reserves only while it is active and holds its attempt
--    row until it commits, so the release at its end sees every reservation it made.
-- 3. #553 review L1. Continuation evidence used strict jsonpath with errors suppressed, so a
--    pending step without a result or a loop without a snapshot that sorted first in the jsonb
--    object hid every reference after it. The paths are lax now.
-- 4. #553 review L2. A worker on a task item could open a case-level wait. The task defaults to
--    the claimed item's task, and any other task, or none, is refused for a task item.

-- 1, 2. The counters a reservation still holds, the attempt whose end releases them, and when
-- that release happened.
ALTER TABLE core.governance_outcomes
  ADD COLUMN reserved_counters jsonb,
  ADD COLUMN reservation_attempt_id uuid,
  ADD COLUMN reservation_released_at timestamptz,
  ADD CONSTRAINT governance_outcomes_reserved_counters_check
    CHECK (reserved_counters IS NULL OR jsonb_typeof(reserved_counters) = 'array');
CREATE INDEX governance_outcomes_attempt_reservations_idx
  ON core.governance_outcomes (tenant_id, reservation_attempt_id)
  WHERE reservation_attempt_id IS NOT NULL AND reservation_released_at IS NULL;

-- What a reserve holds: each counter core.governance_hook_budget reserved on (its result lists
-- every counter it updated) with the tokens and cost it added there. None when nothing matched
-- or nothing was reserved.
CREATE FUNCTION core.governance_reserved_counters(p_budget jsonb, p_tokens bigint, p_cost bigint)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('counterId', c->>'counterId', 'tokens', p_tokens,
           'costMicros', p_cost) ORDER BY c->>'counterId'), '[]'::jsonb)
    FROM jsonb_array_elements(coalesce(p_budget->'counters', '[]'::jsonb)) c
   WHERE p_tokens > 0 OR p_cost > 0
$$;

-- Releases held reservations from their own counters, whatever their window: on each counter at
-- most the amount held there, and at most p_tokens and p_cost (NULL: everything held). The
-- counters are locked in core.governance_hook_budget's order. Returns what is still held.
CREATE FUNCTION core.governance_release_held(p_held jsonb, p_tokens bigint, p_cost bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  h record;
  v_tokens bigint;
  v_cost bigint;
  v_rest jsonb := '[]'::jsonb;
BEGIN
  FOR h IN
    SELECT c.counter_id, (e->>'tokens')::bigint AS tokens, (e->>'costMicros')::bigint AS cost
      FROM jsonb_array_elements(coalesce(p_held, '[]'::jsonb)) e
      JOIN core.usage_budget_counters c ON c.counter_id = (e->>'counterId')::uuid
     ORDER BY CASE c.scope_type WHEN 'system' THEN 1 WHEN 'tenant' THEN 2
                WHEN 'agent_group' THEN 3 ELSE 4 END, c.counter_id
       FOR UPDATE OF c
  LOOP
    v_tokens := LEAST(h.tokens, coalesce(p_tokens, h.tokens));
    v_cost := LEAST(h.cost, coalesce(p_cost, h.cost));
    UPDATE core.usage_budget_counters
       SET tokens_reserved = GREATEST(0, tokens_reserved - v_tokens),
           cost_reserved_micros = GREATEST(0, cost_reserved_micros - v_cost),
           updated_at = clock_timestamp()
     WHERE counter_id = h.counter_id;
    IF h.tokens > v_tokens OR h.cost > v_cost THEN
      v_rest := v_rest || jsonb_build_array(jsonb_build_object('counterId', h.counter_id,
        'tokens', h.tokens - v_tokens, 'costMicros', h.cost - v_cost));
    END IF;
  END LOOP;
  RETURN v_rest;
END $$;

-- 1. A settle binds its reservation as in 20261223000100 and releases on the reservation's own
-- counters. It answers no release amount, so the budget settle that follows only charges the
-- actual usage to the counters current at settle time.
CREATE OR REPLACE FUNCTION core.governance_bind_settle(p jsonb, p_tenant uuid, p_point text,
  p_subject uuid, p_actor uuid, p_budget jsonb, p_tokens bigint, p_cost bigint,
  OUT tokens bigint, OUT cost bigint)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE o core.governance_outcomes;
BEGIN
  IF p_point IS NULL OR coalesce(char_length(p->>'reservationRequestId'), 0) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed', 'a settle names enforcementPoint and reservationRequestId'); END IF;
  SELECT * INTO o FROM core.governance_outcomes WHERE tenant_id = p_tenant AND hook = 'pre-llm'
     AND request_id = p->>'reservationRequestId' AND enforcement_point = p_point
     AND subject_id IS NOT DISTINCT FROM p_subject FOR UPDATE;
  IF o.budget_subject IS NULL OR o.actor_id IS DISTINCT FROM p_actor THEN
    PERFORM core.fail_closed('not_found', 'reservation'); END IF;
  IF o.settled_by_request_id IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'reservation already settled'); END IF;
  IF o.reservation_released_at IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'reservation released when its attempt ended'); END IF;
  IF o.budget_subject - 'tokens' - 'costMicros' IS DISTINCT FROM p_budget THEN
    PERFORM core.fail_closed('permission_denied', 'settle budget subjects differ from the reservation'); END IF;
  UPDATE core.governance_outcomes
     SET settled_by_request_id = p->>'requestId',
         reserved_counters = core.governance_release_held(o.reserved_counters, p_tokens, p_cost)
   WHERE tenant_id = p_tenant AND outcome_id = o.outcome_id;
  tokens := 0;
  cost := 0;
END $$;

-- 2. When an attempt ends, everything its reservations still hold is released once. The
-- reservations are locked before any counter, as a settle locks its reservation first.
CREATE FUNCTION core.release_attempt_reservations() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_held jsonb;
BEGIN
  PERFORM 1 FROM core.governance_outcomes
    WHERE tenant_id = NEW.tenant_id AND reservation_attempt_id = NEW.attempt_id
      AND reservation_released_at IS NULL
    ORDER BY outcome_id FOR UPDATE;
  SELECT coalesce(jsonb_agg(e), '[]'::jsonb) INTO v_held
    FROM core.governance_outcomes o, jsonb_array_elements(coalesce(o.reserved_counters, '[]'::jsonb)) e
   WHERE o.tenant_id = NEW.tenant_id AND o.reservation_attempt_id = NEW.attempt_id
     AND o.reservation_released_at IS NULL;
  PERFORM core.governance_release_held(v_held, NULL, NULL);
  UPDATE core.governance_outcomes SET reservation_released_at = clock_timestamp(), reserved_counters = '[]'
   WHERE tenant_id = NEW.tenant_id AND reservation_attempt_id = NEW.attempt_id
     AND reservation_released_at IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER work_attempts_release_reservations AFTER UPDATE OF lifecycle ON core.work_attempts
  FOR EACH ROW WHEN (OLD.lifecycle = 'active' AND NEW.lifecycle <> 'active')
  EXECUTE FUNCTION core.release_attempt_reservations();

-- 3. The references a checkpoint's runtime state holds, with lax paths: a missing key on one
-- step, loop or slot skips that member only.
CREATE OR REPLACE FUNCTION core.claim_state_refs(s jsonb, ar core.artifacts, ref jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT s#>'{runtime,index}' @> ref OR (s#>>'{runtime,format}' = 'cogit.runtime.continuation.v2'
    AND ar.media_type = 'application/json' AND s#>'{runtime,artifacts}' @> jsonb_build_array(
      jsonb_build_array(ar.artifact_id, encode(ar.content_sha256, 'hex'), ar.byte_size)))
    OR (NOT (s->'runtime' ? 'index') AND EXISTS (SELECT FROM unnest(ARRAY['model_slots.*.response',
      'pipelines.*.steps.*.result', 'loops.*.initial', 'loops.*.snapshot', 'loop_tools.*.request',
      'loop_tools.*.result']) path, LATERAL jsonb_path_query(s, ('lax $.runtime.' || path)::jsonpath,
      '{}', true) obj WHERE obj @> ref)) $$;

ALTER FUNCTION core.governance_reserved_counters(jsonb, bigint, bigint) OWNER TO agentdb_owner;
ALTER FUNCTION core.governance_release_held(jsonb, bigint, bigint) OWNER TO agentdb_owner;
ALTER FUNCTION core.release_attempt_reservations() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_reserved_counters(jsonb, bigint, bigint),
  core.governance_release_held(jsonb, bigint, bigint), core.release_attempt_reservations() FROM PUBLIC;

DO $$ DECLARE p text[]; d text; BEGIN
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    -- 1, 2. A pre-llm reserve stores the counters it holds and the attempt that made it.
    ['core.evaluate_governance_hook(text,jsonb)',
     'actor_id, policy_set_digest, result, budget_subject) VALUES (',
     'actor_id, policy_set_digest, result, budget_subject, reserved_counters, reservation_attempt_id) VALUES ('],
    ['core.evaluate_governance_hook(text,jsonb)',
     $a$|| jsonb_build_object('tokens', v_tokens, 'costMicros', v_cost) END$a$,
     $b$|| jsonb_build_object('tokens', v_tokens, 'costMicros', v_cost) END,
      CASE WHEN p_hook = 'pre-llm' AND v_gate <> 'deny'
        THEN core.governance_reserved_counters(v_budget, v_tokens, v_cost) END,
      CASE WHEN p_hook = 'pre-llm' AND v_gate <> 'deny' THEN (p_input->>'attemptId')::uuid END$b$],
    -- 2. An attempt reserves only while it is active, and holds its row until it commits.
    ['core.evaluate_governance_hook(text,jsonb)',
     $a$    IF p_hook = 'pre-llm' AND p_input #>> '{usage,costMicros}' IS NULL THEN
$a$,
     $b$    IF p_hook = 'pre-llm' AND p_input ? 'attemptId' THEN
      PERFORM 1 FROM core.work_attempts WHERE tenant_id = v_tenant
         AND attempt_id = (p_input->>'attemptId')::uuid AND lifecycle = 'active' FOR NO KEY UPDATE;
      IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'attempt ended'); END IF;
    END IF;
    IF p_hook = 'pre-llm' AND p_input #>> '{usage,costMicros}' IS NULL THEN
$b$],
    -- 3. Lax paths in the claim artifact read as well.
    ['core.cmd_get_claim_artifact(uuid,uuid,text)',
     $a$'strict $.runtime.pipelines.*.steps.* ? (@.phase == "completed").result'$a$,
     $b$'lax $.runtime.pipelines.*.steps.* ? (@.phase == "completed").result'$b$],
    ['core.cmd_get_claim_artifact(uuid,uuid,text)',
     $a$('strict $.runtime.' || path)::jsonpath$a$,
     $b$('lax $.runtime.' || path)::jsonpath$b$],
    -- 4. A task item's wait is a wait of its task.
    ['core.cmd_create_attempt_wait(uuid,uuid,uuid,uuid,text,timestamptz,boolean,text,bytea)',
     'IF p_case IS DISTINCT FROM q.case_id OR coalesce(p_task, q.task_id) IS DISTINCT FROM q.task_id THEN',
     $b$p_task := coalesce(p_task, q.task_id);
  IF p_case IS DISTINCT FROM q.case_id OR p_task IS DISTINCT FROM q.task_id THEN$b$]] LOOP
    d := pg_get_functiondef(p[1]::regprocedure);
    IF array_length(string_to_array(d, p[2]), 1) <> 2 THEN RAISE EXCEPTION 'anchor % in %', p[2], p[1]; END IF;
    EXECUTE replace(d, p[2], p[3]);
  END LOOP;
END $$;
