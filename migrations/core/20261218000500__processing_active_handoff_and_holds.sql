-- Baseline 5: Durable processing items, mailbox queue sources, active-queue
-- handoff (resolving the current active deployment queue instead of stale queue
-- names), and per-item hold / release commands.

CREATE TABLE core.mailbox_queue_sources (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  source_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  source_key text NOT NULL,
  queue_name text NOT NULL,
  poll_interval_seconds integer NOT NULL DEFAULT 30,
  checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  last_scanned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, source_id),
  UNIQUE (tenant_id, source_key),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, installation_id) REFERENCES core.agent_installations (tenant_id, installation_id),
  CONSTRAINT mailbox_queue_sources_key_check
    CHECK (char_length(btrim(source_key)) BETWEEN 1 AND 256),
  CONSTRAINT mailbox_queue_sources_poll_check CHECK (poll_interval_seconds BETWEEN 1 AND 86400),
  CONSTRAINT mailbox_queue_sources_checkpoint_check CHECK (jsonb_typeof(checkpoint) = 'object'),
  CONSTRAINT mailbox_queue_sources_status_check CHECK (status IN ('active', 'paused', 'disabled'))
);
ALTER TABLE core.mailbox_queue_sources OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.mailbox_queue_sources FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.mailbox_queue_sources TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.mailbox_queue_sources');
CREATE POLICY mailbox_queue_sources_isolation ON core.mailbox_queue_sources
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.processing_items (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  processing_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  source_id uuid,
  case_id uuid,
  run_id uuid,
  work_item_id uuid,
  queue_name text NOT NULL,
  external_key text NOT NULL,
  state text NOT NULL DEFAULT 'queued',
  hold_reason text,
  held_by_principal_id uuid REFERENCES core.principals (principal_id),
  held_at timestamptz,
  priority integer NOT NULL DEFAULT 100,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, processing_id),
  UNIQUE (tenant_id, definition_id, external_key),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, installation_id) REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES core.mailbox_queue_sources (tenant_id, source_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items (tenant_id, work_item_id),
  CONSTRAINT processing_items_external_key_check
    CHECK (char_length(btrim(external_key)) BETWEEN 1 AND 256),
  CONSTRAINT processing_items_state_check CHECK (
    state IN (
      'queued',
      'processing',
      'retry',
      'paused',
      'held',
      'review_required',
      'completed',
      'failed',
      'cancelled'
    )
  ),
  CONSTRAINT processing_items_hold_consistency_check CHECK (
    (state = 'held' AND held_at IS NOT NULL)
    OR (state <> 'held' AND hold_reason IS NULL AND held_by_principal_id IS NULL AND held_at IS NULL)
  ),
  CONSTRAINT processing_items_payload_check CHECK (jsonb_typeof(payload) = 'object'),
  CONSTRAINT processing_items_version_check CHECK (version >= 1)
);
CREATE INDEX processing_items_active_queue_idx
  ON core.processing_items (tenant_id, queue_name, priority DESC, created_at ASC)
  WHERE state IN ('queued', 'retry');
ALTER TABLE core.processing_items OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.processing_items FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.processing_items TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.processing_items');
CREATE POLICY processing_items_isolation ON core.processing_items
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Active-queue handoff: always resolves the live queue_name and installation_id
-- from core.agent_deployments rather than copying any stale queue_name.
CREATE FUNCTION core.cmd_handoff_processing_item(
  p_tenant_id uuid,
  p_processing_id uuid,
  p_target_definition_id uuid DEFAULT NULL,
  p_expected_version bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_item core.processing_items%ROWTYPE;
  v_target_def_id uuid;
  v_active_dep core.agent_deployments%ROWTYPE;
  v_updated core.processing_items%ROWTYPE;
BEGIN
  IF NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;

  SELECT *
    INTO v_item
    FROM core.processing_items
   WHERE tenant_id = p_tenant_id
     AND processing_id = p_processing_id
     FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;

  IF p_expected_version IS NOT NULL AND v_item.version <> p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'processing item version');
  END IF;

  IF v_item.state IN ('held', 'completed', 'failed', 'cancelled') THEN
    PERFORM core.fail_closed('invalid_transition', 'processing item cannot be handed off in state ' || v_item.state);
  END IF;

  v_target_def_id := COALESCE(p_target_definition_id, v_item.definition_id);

  SELECT *
    INTO v_active_dep
    FROM core.agent_deployments
   WHERE tenant_id = p_tenant_id
     AND definition_id = v_target_def_id
     AND lifecycle = 'active'
   LIMIT 1;

  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'active deployment queue for definition');
  END IF;

  UPDATE core.processing_items
     SET definition_id = v_active_dep.definition_id,
         installation_id = v_active_dep.installation_id,
         queue_name = v_active_dep.queue_name,
         state = 'queued',
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id
     AND processing_id = p_processing_id
   RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'processingId', v_updated.processing_id,
    'tenantId', v_updated.tenant_id,
    'definitionId', v_updated.definition_id,
    'installationId', v_updated.installation_id,
    'queueName', v_updated.queue_name,
    'state', v_updated.state,
    'version', v_updated.version
  );
