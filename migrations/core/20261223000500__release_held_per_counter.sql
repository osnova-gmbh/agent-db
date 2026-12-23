-- Follow-up 12 (#561 review F1, F2, F6). Released files stay unchanged (append-only).
-- 1. F1. core.governance_release_held locked and updated a counter once per held entry. The
--    release at an attempt's end passes an entry per reservation and counter, so a counter came
--    again in a later fetch of the loop's query after the loop had updated it, and FOR UPDATE
--    skipped it: that hold was neither released nor kept. The entries are summed per counter
--    first, so each counter is locked and updated once. A settle passes one entry per counter.
-- 2. F2. A negative release amount grew the holds; it is refused before any counter moves. A
--    negative actual usage is refused by core.governance_hook_budget in the same call.
-- 3. F6. The functions of 20261223000400 search pg_temp last.
CREATE OR REPLACE FUNCTION core.governance_release_held(p_held jsonb, p_tokens bigint, p_cost bigint)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE h record; v_tokens bigint; v_cost bigint; v_rest jsonb := '[]'::jsonb;
BEGIN
  IF p_tokens < 0 OR p_cost < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'negative budget release'); END IF;
  FOR h IN
    WITH e AS (
      SELECT (x->>'counterId')::uuid AS counter_id, sum((x->>'tokens')::bigint)::bigint AS tokens,
             sum((x->>'costMicros')::bigint)::bigint AS cost
        FROM jsonb_array_elements(coalesce(p_held, '[]'::jsonb)) x GROUP BY 1)
    SELECT c.counter_id, e.tokens, e.cost
      FROM e JOIN core.usage_budget_counters c ON c.counter_id = e.counter_id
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
ALTER FUNCTION core.governance_reserved_counters(jsonb, bigint, bigint)
  SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION core.release_attempt_reservations() SET search_path = pg_catalog, pg_temp;
