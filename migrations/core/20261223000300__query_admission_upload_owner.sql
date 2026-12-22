-- Follow-up 10: query admission binds an uploaded input only for its creator, and a model call
-- without a cost bound is refused under a cost budget. Released files stay unchanged
-- (append-only): both fixes patch the released functions, and every anchor must occur exactly
-- once in the function it patches.
--
-- 1. cmd_accept_query bound the newest unbound finalized upload with the request's sha256 to the
-- caller's run, whoever created it, so a member who knew the digest of another member's private
-- upload could have it processed in their own run. The search now sees only the caller's own
-- uploads, or for a tenant administrator every upload of the tenant: the rule processing
-- admission applies since 20261223000100. No match fails closed with not_found, and every other
-- upload stays unbound.
--
-- 2. A pre-llm reserve for a model without a price carries tokens and no costMicros. Under a
-- budget that limits only cost it reserved nothing against that budget and was allowed, so the
-- call ran outside the budget. A pre-llm reserve without usage.costMicros is now denied
-- (reason and winning rule cost_unbounded, no counter moves) when an active cost budget of its
-- currency applies to its agent, groups, tenant or the system. Token-only budgets and priced
-- reserves are unchanged; costMicros 0 is a bound of 0 and is reserved as such.

-- The scope of the first active cost budget that applies to a reserve, in the order and with
-- the subjects core.governance_hook_budget reserves against; NULL when none applies.
CREATE FUNCTION core.governance_cost_budget_scope(p_tenant uuid, p_agent uuid, p_groups uuid[],
  p_currency text) RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT u.scope_type FROM core.usage_budget_counters u
   WHERE u.currency = p_currency AND u.cost_limit_micros IS NOT NULL
     AND u.window_start <= clock_timestamp() AND u.window_end > clock_timestamp()
     AND ((u.scope_type = 'system' AND u.tenant_id IS NULL)
       OR (u.scope_type = 'tenant' AND u.tenant_id = p_tenant)
       OR (u.scope_type = 'agent_group' AND u.tenant_id = p_tenant AND u.scope_id = ANY (p_groups))
       OR (u.scope_type = 'agent' AND u.tenant_id = p_tenant AND u.scope_id = p_agent))
   ORDER BY CASE u.scope_type WHEN 'system' THEN 1 WHEN 'tenant' THEN 2
              WHEN 'agent_group' THEN 3 ELSE 4 END, u.counter_id
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION core.governance_cost_budget_scope(uuid, uuid, uuid[], text) FROM PUBLIC;

DO $$ DECLARE p text[]; d text; BEGIN
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    -- 1. The upload search of query admission.
    ['core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb)',
     $a$AND status = 'finalized' AND run_id IS NULL AND work_item_id IS NULL$a$,
     $b$AND status = 'finalized' AND run_id IS NULL AND work_item_id IS NULL
       AND (created_by_principal_id = actor OR core.processing_tenant_admin(t, actor))$b$],
    -- 2. The scope of an applying cost budget, for a reserve without a cost bound.
    ['core.evaluate_governance_hook(text,jsonb)',
     $a$  v_budget jsonb := NULL;
$a$,
     $b$  v_budget jsonb := NULL;
  v_cost_scope text;
$b$],
    -- 2. Such a reserve is denied before the counters are touched; any other call goes to the
    -- budget as before.
    ['core.evaluate_governance_hook(text,jsonb)',
     $a$    v_budget := core.governance_hook_budget(CASE WHEN p_hook = 'pre-llm' THEN 'reserve' ELSE 'settle' END,
      v_tenant, v_agent, v_groups, v_currency, v_tokens, v_cost, v_actual_tokens, v_actual_cost,
      v_request, v_fingerprint);
$a$,
     $b$    IF p_hook = 'pre-llm' AND p_input #>> '{usage,costMicros}' IS NULL THEN
      v_cost_scope := core.governance_cost_budget_scope(v_tenant, v_agent, v_groups, v_currency);
    END IF;
    IF v_cost_scope IS NOT NULL THEN
      v_budget := jsonb_build_object('allowed', false, 'reason', 'cost_unbounded',
        'exceeded', jsonb_build_object('scopeType', v_cost_scope),
        'counters', '[]'::jsonb, 'signals', '[]'::jsonb);
    ELSE
      v_budget := core.governance_hook_budget(CASE WHEN p_hook = 'pre-llm' THEN 'reserve' ELSE 'settle' END,
        v_tenant, v_agent, v_groups, v_currency, v_tokens, v_cost, v_actual_tokens, v_actual_cost,
        v_request, v_fingerprint);
    END IF;
$b$],
    -- 2. A denied budget names its own reason (budget_exceeded or cost_unbounded).
    ['core.evaluate_governance_hook(text,jsonb)',
     $a$      v_gate_rule := 'budget_exceeded';
$a$,
     $b$      v_gate_rule := v_budget ->> 'reason';
$b$],
    ['core.evaluate_governance_hook(text,jsonb)',
     $a$      v_reason := 'budget_exceeded'; END IF;
$a$,
     $b$      v_reason := v_budget ->> 'reason'; END IF;
$b$]] LOOP
    d := pg_get_functiondef(p[1]::regprocedure);
    IF array_length(string_to_array(d, p[2]), 1) <> 2 THEN RAISE EXCEPTION 'anchor % in %', p[2], p[1]; END IF;
    EXECUTE replace(d, p[2], p[3]);
  END LOOP;
END $$;
