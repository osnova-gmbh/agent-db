-- core.carry_installation_capability_grants (20261221000100) carries a predecessor's grants
-- to its successor installation. It is callable by agentdb_api, and nothing tied a call to
-- the succession itself: a later call copied the predecessor's unrevoked grants again, which
-- also restored a grant that had been revoked on the successor after the handover.
--
-- The copy now happens only in the transaction that created the successor installation, and
-- it skips every (capability, scope) the successor principal already holds, revoked or not.
-- A repeated call in that transaction therefore adds nothing either.

CREATE OR REPLACE FUNCTION core.carry_installation_capability_grants(p_tenant uuid, p_successor uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_new uuid; v_old uuid; v_count integer;
BEGIN
  SELECT s.principal_id, o.principal_id INTO v_new, v_old
    FROM core.agent_installations s
    JOIN core.agent_installations o ON o.tenant_id = s.tenant_id
     AND o.installation_id = s.successor_of_installation_id
   WHERE s.tenant_id = p_tenant AND s.installation_id = p_successor AND s.lifecycle = 'active'
     AND s.xmin = pg_current_xact_id()::xid;
  IF v_new IS NULL THEN
    PERFORM core.fail_closed('not_found', 'successor installation');
  END IF;
  IF v_new = v_old THEN
    RETURN 0;
  END IF;
  INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
  SELECT g.tenant_id, v_new, g.capability, g.scope
    FROM core.capability_grants g
   WHERE g.tenant_id = p_tenant AND g.principal_id = v_old AND g.revoked_at IS NULL
     AND NOT EXISTS (
       SELECT FROM core.capability_grants h
        WHERE h.tenant_id = p_tenant AND h.principal_id = v_new
          AND h.capability = g.capability AND h.scope = g.scope);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
