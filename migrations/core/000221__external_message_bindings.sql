-- Additive source migration for isolated validation. No existing table is altered.
-- External hosts own their runs; this binds a caller's task to durable delivery.
CREATE TABLE core.external_message_bindings (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 recipient_id text NOT NULL,
 message_id text NOT NULL,
 task_id uuid NOT NULL,
 context_id text NOT NULL,
 delivery_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,principal_id,recipient_id,message_id),
 UNIQUE(tenant_id,principal_id,recipient_id,task_id),
 FOREIGN KEY(tenant_id,principal_id,delivery_id)
  REFERENCES core.message_outbound(tenant_id,principal_id,delivery_id),
 CHECK(length(recipient_id) BETWEEN 1 AND 256),
 CHECK(length(message_id) BETWEEN 1 AND 256),
 CHECK(length(context_id) BETWEEN 1 AND 256)
);
ALTER TABLE core.external_message_bindings OWNER TO agentdb_owner;
REVOKE ALL ON core.external_message_bindings FROM PUBLIC;
GRANT SELECT ON core.external_message_bindings TO agentdb_api,agentdb_queue_api;
SELECT core.apply_forced_rls('core.external_message_bindings');
CREATE POLICY external_message_scope ON core.external_message_bindings
 USING(core.message_owner_visible(tenant_id,principal_id))
 WITH CHECK(core.message_owner_visible(tenant_id,principal_id));
CREATE TRIGGER external_message_immutable BEFORE UPDATE OR DELETE ON core.external_message_bindings
 FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
