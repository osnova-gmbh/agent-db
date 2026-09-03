-- M4 event types and forced RLS on artifact, context, and action tables.

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('artifact.upload.allocated', 'Artifact upload allocated'),
  ('artifact.finalized', 'Artifact finalized'),
  ('artifact.upload.replaced', 'Artifact upload replaced'),
  ('artifact.orphan.claimed', 'Artifact orphan claimed'),
  ('context.item.created', 'Context item created'),
  ('context.manifest.created', 'Context manifest created'),
  ('context.snapshot.compiled', 'Context snapshot compiled'),
  ('action.prepared', 'Action prepared'),
  ('action.approved', 'Action approved'),
  ('action.rejected', 'Action rejected'),
  ('action.cancelled', 'Action cancelled'),
  ('action.dispatching', 'Action dispatching'),
  ('action.succeeded', 'Action succeeded'),
  ('action.failed', 'Action failed'),
  ('action.unknown', 'Action unknown'),
  ('action.reconciliation_required', 'Action reconciliation required'),
  ('action.retry_authorized', 'Action retry authorized'),
  ('action.compensated', 'Action compensation created'),
  ('recovery.unfrozen', 'Recovery unfrozen');

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key NOT IN (SELECT type_key FROM core.event_type_versions);

SELECT core.apply_forced_rls('core.artifact_uploads');
SELECT core.apply_forced_rls('core.artifact_retention_claims');
SELECT core.apply_forced_rls('core.context_items');
SELECT core.apply_forced_rls('core.context_manifests');
SELECT core.apply_forced_rls('core.context_manifest_items');
SELECT core.apply_forced_rls('core.compiled_context_snapshots');
SELECT core.apply_forced_rls('core.actions');
SELECT core.apply_forced_rls('core.action_intents');
SELECT core.apply_forced_rls('core.action_attempts');

CREATE POLICY artifact_uploads_isolation ON core.artifact_uploads
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY artifact_retention_claims_isolation ON core.artifact_retention_claims
  USING (current_user = 'agentdb_owner' OR tenant_id IS NULL OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR tenant_id IS NULL OR core.tenant_visible(tenant_id));
CREATE POLICY context_items_isolation ON core.context_items
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY context_manifests_isolation ON core.context_manifests
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY context_manifest_items_isolation ON core.context_manifest_items
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY compiled_context_snapshots_isolation ON core.compiled_context_snapshots
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY actions_isolation ON core.actions
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY action_intents_isolation ON core.action_intents
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY action_attempts_isolation ON core.action_attempts
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
