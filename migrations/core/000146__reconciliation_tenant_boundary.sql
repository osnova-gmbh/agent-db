-- Reconciliation is settled through the fenced pg-boss coordinator bridge.
-- Runtime roles may inspect their visible tenant, but cannot mutate the table
-- or use the old unfenced SQL settlement shortcut.
SELECT core.apply_forced_rls('core.action_reconciliation_dispositions');
CREATE POLICY tenant_scope ON core.action_reconciliation_dispositions
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON core.action_reconciliation_dispositions FROM agentdb_api, agentdb_coordinator;
REVOKE EXECUTE ON FUNCTION core.cmd_record_action_disposition(uuid, text)
  FROM agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
  SET version='000146__reconciliation_tenant_boundary', recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='d35869d1d76510d0401b485cd2ee98876b1db0bdec2d6c4bfa242c1f89d2cab5',
    recorded_at=clock_timestamp() WHERE component='openapi';
