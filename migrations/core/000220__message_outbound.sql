-- Outbound obligations share pg-boss delivery ownership. They are not a scheduler.
CREATE TABLE core.message_outbound (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 delivery_id uuid NOT NULL, recipient_id text NOT NULL,
 message_id text NOT NULL, intent jsonb NOT NULL,
 intent_sha256 bytea NOT NULL CHECK(octet_length(intent_sha256)=32),
 queue_name text NOT NULL, job_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 retain_until timestamptz NOT NULL,
 outcome text NOT NULL DEFAULT 'pending' CHECK(outcome IN('pending','accepted','rejected','expired','uncertain')),
 receipt jsonb, attempted boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,principal_id,delivery_id),
 UNIQUE(tenant_id,principal_id,recipient_id,message_id),
 UNIQUE(job_id),
 CHECK(length(recipient_id) BETWEEN 1 AND 256 AND length(message_id) BETWEEN 1 AND 256),
 CHECK(jsonb_typeof(intent)='object' AND octet_length(intent::text)<=262144),
 CHECK(retain_until>=expires_at)
);
ALTER TABLE core.message_outbound OWNER TO agentdb_owner;
REVOKE ALL ON core.message_outbound FROM PUBLIC;
GRANT SELECT ON core.message_outbound TO agentdb_api,agentdb_queue_api;
SELECT core.apply_forced_rls('core.message_outbound');
CREATE POLICY message_outbound_scope ON core.message_outbound
 USING(core.message_owner_visible(tenant_id,principal_id))
 WITH CHECK(core.message_owner_visible(tenant_id,principal_id));
CREATE FUNCTION core.guard_message_outbound_intent() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.tenant_id<>OLD.tenant_id OR NEW.principal_id<>OLD.principal_id
  OR NEW.delivery_id<>OLD.delivery_id OR NEW.recipient_id<>OLD.recipient_id
  OR NEW.message_id<>OLD.message_id OR NEW.intent IS DISTINCT FROM OLD.intent
  OR NEW.intent_sha256<>OLD.intent_sha256 OR NEW.queue_name<>OLD.queue_name
  OR NEW.expires_at<>OLD.expires_at OR NEW.retain_until<>OLD.retain_until THEN
  PERFORM core.fail_closed('idempotency_conflict','outbound intent immutable'); END IF;
 IF OLD.outcome<>'pending' THEN
  PERFORM core.fail_closed('invalid_transition','outbound already settled'); END IF;
 NEW.updated_at:=clock_timestamp();
 RETURN NEW;
END; $$;
ALTER FUNCTION core.guard_message_outbound_intent() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_message_outbound_intent() FROM PUBLIC;
CREATE TRIGGER message_outbound_intent BEFORE UPDATE ON core.message_outbound
 FOR EACH ROW EXECUTE FUNCTION core.guard_message_outbound_intent();
