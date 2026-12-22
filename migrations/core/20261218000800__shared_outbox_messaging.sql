-- Baseline 8: shared outbox and messaging, without pg-boss. Message bindings, recipient
-- admission bindings, external message bindings and the hot/archive-partitioned
-- core.message_outbound with a partial pending index for cross-caller batch admission and
-- direct FOR UPDATE SKIP LOCKED claiming. The message host writes the outbox only through
-- the SECURITY DEFINER commands below; agentdb_queue_api holds no outbox table grant beyond
-- SELECT. Cleanup: a delivery that exhausts max_attempts is 'dead' (listed, redriven or
-- discarded by a tenant administrator or operator, each audited) and
-- core.sweep_outbox_retention deletes settled deliveries past their retention.

SET LOCAL check_function_bodies = off;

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
  FOREIGN KEY (tenant_id, processing_id) REFERENCES core.queue (tenant_id, item_id),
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
-- Message identities are retained for the retry horizon and the retention duration after the
-- native work last changed; only expired identities may be deleted, and only by owner code.
CREATE FUNCTION core.guard_message_binding_retention() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expired boolean:=false;
BEGIN
 IF TG_OP='DELETE' AND current_user='agentdb_owner' THEN
  SELECT r.lifecycle IN('succeeded','failed','cancelled')
   AND r.updated_at+(OLD.retain_until-OLD.created_at)<clock_timestamp()
   AND OLD.retain_until<clock_timestamp() INTO expired
   FROM core.runs r WHERE r.tenant_id=OLD.tenant_id AND r.run_id=OLD.run_id;
 END IF;
 IF expired IS NOT TRUE THEN PERFORM core.fail_closed('invalid_transition','message identity retained'); END IF;
 RETURN OLD;
END; $$;
ALTER FUNCTION core.guard_message_binding_retention() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_message_binding_retention() FROM PUBLIC;
CREATE TRIGGER message_bindings_immutable BEFORE UPDATE OR DELETE ON core.message_bindings
  FOR EACH ROW EXECUTE FUNCTION core.guard_message_binding_retention();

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
  max_attempts integer NOT NULL DEFAULT 5,
  dead_reason text,
  dead_at timestamptz,
  discarded_at timestamptz,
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
    outcome IN ('pending', 'claimed', 'accepted', 'rejected', 'expired', 'uncertain', 'cancelled', 'dead')
  ),
  CONSTRAINT message_outbound_max_attempts_check CHECK (max_attempts BETWEEN 1 AND 100),
  CONSTRAINT message_outbound_dead_check CHECK (
    (outcome = 'dead') = (dead_at IS NOT NULL AND dead_reason IS NOT NULL)
    AND (discarded_at IS NULL OR outcome = 'dead')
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

-- Dead deliveries awaiting an operator (list, redrive, discard).
CREATE INDEX message_outbound_hot_dead_idx
  ON core.message_outbound_hot (tenant_id, dead_at)
  WHERE outcome = 'dead';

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

-- Outbox commands ---------------------------------------------------------------------

-- core.require_message_grants: the grant query of core.require_message_capability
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
    AND g.scope=jsonb_build_object('recipientId',p_recipient) FOR KEY SHARE OF g,m,x;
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

-- Settlement, fenced on the claim (outcome 'claimed', attempt count and worker). A retry of a
-- delivery that has used max_attempts moves it to 'dead' instead of back to pending.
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
   outcome=CASE WHEN i.target_outcome='retry' AND m.attempt_count>=m.max_attempts THEN 'dead'
    WHEN i.target_outcome IN('retry','poll') THEN 'pending' ELSE i.target_outcome END,
   dead_reason=CASE WHEN i.target_outcome='retry' AND m.attempt_count>=m.max_attempts
    THEN 'attempts_exhausted' ELSE NULL END,
   dead_at=CASE WHEN i.target_outcome='retry' AND m.attempt_count>=m.max_attempts
    THEN clock_timestamp() ELSE NULL END,
   receipt=CASE WHEN i.receipt IS NOT NULL THEN i.receipt ELSE m.receipt END,
   claimed_by=NULL,lease_expires_at=NULL,
   available_at=CASE WHEN i.target_outcome IN('retry','poll')
    THEN clock_timestamp()+make_interval(secs=>p_delay) ELSE m.available_at END
  FROM input i
  WHERE m.partition_tier='hot' AND m.tenant_id=i.tenant_id AND m.delivery_id=i.delivery_id
   AND m.outcome='claimed' AND m.attempt_count=i.attempt_count
   AND (i.claimed_by IS NULL OR m.claimed_by=i.claimed_by)
  RETURNING m.tenant_id,m.delivery_id,m.outcome)
 SELECT i.ord,CASE WHEN u.delivery_id IS NULL THEN 'stale' WHEN u.outcome='dead' THEN 'dead'
  ELSE i.target_outcome END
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


