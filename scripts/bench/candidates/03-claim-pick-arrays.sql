-- Candidate: the claim's head pick resolves the pool's active (definition, installation)
-- pairs into arrays first and filters the ready set with = ANY(...), instead of a semi-join
-- the planner estimates at one row (it then seq-scans and sorts the whole ready set), and
-- drops the opaque "(p_dispatch IS NULL OR item_id = p_dispatch)" disjunct (the dispatch
-- branch becomes its own exact-item query in the real change). An installation belongs to
-- exactly one definition, so installation = ANY and definition = ANY together match the
-- same pairs. Bench form: rewrites the live function body, as later migrations patch functions.
DO $$
DECLARE src text := pg_get_functiondef('core.cmd_claim_work(uuid, uuid, text, bytea)'::regprocedure);
  old_pick text := 'AND (p_dispatch IS NULL OR q.item_id = p_dispatch)
     AND (q.definition_id, q.installation_id) IN (
       SELECT d.definition_id, d.installation_id FROM core.agent_deployments d
         JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
          AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
        WHERE d.tenant_id = t AND d.pool_id = w.pool_id
          AND d.lifecycle = ''active'' AND i.lifecycle = ''active'')';
BEGIN
  IF position(old_pick IN src) = 0 THEN RAISE EXCEPTION 'claim pick not found'; END IF;
  src := replace(src, old_pick, 'AND p_dispatch IS NULL
     AND q.installation_id = ANY (v_insts) AND q.definition_id = ANY (v_defs)');
  src := replace(src, '  task_only boolean;', '  task_only boolean; v_defs uuid[]; v_insts uuid[];');
  src := replace(src, '  result := core.claim_idempotency(t, actor, ''queue_claim'', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;',
  '  result := core.claim_idempotency(t, actor, ''queue_claim'', p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT array_agg(d.definition_id), array_agg(d.installation_id) INTO v_defs, v_insts
    FROM core.agent_deployments d JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
     AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
   WHERE d.tenant_id = t AND d.pool_id = w.pool_id AND d.lifecycle = ''active'' AND i.lifecycle = ''active'';');
  IF position('v_insts uuid[]' IN src) = 0 OR position('INTO v_defs, v_insts' IN src) = 0 THEN
    RAISE EXCEPTION 'claim declarations not patched';
  END IF;
  EXECUTE src;
END $$;
