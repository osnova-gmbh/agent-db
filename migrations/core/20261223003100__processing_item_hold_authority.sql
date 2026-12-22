-- Hold, release and handoff leave managed processing items to the managed commands.
--
-- 20261223000500 made namespaced core.processing_items (namespace IS NOT NULL) the durable
-- processing and human decision state machine. Its own commands check run permission,
-- expected versions and pending decisions (core.cmd_requeue_processing_item and the
-- settle, retry and decision paths). The baseline per-item hold, release and handoff
-- commands (20261218000500) predate that and check only the tenant scope. Here they keep
-- serving unmanaged items and refuse managed ones: a caller without run.cancel on the
-- item's run sees not_found, the run's own principals invalid_transition. The hold is
-- attributed to the request principal when one is set.

ALTER FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid)
  RENAME TO cmd_hold_processing_item_unmanaged;
ALTER FUNCTION core.cmd_release_processing_item(uuid, uuid, uuid)
  RENAME TO cmd_release_processing_item_unmanaged;
ALTER FUNCTION core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint)
  RENAME TO cmd_handoff_processing_item_unmanaged;
REVOKE ALL ON FUNCTION core.cmd_hold_processing_item_unmanaged(uuid, uuid, text, uuid),
  core.cmd_release_processing_item_unmanaged(uuid, uuid, uuid),
  core.cmd_handoff_processing_item_unmanaged(uuid, uuid, uuid, bigint)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_unmanaged_processing_item(p_tenant uuid, p_processing uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v core.processing_items;
BEGIN
  SELECT * INTO v FROM core.processing_items
   WHERE tenant_id = p_tenant AND processing_id = p_processing;
  IF v.processing_id IS NULL OR v.namespace IS NULL THEN
    RETURN;
  END IF;
  IF NOT core.processing_permitted(v, 'run.cancel') THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;
  PERFORM core.fail_closed('invalid_transition', 'managed processing item');
END $$;
ALTER FUNCTION core.require_unmanaged_processing_item(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_unmanaged_processing_item(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_hold_processing_item(p_tenant_id uuid, p_processing_id uuid,
  p_reason text, p_actor_principal_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_unmanaged_processing_item(p_tenant_id, p_processing_id);
  RETURN core.cmd_hold_processing_item_unmanaged(p_tenant_id, p_processing_id, p_reason,
    COALESCE(core.current_principal_id(), p_actor_principal_id));
END $$;

CREATE FUNCTION core.cmd_release_processing_item(p_tenant_id uuid, p_processing_id uuid,
  p_actor_principal_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_unmanaged_processing_item(p_tenant_id, p_processing_id);
  RETURN core.cmd_release_processing_item_unmanaged(p_tenant_id, p_processing_id,
    COALESCE(core.current_principal_id(), p_actor_principal_id));
END $$;

CREATE FUNCTION core.cmd_handoff_processing_item(p_tenant_id uuid, p_processing_id uuid,
  p_target_definition_id uuid DEFAULT NULL, p_expected_version bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_unmanaged_processing_item(p_tenant_id, p_processing_id);
  RETURN core.cmd_handoff_processing_item_unmanaged(p_tenant_id, p_processing_id,
    p_target_definition_id, p_expected_version);
END $$;

ALTER FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_release_processing_item(uuid, uuid, uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid),
  core.cmd_release_processing_item(uuid, uuid, uuid),
  core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid),
  core.cmd_release_processing_item(uuid, uuid, uuid),
  core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint)
  TO agentdb_api, agentdb_coordinator;
