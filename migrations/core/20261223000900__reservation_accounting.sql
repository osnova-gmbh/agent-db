-- A client can settle only once and has no attempt-end cleanup. Release its entire
-- hold after validating both release amounts. Attempt partial holds still live to end.
DO $$ DECLARE d text; anchor text := '  UPDATE core.governance_outcomes';
BEGIN
  d := pg_get_functiondef('core.governance_bind_settle(jsonb,uuid,text,uuid,uuid,jsonb,bigint,bigint)'::regprocedure);
  IF cardinality(string_to_array(d, anchor)) <> 2 THEN RAISE EXCEPTION 'unexpected settle body'; END IF;
  EXECUTE replace(d, anchor, $patch$  IF o.reservation_attempt_id IS NULL THEN
    IF p_tokens < 0 OR p_cost < 0 THEN
      PERFORM core.fail_closed('validation_failed', 'negative budget release'); END IF;
    p_tokens := NULL;
    p_cost := NULL;
  END IF;
$patch$ || anchor);
END $$;

-- A failed or expired worker cannot report late usage. Charge its unsettled
-- estimates once on the original counters. Never charge a settled remainder.
CREATE OR REPLACE FUNCTION core.release_attempt_reservations() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_held jsonb; v_unsettled jsonb;
BEGIN
  PERFORM 1 FROM core.governance_outcomes
    WHERE tenant_id = NEW.tenant_id AND reservation_attempt_id = NEW.attempt_id
      AND reservation_released_at IS NULL
    ORDER BY outcome_id FOR UPDATE;
  SELECT jsonb_agg(e), jsonb_agg(e) FILTER (WHERE o.settled_by_request_id IS NULL)
    INTO v_held, v_unsettled
    FROM core.governance_outcomes o, jsonb_array_elements(o.reserved_counters) e
   WHERE o.tenant_id = NEW.tenant_id AND o.reservation_attempt_id = NEW.attempt_id
     AND o.reservation_released_at IS NULL;
  -- Locks all affected counters in budget order until transaction end.
  PERFORM core.governance_release_held(v_held, NULL, NULL);
  IF NEW.lifecycle IN ('failed', 'expired') THEN
    UPDATE core.usage_budget_counters c
       SET tokens_used = c.tokens_used + u.tokens, cost_used_micros = c.cost_used_micros + u.cost
      FROM (SELECT (e->>'counterId')::uuid AS id, sum((e->>'tokens')::bigint) AS tokens,
                   sum((e->>'costMicros')::bigint) AS cost
              FROM jsonb_array_elements(v_unsettled) e GROUP BY 1) u
     WHERE c.counter_id = u.id;
  END IF;
  UPDATE core.governance_outcomes SET reservation_released_at = clock_timestamp(), reserved_counters = '[]'
   WHERE tenant_id = NEW.tenant_id AND reservation_attempt_id = NEW.attempt_id
     AND reservation_released_at IS NULL;
  RETURN NULL;
END $$;

-- An invoker helper's local search path overrides its caller's path too.
DO $$ DECLARE fn regprocedure;
BEGIN
  FOR fn IN SELECT oid::regprocedure FROM pg_catalog.pg_proc
    WHERE pronamespace = 'core'::regnamespace AND proowner = 'agentdb_owner'::regrole
      AND prokind = 'f' AND 'search_path=pg_catalog' = ANY(proconfig)
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog, pg_temp', fn);
  END LOOP;
END $$;
