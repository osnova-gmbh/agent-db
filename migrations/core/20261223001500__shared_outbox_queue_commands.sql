-- The message host writes the shared outbox through commands, not table grants.
--
-- The message host runs on agentdb_queue_api, which may only read core.message_outbound
-- (20261218000800), so its shared outbox could not admit, claim, settle or reconcile a
-- delivery. Each statement the outbox runs is now a SECURITY DEFINER command owned by
-- agentdb_owner and executable only by agentdb_queue_api; the role gains no table grant.
-- The commands run under the caller's request settings, so row security still limits
-- them to the caller's tenant, or to every tenant for a platform-scoped delivery worker.
--
-- Admission checks what the final numbered batch admission checked (000340): the tenant
-- is the request's own (or the request is platform-scoped) and active, and each sender
-- holds messages.send and messages.read for exactly the recipient, under the grant row
-- locks of core.require_message_capability.

-- 000340 core.require_message_grants: the grant query of core.require_message_capability
-- for an explicit tenant and principal. Not executable by any runtime role.
CREATE FUNCTION core.require_message_grants(p_tenant uuid,p_principal uuid,p_recipient text,p_actions text[])
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text;
BEGIN
 IF p_actions IS NULL OR cardinality(p_actions)=0 THEN
  PERFORM core.fail_closed('permission_denied','message action'); END IF;
 FOREACH a IN ARRAY p_actions LOOP
  IF a IS NULL OR a NOT IN('send','read','cancel') THEN
   PERFORM core.fail_closed('permission_denied','message action'); END IF;
  PERFORM g.grant_id FROM core.principals x JOIN core.memberships m ON m.principal_id=x.principal_id
   JOIN core.capability_grants g ON g.principal_id=x.principal_id AND g.tenant_id=m.tenant_id
   WHERE x.principal_id=p_principal AND x.status='active' AND m.tenant_id=p_tenant AND m.revoked_at IS NULL
    AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
    AND g.capability='messages.'||a AND g.revoked_at IS NULL
    AND g.scope=jsonb_build_object('recipientId',p_recipient) FOR SHARE OF g,m,x;
  IF NOT FOUND THEN
   PERFORM core.fail_closed('permission_denied','message recipient');
  END IF;
 END LOOP;