-- Dead letter: list, redrive, discard ---------------------------------------------------------

-- A tenant administrator of the tenant, or an active platform administrator (operator).
CREATE FUNCTION core.require_outbox_admin(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_outbox_request(p_tenant);
 IF core.current_scope()='platform' THEN
  PERFORM 1 FROM core.principals WHERE principal_id=core.current_principal_id()
   AND kind='platform_admin' AND status='active';
 ELSE
  PERFORM 1 FROM core.memberships WHERE tenant_id=p_tenant AND principal_id=core.current_principal_id()
   AND role_name='tenant_admin' AND revoked_at IS NULL AND valid_from<=clock_timestamp()
   AND (valid_until IS NULL OR valid_until>clock_timestamp());
 END IF;
 IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','outbox administrator'); END IF;
END; $$;
ALTER FUNCTION core.require_outbox_admin(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_outbox_admin(uuid) FROM PUBLIC;

CREATE FUNCTION core.outbox_list_dead(p_tenant uuid,p_limit integer)
RETURNS TABLE(tenant_id uuid,delivery_id uuid,principal_id uuid,recipient_id text,message_id text,
 attempt_count integer,dead_reason text,dead_at timestamptz,receipt jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
#variable_conflict use_column
BEGIN
 PERFORM core.require_outbox_admin(p_tenant);
 IF p_limit IS NULL OR p_limit<1 OR p_limit>1000 THEN
  PERFORM core.fail_closed('validation_failed','outbox dead list'); END IF;
 RETURN QUERY
 SELECT m.tenant_id,m.delivery_id,m.principal_id,m.recipient_id,m.message_id,m.attempt_count,
  m.dead_reason,m.dead_at,m.receipt
 FROM core.message_outbound m
 WHERE m.partition_tier='hot' AND m.tenant_id=p_tenant AND m.outcome='dead' AND m.discarded_at IS NULL
 ORDER BY m.dead_at ASC,m.delivery_id ASC LIMIT p_limit;
END; $$;

-- Redrive: a reason is required; the delivery returns to pending with a fresh attempt budget.
CREATE FUNCTION core.outbox_redrive(p_tenant uuid,p_delivery uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d core.message_outbound;
BEGIN
 PERFORM core.require_outbox_admin(p_tenant);
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 1024 THEN
  PERFORM core.fail_closed('validation_failed','redrive reason'); END IF;
 UPDATE core.message_outbound m SET outcome='pending',attempt_count=0,dead_reason=NULL,dead_at=NULL,
  claimed_by=NULL,lease_expires_at=NULL,available_at=clock_timestamp()
 WHERE m.partition_tier='hot' AND m.tenant_id=p_tenant AND m.delivery_id=p_delivery
  AND m.outcome='dead' AND m.discarded_at IS NULL RETURNING * INTO d;
 IF d.delivery_id IS NULL THEN PERFORM core.fail_closed('not_found','dead delivery'); END IF;
 PERFORM core.record_message_event(p_tenant,'message.outbox_redriven',
  jsonb_build_object('deliveryId',p_delivery,'reason',btrim(p_reason)),NULL,
  'outbox-redrive:'||p_delivery::text||':'||gen_random_uuid()::text);
END; $$;

-- Discard: closes a dead delivery for good; the retention sweep removes it later.
CREATE FUNCTION core.outbox_discard(p_tenant uuid,p_delivery uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d core.message_outbound;
BEGIN
 PERFORM core.require_outbox_admin(p_tenant);
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 1024 THEN
  PERFORM core.fail_closed('validation_failed','discard reason'); END IF;
 UPDATE core.message_outbound m SET discarded_at=clock_timestamp()
 WHERE m.partition_tier='hot' AND m.tenant_id=p_tenant AND m.delivery_id=p_delivery
  AND m.outcome='dead' AND m.discarded_at IS NULL RETURNING * INTO d;
 IF d.delivery_id IS NULL THEN PERFORM core.fail_closed('not_found','dead delivery'); END IF;
 PERFORM core.record_message_event(p_tenant,'message.outbox_discarded',
  jsonb_build_object('deliveryId',p_delivery,'reason',btrim(p_reason)),NULL,
  'outbox-discard:'||p_delivery::text);
END; $$;

-- Retention sweep (coordinator maintenance, platform scope) ---------------------------------
--
-- Hot/archive split: settled deliveries older than p_hot_window move from the hot partition
-- (small, dedupe-indexed) to the archive partition; archived deliveries are deleted once
-- their retention has passed (retain_until, measured from the last change), together with
-- their external-message bindings. Discarded dead deliveries are deleted p_dead_window after
-- the discard. Undiscarded dead deliveries and pending or claimed ones are never touched.
-- Each step works in small FOR UPDATE SKIP LOCKED batches, so coordinators can run side by side.
CREATE FUNCTION core.sweep_outbox_retention(p_limit integer DEFAULT 500,
 p_hot_window interval DEFAULT interval '1 day',p_dead_window interval DEFAULT interval '7 days')
RETURNS TABLE(archived integer,deleted integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a integer; d integer; ids uuid[]; tenants uuid[];
BEGIN
 PERFORM core.require_scope('platform');
 IF p_limit IS NULL OR p_limit<1 OR p_limit>5000 OR p_hot_window IS NULL OR p_hot_window<interval '0'
  OR p_dead_window IS NULL OR p_dead_window<interval '0' THEN
  PERFORM core.fail_closed('validation_failed','outbox retention'); END IF;
 WITH moving AS (
  SELECT o.partition_tier,o.tenant_id,o.delivery_id FROM core.message_outbound o
  WHERE o.partition_tier='hot' AND o.outcome IN('accepted','rejected','expired','uncertain','cancelled')
   AND o.updated_at<clock_timestamp()-p_hot_window
  ORDER BY o.updated_at ASC LIMIT p_limit FOR UPDATE SKIP LOCKED)
 UPDATE core.message_outbound m SET partition_tier='archive'
 FROM moving v WHERE m.partition_tier=v.partition_tier AND m.tenant_id=v.tenant_id
  AND m.delivery_id=v.delivery_id;
 GET DIAGNOSTICS a=ROW_COUNT;
 SELECT array_agg(x.delivery_id),array_agg(x.tenant_id) INTO ids,tenants FROM (
  SELECT o.delivery_id,o.tenant_id FROM core.message_outbound o
  WHERE (o.partition_tier='archive' AND o.outcome IN('accepted','rejected','expired','uncertain','cancelled')
    AND o.retain_until<clock_timestamp()
    AND o.updated_at+(o.retain_until-o.created_at)<clock_timestamp())
   OR (o.outcome='dead' AND o.discarded_at IS NOT NULL
    AND o.discarded_at<clock_timestamp()-p_dead_window)
  ORDER BY o.updated_at ASC LIMIT p_limit FOR UPDATE SKIP LOCKED) x;
 IF ids IS NULL THEN RETURN QUERY SELECT a,0; RETURN; END IF;
 DELETE FROM core.external_message_bindings b USING unnest(tenants,ids) AS u(t,i)
  WHERE b.tenant_id=u.t AND b.delivery_id=u.i;
 DELETE FROM core.message_outbound o USING unnest(tenants,ids) AS u(t,i)
  WHERE o.tenant_id=u.t AND o.delivery_id=u.i;
 GET DIAGNOSTICS d=ROW_COUNT;
 RETURN QUERY SELECT a,d;
END; $$;

DO $$ DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY[
   'outbox_require_senders(uuid[],uuid[],text[])',
   'outbox_admit_pending(uuid[],uuid[],text[],text[],text[],jsonb[],bytea[],text[],timestamptz[],timestamptz[])',
   'outbox_claim(integer,text,double precision,uuid,uuid)',
   'outbox_release_unpinned(uuid[],uuid[],double precision)',
   'outbox_settle(integer[],uuid[],uuid[],integer[],text[],text[],jsonb[],double precision)',
   'outbox_reconcile(integer,integer,uuid,uuid)',
   'outbox_list_dead(uuid,integer)',
   'outbox_redrive(uuid,uuid,text)',
   'outbox_discard(uuid,uuid,text)'] LOOP
  EXECUTE format('ALTER FUNCTION core.%s OWNER TO agentdb_owner',f);
  EXECUTE format('REVOKE ALL ON FUNCTION core.%s FROM PUBLIC',f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION core.%s TO agentdb_queue_api',f);
 END LOOP;
END $$;
ALTER FUNCTION core.sweep_outbox_retention(integer,interval,interval) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.sweep_outbox_retention(integer,interval,interval) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.sweep_outbox_retention(integer,interval,interval)
  TO agentdb_coordinator,agentdb_queue_api;

-- Messaging host commands -----------------------------------------------------------------

-- One audit event of a message command (000014 append_event on the tenant audit stream).
CREATE FUNCTION core.record_message_event(p_tenant uuid,p_type text,p_payload jsonb,p_run uuid,p_key text)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_event uuid:=gen_random_uuid(); v_payload jsonb:=COALESCE(p_payload,'{}'::jsonb);
BEGIN
 IF core.current_principal_id() IS NULL THEN
  PERFORM core.fail_closed('authentication_required','missing request context'); END IF;
 INSERT INTO core.events(tenant_id,event_id,event_type,run_id,actor_principal_id,request_id,
  source_identity,payload,payload_sha256)
 VALUES(p_tenant,v_event,p_type,p_run,core.current_principal_id(),
  NULLIF(current_setting('agentdb.request_id',true),''),p_key,v_payload,
  sha256(convert_to(v_payload::text,'UTF8')));
 RETURN v_event;
END; $$;
ALTER FUNCTION core.record_message_event(uuid,text,jsonb,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_message_event(uuid,text,jsonb,uuid,text) FROM PUBLIC;

-- Recipient admission bindings: recipient authority is configured by a platform grant
-- administrator. Registration grants no settings, financial or native execution permissions.
CREATE TABLE core.message_recipients (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 recipient_id text NOT NULL CHECK(length(recipient_id) BETWEEN 1 AND 256),
 installation_id uuid NOT NULL,
 admission_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 admission_command text NOT NULL CHECK(admission_command IN('queries.accept','processing.admit')),
 active boolean NOT NULL,
 PRIMARY KEY(tenant_id,recipient_id),
 FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id)
);
ALTER TABLE core.message_recipients OWNER TO agentdb_owner;
REVOKE ALL ON core.message_recipients FROM PUBLIC;
SELECT core.apply_forced_rls('core.message_recipients');
CREATE POLICY recipient_owner ON core.message_recipients USING(current_user='agentdb_owner');

CREATE FUNCTION core.register_message_recipient(p_tenant uuid,p_recipient text,p_installation uuid,
 p_principal uuid,p_command text,p_active boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 PERFORM core.resolve_grant_target(p_tenant,p_principal,NULL);
 INSERT INTO core.message_recipients VALUES(p_tenant,p_recipient,p_installation,p_principal,p_command,p_active)
 ON CONFLICT(tenant_id,recipient_id) DO UPDATE SET installation_id=EXCLUDED.installation_id,
  admission_principal_id=EXCLUDED.admission_principal_id,admission_command=EXCLUDED.admission_command,active=EXCLUDED.active;
END; $$;
ALTER FUNCTION core.register_message_recipient(uuid,text,uuid,uuid,text,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.register_message_recipient(uuid,text,uuid,uuid,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.register_message_recipient(uuid,text,uuid,uuid,text,boolean) TO agentdb_api;

CREATE FUNCTION core.message_admission_principal(p_recipient text,p_installation uuid,p_command text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result uuid;
BEGIN
 PERFORM core.require_message_capability(p_recipient,'send');
 PERFORM core.require_message_capability(p_recipient,'read');
 SELECT admission_principal_id INTO result FROM core.message_recipients
  WHERE tenant_id=core.current_tenant_id() AND recipient_id=p_recipient AND active
   AND installation_id=p_installation AND admission_command=p_command;
 IF result IS NULL THEN PERFORM core.fail_closed('permission_denied','recipient admission binding'); END IF;
 RETURN result;
END; $$;
ALTER FUNCTION core.message_admission_principal(text,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_admission_principal(text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_admission_principal(text,uuid,text) TO agentdb_api,agentdb_queue_api;

CREATE FUNCTION core.record_message_admission(p_recipient text,p_message text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b core.message_bindings;
BEGIN
 SELECT * INTO b FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND recipient_id=p_recipient AND message_id=p_message;
 IF b.run_id IS NULL THEN PERFORM core.fail_closed('not_found','message binding'); END IF;
 PERFORM core.record_message_event(b.tenant_id,'message.accepted',
  jsonb_build_object('recipientId',b.recipient_id,'messageId',b.message_id,
   'callerPrincipalId',b.principal_id,'admissionPrincipalId',b.admission_principal_id,'runId',b.run_id),
  b.run_id,'message:'||encode(sha256(convert_to(
   jsonb_build_array(b.principal_id,b.recipient_id,b.message_id)::text,'UTF8')),'hex'));
END; $$;
ALTER FUNCTION core.record_message_admission(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_message_admission(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_message_admission(text,text) TO agentdb_api,agentdb_queue_api;

-- Native admission binding with the admitting trace context (000229) -----------------------

CREATE FUNCTION core.bind_message(t uuid,p uuid,r text,m text,h bytea,task uuid,ctx text,
 run uuid,processing uuid,installation uuid,expiry timestamptz,retention integer,admitter uuid,
 trace text)
RETURNS core.message_bindings LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.message_bindings;
BEGIN
 IF trace IS NOT NULL AND trace !~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$' THEN
  PERFORM core.fail_closed('validation_failed','message trace context'); END IF;
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','message identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF NOT EXISTS(SELECT 1 FROM core.message_recipients WHERE tenant_id=t AND recipient_id=r
  AND installation_id=installation AND admission_principal_id=admitter AND active) THEN
  PERFORM core.fail_closed('permission_denied','message admission binding'); END IF;
 IF NOT EXISTS(SELECT 1 FROM core.runs n WHERE n.tenant_id=t AND n.run_id=run
   AND n.installation_id=installation) OR NOT core.run_permitted(t,admitter,run,'run.read') THEN
  PERFORM core.fail_closed('permission_denied','native message work'); END IF;
 IF task<>run AND NOT EXISTS(SELECT 1 FROM core.message_bindings b WHERE b.tenant_id=t
  AND b.principal_id=p AND b.recipient_id=r AND b.task_id=task AND b.context_id=ctx) THEN
  PERFORM core.fail_closed('permission_denied','message continuation binding'); END IF;
 INSERT INTO core.message_bindings(tenant_id,principal_id,recipient_id,message_id,intent_sha256,
  task_id,context_id,run_id,processing_id,installation_id,expires_at,retain_until,admission_principal_id,
  traceparent)
 VALUES(t,p,r,m,h,task,ctx,run,processing,installation,expiry,
  clock_timestamp()+retention*interval '1 second',admitter,trace) RETURNING * INTO result;
 RETURN result;
END; $$;
ALTER FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid,text) TO agentdb_queue_api;

CREATE FUNCTION core.message_pending_count(r text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n bigint;
BEGIN
 PERFORM core.require_message_capability(r,'send');
 SELECT count(*) INTO n FROM core.message_bindings m JOIN core.runs run USING(tenant_id,run_id)
 WHERE m.tenant_id=core.current_tenant_id() AND m.principal_id=core.current_principal_id()
  AND m.recipient_id=r AND run.lifecycle IN('queued','running','waiting');
 RETURN n;
END; $$;
CREATE FUNCTION core.message_task_version(r text,t uuid) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n bigint;
BEGIN
 PERFORM core.require_message_capability(r,'read');
 SELECT coalesce(sum(run.version),1) INTO n FROM core.runs run JOIN
  (SELECT DISTINCT tenant_id,run_id FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
   AND principal_id=core.current_principal_id() AND recipient_id=r AND task_id=t) m USING(tenant_id,run_id);
 RETURN n;
END; $$;
ALTER FUNCTION core.message_pending_count(text) OWNER TO agentdb_owner;
ALTER FUNCTION core.message_task_version(text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_pending_count(text),core.message_task_version(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_pending_count(text),core.message_task_version(text,uuid) TO agentdb_queue_api;

-- Cancellation audit (000225) -----------------------------------------------------------------

CREATE FUNCTION core.record_message_cancellation(r text,t uuid,m text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b core.message_bindings;
BEGIN
 PERFORM core.require_message_capability(r,'cancel');
 SELECT * INTO b FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND recipient_id=r AND task_id=t
  ORDER BY created_at DESC LIMIT 1;
 IF b.run_id IS NULL THEN PERFORM core.fail_closed('not_found','message binding'); END IF;
 PERFORM core.record_message_event(b.tenant_id,'message.cancel_requested',
  jsonb_build_object('recipientId',r,'taskId',t,'callerPrincipalId',b.principal_id,
   'admissionPrincipalId',b.admission_principal_id,'runId',b.run_id),
  b.run_id,'message-cancel:'||encode(sha256(convert_to(
   jsonb_build_array(b.principal_id,r,t,m)::text,'UTF8')),'hex'));
END; $$;
ALTER FUNCTION core.record_message_cancellation(text,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_message_cancellation(text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_message_cancellation(text,uuid,text) TO agentdb_queue_api;

-- Tenant-wide retention purge (000228) --------------------------------------------------------

-- Same expiry rules as the final definition for every sender in the tenant; the retention
-- guard still admits only expired deletions by agentdb_owner.
CREATE FUNCTION core.purge_tenant_message_retention(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer:=0; removed integer; t uuid:=core.current_tenant_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF p_limit<1 OR p_limit>1000 THEN PERFORM core.fail_closed('validation_failed','retention batch'); END IF;
 DELETE FROM core.external_message_bindings b USING (
  SELECT e.tenant_id,e.provider,e.external_message_id FROM core.external_message_bindings e
   JOIN core.message_outbound d
   ON d.tenant_id=e.tenant_id AND d.principal_id=e.principal_id AND d.delivery_id=e.delivery_id
  WHERE e.tenant_id=t AND d.outcome NOT IN('pending','claimed','dead')
   AND d.retain_until<clock_timestamp()
   AND d.updated_at+(d.retain_until-d.created_at)<clock_timestamp() LIMIT p_limit
 ) expired WHERE b.tenant_id=expired.tenant_id AND b.provider=expired.provider
  AND b.external_message_id=expired.external_message_id;
 GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 DELETE FROM core.message_bindings b USING (
  SELECT m.tenant_id,m.principal_id,m.recipient_id,m.message_id FROM core.message_bindings m
   JOIN core.runs r USING(tenant_id,run_id)
  WHERE m.tenant_id=t AND r.lifecycle IN('succeeded','failed','cancelled')
   AND m.retain_until<clock_timestamp()
   AND r.updated_at+(m.retain_until-m.created_at)<clock_timestamp() LIMIT p_limit
 ) expired WHERE b.tenant_id=expired.tenant_id AND b.principal_id=expired.principal_id
  AND b.recipient_id=expired.recipient_id AND b.message_id=expired.message_id;
 GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 DELETE FROM core.message_outbound d USING (
  SELECT o.partition_tier,o.tenant_id,o.delivery_id FROM core.message_outbound o WHERE o.tenant_id=t
   AND o.outcome NOT IN('pending','claimed','dead') AND o.retain_until<clock_timestamp()
   AND o.updated_at+(o.retain_until-o.created_at)<clock_timestamp()
   AND NOT EXISTS(SELECT 1 FROM core.external_message_bindings b WHERE b.tenant_id=o.tenant_id
    AND b.principal_id=o.principal_id AND b.delivery_id=o.delivery_id) LIMIT p_limit
 ) expired WHERE d.partition_tier=expired.partition_tier AND d.tenant_id=expired.tenant_id
  AND d.delivery_id=expired.delivery_id;
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN n+removed;
END; $$;
ALTER FUNCTION core.purge_tenant_message_retention(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.purge_tenant_message_retention(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.purge_tenant_message_retention(integer) TO agentdb_queue_api;


-- The message host acts as the recipient's admission principal inside its own request
-- transaction through core.switch_request_principal; that function's owner file grants
-- it EXECUTE to agentdb_queue_api (it is defined after this file).

-- Native run status for the message host (000027 cmd_get_run, granted to the queue API role
-- by 000224). The API's own run reads query core.runs directly, which the queue API role
-- may not read; message projections and cancellation read the admitted run through this
-- command as the admission principal.
CREATE FUNCTION core.cmd_get_run(p_run_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_row core.runs%ROWTYPE;
BEGIN
 PERFORM core.require_scope('tenant');
 v_tenant:=core.require_run_permission(p_run_id,'run.read');
 SELECT * INTO v_row FROM core.runs WHERE tenant_id=v_tenant AND run_id=p_run_id;
 IF v_row.run_id IS NULL THEN PERFORM core.fail_closed('not_found','run'); END IF;
 RETURN jsonb_build_object('runId',v_row.run_id,'lifecycle',v_row.lifecycle,'version',v_row.version,
  'installationId',v_row.installation_id,'versionId',v_row.version_id);
END; $$;
ALTER FUNCTION core.cmd_get_run(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_run(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_run(uuid) TO agentdb_api, agentdb_queue_api;
