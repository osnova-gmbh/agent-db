-- Follow-up 7: a budget-only model call (pre/post-llm with usage, undeclared point) is no coverage gap.
DO $$ DECLARE d text := pg_get_functiondef('core.evaluate_governance_hook(text,jsonb)'::regprocedure);
  c text := 'IF NOT v_covered THEN'; BEGIN IF strpos(d, c) = 0 THEN RAISE EXCEPTION 'coverage branch'; END IF;
EXECUTE replace(d, c, 'IF NOT v_covered AND (v_declared.point_pk IS NOT NULL OR p_hook NOT IN'
  || ' (''pre-llm'', ''post-llm'') OR NOT p_input ? ''usage'') THEN'); END $$;
