-- Inbox/outbox, platform-scoped idempotency, and forced tenant RLS.

ALTER TABLE core.idempotency_records ALTER COLUMN tenant_id DROP NOT NULL;
ALTER TABLE core.idempotency_records
  ADD COLUMN IF NOT EXISTS resolved_hash bytea,
  ADD COLUMN IF NOT EXISTS operation_name text;
UPDATE core.idempotency_records SET operation_name = operation WHERE operation_name IS NULL;
ALTER TABLE core.idempotency_records
  DROP CONSTRAINT IF EXISTS idempotency_records_tenant_id_principal_id_operation_idempotency_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS idempotency_records_scope_uidx
  ON core.idempotency_records (
    COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'),
    principal_id,
    operation,
    idempotency_key
  );
CREATE INDEX IF NOT EXISTS idempotency_records_tenant_id_idx ON core.idempotency_records (tenant_id);
GRANT SELECT ON TABLE core.idempotency_records TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.inbox_messages (
  tenant_id uuid,
  inbox_id uuid PRIMARY KEY,
  source text NOT NULL,
  message_key text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT inbox_messages_source_check CHECK (char_length(source) BETWEEN 1 AND 128),
  CONSTRAINT inbox_messages_key_check CHECK (char_length(message_key) BETWEEN 1 AND 256)
);
CREATE UNIQUE INDEX inbox_messages_dedup_uidx
  ON core.inbox_messages (
    COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'),
    source,
    message_key
  );
CREATE INDEX inbox_messages_tenant_id_idx ON core.inbox_messages (tenant_id);
ALTER TABLE core.inbox_messages OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.inbox_messages FROM PUBLIC;
GRANT SELECT ON TABLE core.inbox_messages TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.outbox_messages (
  tenant_id uuid,
  outbox_id uuid PRIMARY KEY,
  destination text NOT NULL,
  payload jsonb NOT NULL,
  lifecycle text NOT NULL,
  generation integer NOT NULL DEFAULT 1,
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT outbox_messages_lifecycle_check
    CHECK (lifecycle IN ('pending', 'publishing', 'published', 'dead')),
  CONSTRAINT outbox_messages_generation_check CHECK (generation >= 1)
);
CREATE INDEX outbox_messages_tenant_id_idx ON core.outbox_messages (tenant_id);
CREATE INDEX outbox_messages_pending_idx
  ON core.outbox_messages (lifecycle, created_at)
  WHERE lifecycle = 'pending';
ALTER TABLE core.outbox_messages OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.outbox_messages FROM PUBLIC;
GRANT SELECT ON TABLE core.outbox_messages TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.apply_forced_rls(tbl regclass)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
END;
$$;
ALTER FUNCTION core.apply_forced_rls(regclass) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.apply_forced_rls(regclass) FROM PUBLIC;

SELECT core.apply_forced_rls('core.tenants');
SELECT core.apply_forced_rls('core.workspaces');
SELECT core.apply_forced_rls('core.memberships');
SELECT core.apply_forced_rls('core.capability_grants');
SELECT core.apply_forced_rls('core.objects');
SELECT core.apply_forced_rls('core.object_relationships');
SELECT core.apply_forced_rls('core.events');
SELECT core.apply_forced_rls('core.event_objects');
SELECT core.apply_forced_rls('core.event_streams');
SELECT core.apply_forced_rls('core.event_stream_entries');
SELECT core.apply_forced_rls('core.idempotency_records');
SELECT core.apply_forced_rls('core.inbox_messages');
SELECT core.apply_forced_rls('core.outbox_messages');
SELECT core.apply_forced_rls('core.principals');
SELECT core.apply_forced_rls('core.principal_identities');

CREATE POLICY tenants_isolation ON core.tenants
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY workspaces_isolation ON core.workspaces
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY memberships_isolation ON core.memberships
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY capability_grants_isolation ON core.capability_grants
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY objects_isolation ON core.objects
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY object_relationships_isolation ON core.object_relationships
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY events_isolation ON core.events
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY event_objects_isolation ON core.event_objects
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY event_streams_isolation ON core.event_streams
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY event_stream_entries_isolation ON core.event_stream_entries
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY idempotency_records_isolation ON core.idempotency_records
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY inbox_messages_isolation ON core.inbox_messages
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY outbox_messages_isolation ON core.outbox_messages
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

CREATE POLICY principals_isolation ON core.principals
  USING (
    current_user = 'agentdb_owner'
    OR core.current_scope() = 'platform'
    OR EXISTS (
      SELECT 1
        FROM core.memberships m
       WHERE m.principal_id = principals.principal_id
         AND m.tenant_id = core.current_tenant_id()
    )
  )
  WITH CHECK (current_user = 'agentdb_owner' OR core.current_scope() = 'platform');
CREATE POLICY principal_identities_isolation ON core.principal_identities
  USING (
    current_user = 'agentdb_owner'
    OR core.current_scope() = 'platform'
    OR EXISTS (
      SELECT 1
        FROM core.memberships m
       WHERE m.principal_id = principal_identities.principal_id
         AND m.tenant_id = core.current_tenant_id()
    )
  )
  WITH CHECK (current_user = 'agentdb_owner' OR core.current_scope() = 'platform');
