-- Bind accepted obligations to their enrolled destination, across host replacement.
-- Legacy rows stay NULL and must never be silently rebound to current configuration.
ALTER TABLE core.message_outbound ADD COLUMN destination_id text
 CHECK(destination_id IS NULL OR destination_id ~ '^[a-f0-9]{64}$');
CREATE FUNCTION core.guard_message_destination() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.destination_id IS DISTINCT FROM OLD.destination_id THEN
  PERFORM core.fail_closed('idempotency_conflict','outbound destination immutable'); END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION core.guard_message_destination() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_message_destination() FROM PUBLIC;
CREATE TRIGGER message_destination BEFORE UPDATE ON core.message_outbound
 FOR EACH ROW EXECUTE FUNCTION core.guard_message_destination();
-- Old hosts cannot create new unpinned obligations during a rolling local upgrade.
CREATE OR REPLACE FUNCTION core.enqueue_message_delivery(t uuid,p uuid,d uuid,r text,m text,intent jsonb,
 hash bytea,q text,j uuid,expiry timestamptz,retention integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.fail_closed('validation_failed','outbound destination fingerprint required');
END; $$;
CREATE FUNCTION core.enqueue_message_delivery(t uuid,p uuid,d uuid,r text,m text,intent jsonb,
 hash bytea,q text,j uuid,expiry timestamptz,retention integer,destination text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF destination IS NULL OR destination !~ '^[a-f0-9]{64}$' THEN
  PERFORM core.fail_closed('validation_failed','outbound destination fingerprint required'); END IF;
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','outbound identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF q<>'agentdb.message.outbound.'||encode(sha256(convert_to(
  core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex') THEN
  PERFORM core.fail_closed('permission_denied','outbound queue route'); END IF;
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=j AND name=q AND data->>'deliveryId'=d::text) THEN
  PERFORM core.fail_closed('invalid_transition','outbound queue binding'); END IF;
 INSERT INTO core.message_outbound(tenant_id,principal_id,delivery_id,recipient_id,message_id,
  intent,intent_sha256,queue_name,job_id,expires_at,retain_until,destination_id)
 VALUES(t,p,d,r,m,intent,hash,q,j,expiry,clock_timestamp()+retention*interval '1 second',destination);
END; $$;

ALTER FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer,text) TO agentdb_queue_api;