END;
$$;
ALTER FUNCTION core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_handoff_processing_item(uuid, uuid, uuid, bigint)
  TO agentdb_api, agentdb_coordinator;

-- Per-item hold: pauses scheduling for one processing item without freezing the queue.
CREATE FUNCTION core.cmd_hold_processing_item(
  p_tenant_id uuid,
  p_processing_id uuid,
  p_reason text,
  p_actor_principal_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_item core.processing_items%ROWTYPE;
  v_updated core.processing_items%ROWTYPE;
  v_reason text := NULLIF(btrim(p_reason), '');
  v_actor uuid := COALESCE(p_actor_principal_id, core.current_principal_id());
BEGIN
  IF NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;

  IF v_reason IS NULL OR char_length(v_reason) > 512 THEN
    PERFORM core.fail_closed('validation_failed', 'hold reason required');
  END IF;

  SELECT *
    INTO v_item
    FROM core.processing_items
   WHERE tenant_id = p_tenant_id
     AND processing_id = p_processing_id
     FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;

  IF v_item.state IN ('completed', 'failed', 'cancelled') THEN
    PERFORM core.fail_closed('invalid_transition', 'terminal processing item cannot be held');
  END IF;

  UPDATE core.processing_items
     SET state = 'held',
         hold_reason = v_reason,
         held_by_principal_id = v_actor,
         held_at = clock_timestamp(),
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id
     AND processing_id = p_processing_id
   RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'processingId', v_updated.processing_id,
    'tenantId', v_updated.tenant_id,
    'state', v_updated.state,
    'holdReason', v_updated.hold_reason,
    'heldByPrincipalId', v_updated.held_by_principal_id,
    'heldAt', v_updated.held_at,
    'version', v_updated.version
  );
END;
$$;
ALTER FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_hold_processing_item(uuid, uuid, text, uuid)
  TO agentdb_api, agentdb_coordinator;

-- Per-item release: returns a held item to the active logical service queue.
CREATE FUNCTION core.cmd_release_processing_item(
  p_tenant_id uuid,
  p_processing_id uuid,
  p_actor_principal_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_item core.processing_items%ROWTYPE;
  v_active_dep core.agent_deployments%ROWTYPE;
  v_updated core.processing_items%ROWTYPE;
BEGIN
  IF NOT core.tenant_visible(p_tenant_id) THEN
    PERFORM core.fail_closed('permission_denied', 'tenant scope mismatch');
  END IF;

  SELECT *
    INTO v_item
    FROM core.processing_items
   WHERE tenant_id = p_tenant_id
     AND processing_id = p_processing_id
     FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'processing item');
  END IF;

  IF v_item.state <> 'held' THEN
    PERFORM core.fail_closed('invalid_transition', 'processing item is not held');
  END IF;

  SELECT *
    INTO v_active_dep
    FROM core.agent_deployments
   WHERE tenant_id = p_tenant_id
     AND definition_id = v_item.definition_id
     AND lifecycle = 'active'
   LIMIT 1;

  UPDATE core.processing_items
     SET state = 'queued',
         installation_id = COALESCE(v_active_dep.installation_id, installation_id),
         queue_name = COALESCE(v_active_dep.queue_name, queue_name),
         hold_reason = NULL,
         held_by_principal_id = NULL,
         held_at = NULL,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id
     AND processing_id = p_processing_id
   RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'processingId', v_updated.processing_id,
    'tenantId', v_updated.tenant_id,
    'installationId', v_updated.installation_id,
    'queueName', v_updated.queue_name,
    'state', v_updated.state,
    'releasedByPrincipalId', COALESCE(p_actor_principal_id, core.current_principal_id()),
    'version', v_updated.version
  );
END;
$$;
ALTER FUNCTION core.cmd_release_processing_item(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_release_processing_item(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_release_processing_item(uuid, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;