END; $$;
ALTER FUNCTION core.require_message_grants(uuid,uuid,text,text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_message_grants(uuid,uuid,text,text[]) FROM PUBLIC;

-- The request may write the outbox: a tenant request for its own tenant, or a platform
-- request (the cross-tenant admission batch and delivery workers).
CREATE FUNCTION core.require_outbox_request(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF core.current_scope() IS NULL OR core.current_scope() NOT IN('tenant','platform')
  OR core.current_principal_id() IS NULL THEN
  PERFORM core.fail_closed('authentication_required','missing request context'); END IF;
 IF core.current_scope()='tenant' AND p_tenant IS DISTINCT FROM core.current_tenant_id() THEN
  PERFORM core.fail_closed('tenant_scope_violation','outbox tenant'); END IF;
END; $$;
ALTER FUNCTION core.require_outbox_request(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_outbox_request(uuid) FROM PUBLIC;

-- Every sender of an admission batch, replays included: the tenant is the request's own (or
-- the request is platform-scoped) and active, and the sender holds messages.send and
-- messages.read for the recipient.
CREATE FUNCTION core.outbox_require_senders(p_tenant uuid[],p_principal uuid[],p_recipient text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer:=cardinality(p_tenant); r record;
BEGIN
 IF n IS NULL OR n<1 OR n>256 OR cardinality(p_principal)<>n OR cardinality(p_recipient)<>n THEN
  PERFORM core.fail_closed('validation_failed','outbox batch'); END IF;
 FOR r IN SELECT DISTINCT t FROM unnest(p_tenant) AS u(t) LOOP
  PERFORM core.require_outbox_request(r.t);
  PERFORM core.require_active_tenant(r.t);
 END LOOP;
 FOR r IN SELECT DISTINCT t,p,rc FROM unnest(p_tenant,p_principal,p_recipient) AS u(t,p,rc)
   ORDER BY t,p,rc LOOP
  PERFORM core.require_message_grants(r.t,r.p,r.rc,ARRAY['send','read']);
 END LOOP;
END; $$;

-- Admission: inserts the batch's new pending deliveries; existing keys are left alone and
-- the caller reads them back as replays or conflicts.
CREATE FUNCTION core.outbox_admit_pending(p_tenant uuid[],p_principal uuid[],p_recipient text[],
 p_message text[],p_pin text[],p_intent jsonb[],p_sha bytea[],p_trace text[],
 p_expires timestamptz[],p_retain timestamptz[])
RETURNS TABLE(tenant_id uuid,principal_id uuid,recipient_id text,message_id text,delivery_id uuid,
 outcome text,receipt jsonb,traceparent text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
DECLARE n integer:=cardinality(p_tenant);
BEGIN
 IF n IS NULL OR n<1 OR n>256 OR cardinality(p_principal)<>n OR cardinality(p_recipient)<>n
  OR cardinality(p_message)<>n OR cardinality(p_pin)<>n OR cardinality(p_intent)<>n
  OR cardinality(p_sha)<>n OR cardinality(p_trace)<>n OR cardinality(p_expires)<>n
  OR cardinality(p_retain)<>n THEN
  PERFORM core.fail_closed('validation_failed','outbox batch'); END IF;
 PERFORM core.outbox_require_senders(p_tenant,p_principal,p_recipient);
 IF EXISTS(SELECT 1 FROM unnest(p_pin,p_trace,p_expires) AS u(pin,trace,expires)
   WHERE pin IS NULL OR pin !~ '^[a-f0-9]{64}$'
    OR (trace IS NOT NULL AND trace !~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$')
    OR expires IS NULL OR expires<=clock_timestamp()) THEN
  PERFORM core.fail_closed('validation_failed','outbox delivery'); END IF;
 RETURN QUERY
 INSERT INTO core.message_outbound AS m(partition_tier,tenant_id,principal_id,recipient_id,message_id,
  destination_pin,intent,intent_sha256,traceparent,outcome,expires_at,retain_until)
 SELECT 'hot',u.t,u.p,u.rc,u.msg,u.pin,u.intent,u.sha,u.trace,'pending',u.expires,u.retain
 FROM unnest(p_tenant,p_principal,p_recipient,p_message,p_pin,p_intent,p_sha,p_trace,p_expires,p_retain)
  AS u(t,p,rc,msg,pin,intent,sha,trace,expires,retain)
 ON CONFLICT DO NOTHING
 RETURNING m.tenant_id,m.principal_id,m.recipient_id,m.message_id,m.delivery_id,m.outcome,
  m.receipt,m.traceparent;
END; $$;

-- Claim: leases due pending deliveries, closing those that have expired.
CREATE FUNCTION core.outbox_claim(p_limit integer,p_worker text,p_lease double precision,
 p_tenant uuid,p_principal uuid)
RETURNS TABLE(tenant_id uuid,principal_id uuid,delivery_id uuid,recipient_id text,message_id text,
 destination_pin text,intent jsonb,receipt jsonb,traceparent text,outcome text,attempt_count integer,
 claimed_by text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
BEGIN
 PERFORM core.require_outbox_request(CASE WHEN core.current_scope()='tenant'
  THEN coalesce(p_tenant,core.current_tenant_id()) ELSE p_tenant END);
 IF p_limit IS NULL OR p_limit<1 OR p_limit>256 OR p_worker IS NULL
  OR length(p_worker) NOT BETWEEN 1 AND 256 OR p_lease IS NULL OR p_lease<=0 OR p_lease>86400 THEN
  PERFORM core.fail_closed('validation_failed','outbox claim'); END IF;
 RETURN QUERY
 WITH candidate AS (
  SELECT c.partition_tier,c.tenant_id,c.delivery_id FROM core.message_outbound c
  WHERE c.partition_tier='hot' AND c.outcome='pending' AND c.available_at<=clock_timestamp()
   AND (p_tenant IS NULL OR c.tenant_id=p_tenant) AND (p_principal IS NULL OR c.principal_id=p_principal)
  ORDER BY c.available_at ASC,c.created_at ASC,c.delivery_id ASC
  LIMIT p_limit FOR UPDATE SKIP LOCKED)
 UPDATE core.message_outbound m SET
  outcome=CASE WHEN m.expires_at<=clock_timestamp() THEN
   CASE WHEN m.attempt_count>0 THEN 'uncertain' ELSE 'expired' END ELSE 'claimed' END,
  claimed_by=CASE WHEN m.expires_at<=clock_timestamp() THEN NULL ELSE p_worker END,
  claimed_at=CASE WHEN m.expires_at<=clock_timestamp() THEN m.claimed_at ELSE clock_timestamp() END,
  lease_expires_at=CASE WHEN m.expires_at<=clock_timestamp() THEN NULL
   ELSE clock_timestamp()+make_interval(secs=>p_lease) END,
  attempt_count=CASE WHEN m.expires_at<=clock_timestamp() THEN m.attempt_count ELSE m.attempt_count+1 END
 FROM candidate c
 WHERE m.partition_tier=c.partition_tier AND m.tenant_id=c.tenant_id AND m.delivery_id=c.delivery_id
 RETURNING m.tenant_id,m.principal_id,m.delivery_id,m.recipient_id,m.message_id,m.destination_pin,
  m.intent,m.receipt,m.traceparent,m.outcome,m.attempt_count,m.claimed_by;
END; $$;

-- A claim whose destination the worker does not serve returns to pending after the delay.
CREATE FUNCTION core.outbox_release_unpinned(p_tenant uuid[],p_delivery uuid[],p_delay double precision)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 PERFORM core.require_outbox_request(CASE WHEN core.current_scope()='tenant'
  THEN core.current_tenant_id() END);
 IF cardinality(p_tenant) IS DISTINCT FROM cardinality(p_delivery) OR p_delay IS NULL OR p_delay<0 THEN
  PERFORM core.fail_closed('validation_failed','outbox release'); END IF;
 UPDATE core.message_outbound m SET outcome='pending',claimed_by=NULL,lease_expires_at=NULL,
  attempt_count=GREATEST(m.attempt_count-1,0),available_at=clock_timestamp()+make_interval(secs=>p_delay)
 FROM unnest(p_tenant,p_delivery) AS u(tenant_id,delivery_id)
 WHERE m.partition_tier='hot' AND m.tenant_id=u.tenant_id AND m.delivery_id=u.delivery_id
  AND m.outcome='claimed';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END; $$;

-- Settlement, fenced on the claim (outcome 'claimed', attempt count and worker).
CREATE FUNCTION core.outbox_settle(p_ord integer[],p_tenant uuid[],p_delivery uuid[],p_attempt integer[],
 p_claimed_by text[],p_outcome text[],p_receipt jsonb[],p_delay double precision)
RETURNS TABLE(ord integer,status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
DECLARE n integer:=cardinality(p_ord);
BEGIN
 PERFORM core.require_outbox_request(CASE WHEN core.current_scope()='tenant'
  THEN core.current_tenant_id() END);
 IF n IS NULL OR n<1 OR cardinality(p_tenant)<>n OR cardinality(p_delivery)<>n
  OR cardinality(p_attempt)<>n OR cardinality(p_claimed_by)<>n OR cardinality(p_outcome)<>n
  OR cardinality(p_receipt)<>n OR p_delay IS NULL OR p_delay<0
  OR EXISTS(SELECT 1 FROM unnest(p_outcome) AS o(v)
   WHERE v IS NULL OR v NOT IN('accepted','rejected','uncertain','retry','poll')) THEN
  PERFORM core.fail_closed('validation_failed','outbox settlement'); END IF;
 RETURN QUERY
 WITH input AS (
  SELECT * FROM unnest(p_ord,p_tenant,p_delivery,p_attempt,p_claimed_by,p_outcome,p_receipt)
   AS t(ord,tenant_id,delivery_id,attempt_count,claimed_by,target_outcome,receipt)),
 updated AS (
  UPDATE core.message_outbound m SET
   outcome=CASE WHEN i.target_outcome IN('retry','poll') THEN 'pending' ELSE i.target_outcome END,
   receipt=CASE WHEN i.receipt IS NOT NULL THEN i.receipt ELSE m.receipt END,
   claimed_by=NULL,lease_expires_at=NULL,
   available_at=CASE WHEN i.target_outcome IN('retry','poll')
    THEN clock_timestamp()+make_interval(secs=>p_delay) ELSE m.available_at END
  FROM input i
  WHERE m.partition_tier='hot' AND m.tenant_id=i.tenant_id AND m.delivery_id=i.delivery_id
   AND m.outcome='claimed' AND m.attempt_count=i.attempt_count
   AND (i.claimed_by IS NULL OR m.claimed_by=i.claimed_by)
  RETURNING m.tenant_id,m.delivery_id)
 SELECT i.ord,CASE WHEN u.delivery_id IS NOT NULL THEN i.target_outcome ELSE 'stale' END
 FROM input i LEFT JOIN updated u ON u.tenant_id=i.tenant_id AND u.delivery_id=i.delivery_id
 ORDER BY i.ord;
END; $$;

-- Lease recovery: expired claims return to pending, or close when expired or out of retries.
CREATE FUNCTION core.outbox_reconcile(p_limit integer,p_retry_limit integer,p_tenant uuid,p_principal uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 PERFORM core.require_outbox_request(CASE WHEN core.current_scope()='tenant'
  THEN coalesce(p_tenant,core.current_tenant_id()) ELSE p_tenant END);
 IF p_limit IS NULL OR p_limit<1 OR p_limit>1000 OR p_retry_limit IS NULL OR p_retry_limit<0 THEN
  PERFORM core.fail_closed('validation_failed','outbox reconcile'); END IF;
 WITH stale AS (
  SELECT s.partition_tier,s.tenant_id,s.delivery_id FROM core.message_outbound s
  WHERE s.partition_tier='hot' AND s.outcome='claimed' AND s.lease_expires_at<=clock_timestamp()
   AND (p_tenant IS NULL OR s.tenant_id=p_tenant) AND (p_principal IS NULL OR s.principal_id=p_principal)
  ORDER BY s.lease_expires_at ASC LIMIT p_limit FOR UPDATE SKIP LOCKED)
 UPDATE core.message_outbound m SET
  outcome=CASE WHEN m.expires_at<=clock_timestamp() OR m.attempt_count>p_retry_limit THEN
   CASE WHEN m.attempt_count>0 THEN 'uncertain' ELSE 'expired' END ELSE 'pending' END,
  claimed_by=NULL,lease_expires_at=NULL,
  available_at=CASE WHEN m.expires_at<=clock_timestamp() OR m.attempt_count>p_retry_limit
   THEN m.available_at ELSE clock_timestamp() END
 FROM stale s
 WHERE m.partition_tier=s.partition_tier AND m.tenant_id=s.tenant_id AND m.delivery_id=s.delivery_id;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END; $$;

DO $$ DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY[
   'outbox_require_senders(uuid[],uuid[],text[])',
   'outbox_admit_pending(uuid[],uuid[],text[],text[],text[],jsonb[],bytea[],text[],timestamptz[],timestamptz[])',
   'outbox_claim(integer,text,double precision,uuid,uuid)',
   'outbox_release_unpinned(uuid[],uuid[],double precision)',
   'outbox_settle(integer[],uuid[],uuid[],integer[],text[],text[],jsonb[],double precision)',
   'outbox_reconcile(integer,integer,uuid,uuid)'] LOOP
  EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner',f);
  EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC',f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_queue_api',f);
 END LOOP;
END $$;
