-- Baseline 8: Shared outbox messaging without pg-boss dependency:
-- message bindings, external message bindings, and hot/archive-partitioned
-- core.message_outbound with a partial pending index for cross-caller batch
-- admission and direct FOR UPDATE SKIP LOCKED claiming.

CREATE TABLE core.message_bindings (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  recipient_id text NOT NULL,
  message_id text NOT NULL,
  intent_sha256 bytea NOT NULL,
  task_id uuid NOT NULL,
  context_id text NOT NULL,
  run_id uuid NOT NULL,
  processing_id uuid,
  installation_id uuid NOT NULL,
  admission_principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  traceparent text,
  expires_at timestamptz NOT NULL,
  retain_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, principal_id, recipient_id, message_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id),
  FOREIGN KEY (tenant_id, processing_id) REFERENCES core.processing_items (tenant_id, processing_id),
  FOREIGN KEY (tenant_id, installation_id) REFERENCES core.agent_installations (tenant_id, installation_id),
  CONSTRAINT message_bindings_recipient_check CHECK (char_length(recipient_id) BETWEEN 1 AND 256),
  CONSTRAINT message_bindings_message_id_check CHECK (char_length(message_id) BETWEEN 1 AND 256),
  CONSTRAINT message_bindings_context_id_check CHECK (char_length(context_id) BETWEEN 1 AND 256),
  CONSTRAINT message_bindings_sha256_check CHECK (octet_length(intent_sha256) = 32),
  CONSTRAINT message_bindings_retain_check CHECK (retain_until >= expires_at)
);
CREATE INDEX message_bindings_task_idx
  ON core.message_bindings (tenant_id, principal_id, recipient_id, task_id, created_at);
ALTER TABLE core.message_bindings OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.message_bindings FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.message_bindings TO agentdb_api, agentdb_coordinator;
GRANT SELECT ON TABLE core.message_bindings TO agentdb_queue_api;
SELECT core.apply_forced_rls('core.message_bindings');
CREATE POLICY message_bindings_isolation ON core.message_bindings
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
CREATE TRIGGER message_bindings_immutable
  BEFORE UPDATE OR DELETE ON core.message_bindings
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE TABLE core.external_message_bindings (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  provider text NOT NULL,
  external_message_id text NOT NULL,
  recipient_id text NOT NULL,
  message_id text NOT NULL,
  delivery_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, provider, external_message_id),
  CONSTRAINT external_message_bindings_provider_check
    CHECK (provider = lower(btrim(provider)) AND char_length(provider) BETWEEN 1 AND 64),
  CONSTRAINT external_message_bindings_external_id_check
    CHECK (char_length(btrim(external_message_id)) BETWEEN 1 AND 256),
  CONSTRAINT external_message_bindings_recipient_check
    CHECK (char_length(recipient_id) BETWEEN 1 AND 256),
  CONSTRAINT external_message_bindings_message_id_check
    CHECK (char_length(message_id) BETWEEN 1 AND 256)
);
CREATE INDEX external_message_bindings_delivery_idx
  ON core.external_message_bindings (tenant_id, delivery_id);
