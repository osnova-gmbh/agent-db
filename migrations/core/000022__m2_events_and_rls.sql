-- M2 event types, forced RLS, and worker request scope.

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('publisher.created', 'Publisher created'),
  ('agent_definition.created', 'Agent definition created'),
  ('agent_version.published', 'Agent version published'),
  ('installation.created', 'Installation created'),
  ('pool.created', 'Deployment pool created'),
  ('pool_worker.registered', 'Pool worker registered'),
  ('deployment.created', 'Deployment created'),
  ('query.accepted', 'Query accepted'),
  ('run.cancelled', 'Run cancelled'),
  ('run.succeeded', 'Run succeeded'),
  ('run.failed', 'Run failed'),
  ('run.grant.created', 'Run grant created'),
  ('run.grant.revoked', 'Run grant revoked'),
  ('work.claimed', 'Work claimed'),
  ('work.parked', 'Work parked'),
  ('work.settled', 'Work settled'),
  ('execution.started', 'Execution started'),
  ('execution.finished', 'Execution finished'),
  ('execution.evidence', 'Execution evidence recorded');

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key NOT IN (SELECT type_key FROM core.event_type_versions);

SELECT core.apply_forced_rls('core.artifacts');
SELECT core.apply_forced_rls('core.artifact_links');
SELECT core.apply_forced_rls('core.agent_installations');
SELECT core.apply_forced_rls('core.agent_deployments');
SELECT core.apply_forced_rls('core.runs');
SELECT core.apply_forced_rls('core.run_access_grants');
SELECT core.apply_forced_rls('core.work_items');
SELECT core.apply_forced_rls('core.queue_dispatches');
SELECT core.apply_forced_rls('core.work_attempts');
SELECT core.apply_forced_rls('core.executions');
SELECT core.apply_forced_rls('core.checkpoints');

CREATE POLICY artifacts_isolation ON core.artifacts
  USING (current_user = 'agentdb_owner' OR tenant_id IS NULL OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY artifact_links_isolation ON core.artifact_links
  USING (current_user = 'agentdb_owner' OR tenant_id IS NULL OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY agent_installations_isolation ON core.agent_installations
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY agent_deployments_isolation ON core.agent_deployments
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY runs_isolation ON core.runs
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY run_access_grants_isolation ON core.run_access_grants
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY work_items_isolation ON core.work_items
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY queue_dispatches_isolation ON core.queue_dispatches
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY work_attempts_isolation ON core.work_attempts
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY executions_isolation ON core.executions
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY checkpoints_isolation ON core.checkpoints
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

ALTER TABLE core.request_contexts
  DROP CONSTRAINT request_contexts_scope_check;
ALTER TABLE core.request_contexts
  ADD CONSTRAINT request_contexts_scope_check
    CHECK (scope IN ('platform', 'tenant', 'worker'));
ALTER TABLE core.request_contexts
  DROP CONSTRAINT request_contexts_tenant_scope_check;
ALTER TABLE core.request_contexts
  ADD CONSTRAINT request_contexts_tenant_scope_check
    CHECK (
      (scope = 'platform' AND tenant_id IS NULL)
      OR (scope = 'tenant' AND tenant_id IS NOT NULL)
      OR (scope = 'worker' AND tenant_id IS NULL)
    );
