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

-- Folded in before release so the schema head stays 226 (installed modules such as
-- Invoice 1.6.3 declare maxSchema 226):
-- Scheduled retention purge for every sender in the tenant, not only the delivery
-- principal running the purge. purge_message_retention removes only the caller's own
-- rows; delivery hosts run as configured delivery principals, so messages sent by any
-- other principal were never purged. Same expiry rules; the retention guard trigger
-- still admits only expired deletions by agentdb_owner.
-- Message rows are visible only to their owning principal under forced RLS, even
-- inside owner functions. These additional policies let only agentdb_owner (that is,
-- SECURITY DEFINER code) see and delete the current tenant's message rows, and only
-- while the purge below has set its transaction-local flag. API roles cannot assume
-- agentdb_owner; the retention guard trigger still admits only expired deletions.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['message_bindings','external_message_bindings','message_outbound'] LOOP
  EXECUTE format($p$CREATE POLICY %I ON core.%I FOR SELECT TO agentdb_owner USING (
   tenant_id=core.current_tenant_id() AND current_setting('agentdb.message_retention_purge',true)='on')$p$,
   t||'_retention_read',t);
  EXECUTE format($p$CREATE POLICY %I ON core.%I FOR DELETE TO agentdb_owner USING (
   tenant_id=core.current_tenant_id() AND current_setting('agentdb.message_retention_purge',true)='on')$p$,
   t||'_retention_purge',t);
 END LOOP;
END $$;

CREATE FUNCTION core.purge_tenant_message_retention(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer:=0; removed integer; t uuid:=core.current_tenant_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF p_limit<1 OR p_limit>1000 THEN PERFORM core.fail_closed('validation_failed','retention batch'); END IF;
 PERFORM set_config('agentdb.message_retention_purge','on',true);
 DELETE FROM core.external_message_bindings b USING (
  SELECT e.ctid FROM core.external_message_bindings e JOIN core.message_outbound d
   ON d.tenant_id=e.tenant_id AND d.principal_id=e.principal_id AND d.delivery_id=e.delivery_id
  WHERE e.tenant_id=t AND d.outcome<>'pending'
   AND d.retain_until<clock_timestamp()
   AND d.updated_at+(d.retain_until-d.created_at)<clock_timestamp() LIMIT p_limit
 ) expired WHERE b.ctid=expired.ctid;
 GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 DELETE FROM core.message_bindings b USING (
  SELECT m.ctid FROM core.message_bindings m JOIN core.runs r USING(tenant_id,run_id)
  WHERE m.tenant_id=t AND r.lifecycle IN('succeeded','failed','cancelled')
   AND m.retain_until<clock_timestamp()
   AND r.updated_at+(m.retain_until-m.created_at)<clock_timestamp() LIMIT p_limit
 ) expired WHERE b.ctid=expired.ctid;
 GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 DELETE FROM core.message_outbound d USING (
  SELECT o.ctid FROM core.message_outbound o WHERE o.tenant_id=t
   AND o.outcome<>'pending' AND o.retain_until<clock_timestamp()
   AND o.updated_at+(o.retain_until-o.created_at)<clock_timestamp()
   AND NOT EXISTS(SELECT 1 FROM core.external_message_bindings b WHERE b.tenant_id=o.tenant_id
    AND b.principal_id=o.principal_id AND b.delivery_id=o.delivery_id) LIMIT p_limit
 ) expired WHERE d.ctid=expired.ctid;
 GET DIAGNOSTICS removed=ROW_COUNT;
 PERFORM set_config('agentdb.message_retention_purge','',true);
 RETURN n+removed;
EXCEPTION WHEN OTHERS THEN
 PERFORM set_config('agentdb.message_retention_purge','',true);
 RAISE;
END; $$;
ALTER FUNCTION core.purge_tenant_message_retention(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.purge_tenant_message_retention(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.purge_tenant_message_retention(integer) TO agentdb_queue_api;