ALTER TABLE core.external_message_bindings OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.external_message_bindings FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.external_message_bindings TO agentdb_api, agentdb_coordinator;
GRANT SELECT ON TABLE core.external_message_bindings TO agentdb_queue_api;
SELECT core.apply_forced_rls('core.external_message_bindings');
CREATE POLICY external_message_bindings_isolation ON core.external_message_bindings
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Hot/archive-partitioned shared outbox for direct FOR UPDATE SKIP LOCKED claiming.
CREATE TABLE core.message_outbound (
  partition_tier text NOT NULL DEFAULT 'hot',
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  delivery_id uuid NOT NULL DEFAULT gen_random_uuid(),
  recipient_id text NOT NULL,
  message_id text NOT NULL,
  destination_pin text,
  intent jsonb NOT NULL,
  intent_sha256 bytea NOT NULL,
  traceparent text,
  outcome text NOT NULL DEFAULT 'pending',
  claimed_by text,
  claimed_at timestamptz,
  lease_expires_at timestamptz,
  attempt_count integer NOT NULL DEFAULT 0,
  receipt jsonb,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  retain_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (partition_tier, tenant_id, delivery_id),
  CONSTRAINT message_outbound_partition_tier_check CHECK (partition_tier IN ('hot', 'archive')),
  CONSTRAINT message_outbound_recipient_check CHECK (char_length(recipient_id) BETWEEN 1 AND 256),
  CONSTRAINT message_outbound_message_id_check CHECK (char_length(message_id) BETWEEN 1 AND 256),
  CONSTRAINT message_outbound_intent_check
    CHECK (jsonb_typeof(intent) = 'object' AND octet_length(intent::text) <= 262144),
  CONSTRAINT message_outbound_sha256_check CHECK (octet_length(intent_sha256) = 32),
  CONSTRAINT message_outbound_outcome_check CHECK (
    outcome IN ('pending', 'claimed', 'accepted', 'rejected', 'expired', 'uncertain', 'cancelled')
  ),
  CONSTRAINT message_outbound_attempt_count_check CHECK (attempt_count >= 0),
  CONSTRAINT message_outbound_receipt_check CHECK (receipt IS NULL OR jsonb_typeof(receipt) = 'object'),
  CONSTRAINT message_outbound_retain_check CHECK (retain_until >= expires_at)
) PARTITION BY LIST (partition_tier);

CREATE TABLE core.message_outbound_hot
  PARTITION OF core.message_outbound
  FOR VALUES IN ('hot');

CREATE TABLE core.message_outbound_archive
  PARTITION OF core.message_outbound
  FOR VALUES IN ('archive');

-- Deduplication on the active hot outbox.
CREATE UNIQUE INDEX message_outbound_hot_dedupe_uidx
  ON core.message_outbound_hot (tenant_id, principal_id, recipient_id, message_id);

-- Partial pending index supporting cross-caller batch admission and direct
-- FOR UPDATE SKIP LOCKED worker claiming with zero pg-boss overhead.
CREATE INDEX message_outbound_hot_pending_idx
  ON core.message_outbound_hot (available_at ASC, created_at ASC, delivery_id)
  WHERE outcome = 'pending';

CREATE INDEX message_outbound_hot_lease_idx
  ON core.message_outbound_hot (lease_expires_at)
  WHERE outcome = 'claimed';

CREATE INDEX message_outbound_archive_retain_idx
  ON core.message_outbound_archive (tenant_id, retain_until);

ALTER TABLE core.message_outbound OWNER TO agentdb_owner;
ALTER TABLE core.message_outbound_hot OWNER TO agentdb_owner;
ALTER TABLE core.message_outbound_archive OWNER TO agentdb_owner;

REVOKE ALL ON TABLE core.message_outbound FROM PUBLIC;
REVOKE ALL ON TABLE core.message_outbound_hot FROM PUBLIC;
REVOKE ALL ON TABLE core.message_outbound_archive FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON TABLE core.message_outbound TO agentdb_api, agentdb_coordinator;
GRANT SELECT ON TABLE core.message_outbound TO agentdb_queue_api;

SELECT core.apply_forced_rls('core.message_outbound');
CREATE POLICY message_outbound_isolation ON core.message_outbound
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Preserve immutable outbound intent fields across claim and settlement updates.
CREATE FUNCTION core.guard_message_outbound_intent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.tenant_id <> OLD.tenant_id
     OR NEW.principal_id <> OLD.principal_id
     OR NEW.delivery_id <> OLD.delivery_id
     OR NEW.recipient_id <> OLD.recipient_id
     OR NEW.message_id <> OLD.message_id
     OR NEW.intent IS DISTINCT FROM OLD.intent
     OR NEW.intent_sha256 <> OLD.intent_sha256 THEN
    PERFORM core.fail_closed('idempotency_conflict', 'outbound intent is immutable');
  END IF;
  IF OLD.outcome IN ('accepted', 'rejected', 'expired', 'cancelled')
     AND NEW.outcome IS DISTINCT FROM OLD.outcome THEN
    PERFORM core.fail_closed('invalid_transition', 'outbound delivery already settled');
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.guard_message_outbound_intent() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_message_outbound_intent() FROM PUBLIC;

CREATE TRIGGER message_outbound_intent_guard
  BEFORE UPDATE ON core.message_outbound
  FOR EACH ROW EXECUTE FUNCTION core.guard_message_outbound_intent();
