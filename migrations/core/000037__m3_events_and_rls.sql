-- M3 event types and forced RLS on case coordination tables.

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('case.created', 'Case created'),
  ('case.transitioned', 'Case transitioned'),
  ('case.completed', 'Case completed'),
  ('case.cancelled', 'Case cancelled'),
  ('case.reopened', 'Case reopened'),
  ('case.participant.added', 'Case participant added'),
  ('case.participant.removed', 'Case participant removed'),
  ('task.created', 'Task created'),
  ('task.transitioned', 'Task transitioned'),
  ('task.assigned', 'Task assigned'),
  ('task.dependency.added', 'Task dependency added'),
  ('wait.created', 'Wait created'),
  ('wait.satisfied', 'Wait satisfied'),
  ('wait.expired', 'Wait expired'),
  ('wait.cancelled', 'Wait cancelled'),
  ('attention.requested', 'Attention requested'),
  ('attention.resolved', 'Attention resolved'),
  ('checkpoint.created', 'Checkpoint created'),
  ('work.resumed', 'Work resumed'),
  ('timer.fired', 'Timer fired');

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key NOT IN (SELECT type_key FROM core.event_type_versions);

SELECT core.apply_forced_rls('core.cases');
SELECT core.apply_forced_rls('core.case_participants');
SELECT core.apply_forced_rls('core.tasks');
SELECT core.apply_forced_rls('core.task_assignments');
SELECT core.apply_forced_rls('core.task_dependencies');
SELECT core.apply_forced_rls('core.waits');
SELECT core.apply_forced_rls('core.attention_items');
SELECT core.apply_forced_rls('core.timers');

CREATE POLICY cases_isolation ON core.cases
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY case_participants_isolation ON core.case_participants
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY tasks_isolation ON core.tasks
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY task_assignments_isolation ON core.task_assignments
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY task_dependencies_isolation ON core.task_dependencies
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY waits_isolation ON core.waits
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY attention_items_isolation ON core.attention_items
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY timers_isolation ON core.timers
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
