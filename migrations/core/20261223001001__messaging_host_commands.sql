-- Restores the SQL commands the native message host still calls (accept answered 500:
-- function core.message_pending_count does not exist). Ported from the final pre-baseline
-- definitions (000027, 000222, 000223, 000224, 000225, 000228, 000229, 000240, 000293,
-- 000300, 000310) onto the timestamp baseline:
--   * recipient authority is core.require_message_capability (20261222000100); a recipient
--     is bound to its admitting installation and principal in core.message_recipients,
--     registered only by a platform grant administrator;
--   * the baseline's message tables are tenant-visible under forced RLS (they were visible
--     to their owning principal only), so every command below keeps the explicit tenant and
--     principal predicates of its final definition, and the tenant-wide retention purge
--     needs no owner-only purge policies;
--   * the native work of a message is reachable by its admission principal when that
--     principal may read the run (core.run_permitted: input submitter or an active
--     run.read grant) instead of an explicit run_access_grants row;
--   * runs have no 'accepted' lifecycle; a pending native message is queued, running or
--     waiting;
--   * shared-outbox deliveries add the in-flight 'claimed' outcome, which retention keeps
--     like 'pending';
--   * audit events are flat core.events rows (no tenant audit stream or object links): the
--     run is recorded in run_id and the final definitions' event idempotency key in the
--     unique source_identity;
--   * message spend reserves against core.run_model_spend (20261220000600) and settles from
--     core.model_spend_balance.

-- Message identities are retained for the retry horizon and the retention duration after
-- the native work last changed; only expired identities may be deleted, and only by owner
-- code, except that the coordinator's tenant purge deletes every row of its deleting tenant
-- (000310 guard_message_binding_retention, message_bindings branch; it replaces the
-- baseline's immutable-row guard, which admits the same purge deletes).
CREATE FUNCTION core.guard_message_binding_retention() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expired boolean:=false;
BEGIN
 IF TG_OP='DELETE' AND current_user='agentdb_owner' THEN
  IF core.tenant_purge_allows(OLD.tenant_id) THEN RETURN OLD; END IF;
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
DROP TRIGGER message_bindings_immutable ON core.message_bindings;
CREATE TRIGGER message_bindings_immutable BEFORE UPDATE OR DELETE ON core.message_bindings
 FOR EACH ROW EXECUTE FUNCTION core.guard_message_binding_retention();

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

-- Recipient admission bindings (000223) ----------------------------------------------------

-- Recipient authority is configured by the platform grant administrator. Registration
-- grants no settings, financial or native execution permissions.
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

-- Backlog and task version reads (000224) ---------------------------------------------------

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
  WHERE e.tenant_id=t AND d.outcome NOT IN('pending','claimed')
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
   AND o.outcome NOT IN('pending','claimed') AND o.retain_until<clock_timestamp()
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

-- Message spend budgets (000240, 000293) ------------------------------------------------------

-- Budgets belong to a caller (tenant, principal) or to a whole tenant and cover a UTC day or
-- month in the currency of the installation's model spend. A native admission reserves its
-- run's admission cap against every applicable budget; a caller without a budget can spend
-- nothing. When the run ends the reservation becomes the run's settled and still-unresolved
-- spend. A spike inside a budget's window suspends the caller until a platform
-- administrator lifts it. AgentDB records and limits spend; it does not invoice or bill.
CREATE TABLE core.message_spend_budgets (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  budget_id uuid NOT NULL,
  principal_id uuid,
  period text NOT NULL CHECK (period IN ('day','month')),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount numeric(24,12) NOT NULL CHECK (amount >= 0),
  spike_amount numeric(24,12) CHECK (spike_amount IS NULL OR spike_amount > 0),
  spike_window_seconds integer CHECK (spike_window_seconds IS NULL OR spike_window_seconds BETWEEN 60 AND 2678400),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, budget_id),
  CHECK ((spike_amount IS NULL) = (spike_window_seconds IS NULL))
);
CREATE UNIQUE INDEX message_spend_budgets_scope ON core.message_spend_budgets
  (tenant_id, COALESCE(principal_id, '00000000-0000-0000-0000-000000000000'::uuid), period);

CREATE TABLE core.message_spend_reservations (
  tenant_id uuid NOT NULL,
  run_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  reserved numeric(24,12) NOT NULL CHECK (reserved >= 0),
  settled numeric(36,12) CHECK (settled IS NULL OR settled >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  PRIMARY KEY (tenant_id, run_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.run_model_spend(tenant_id, run_id)
);
CREATE INDEX message_spend_reservations_caller ON core.message_spend_reservations
  (tenant_id, principal_id, created_at);

CREATE TABLE core.message_spend_suspensions (
  tenant_id uuid NOT NULL,
  suspension_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  budget_id uuid NOT NULL,
  suspended_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lifted_at timestamptz,
  lifted_by uuid,
  lift_reason text CHECK (lift_reason IS NULL OR length(lift_reason) BETWEEN 1 AND 500),
  PRIMARY KEY (tenant_id, suspension_id),
  CHECK ((lifted_at IS NULL) = (lifted_by IS NULL) AND (lifted_at IS NULL) = (lift_reason IS NULL))
);
CREATE UNIQUE INDEX message_spend_suspensions_active ON core.message_spend_suspensions
  (tenant_id, principal_id) WHERE lifted_at IS NULL;

-- Only owner code writes; the API and the message host read their tenant's rows (the host
-- exports spend metrics under agentdb_queue_api).
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['message_spend_budgets','message_spend_reservations','message_spend_suspensions'] LOOP
  EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t);
  EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT ON core.%I TO agentdb_api, agentdb_queue_api',t);
  PERFORM core.apply_forced_rls('core.'||t);
  EXECUTE format($p$CREATE POLICY tenant_scope ON core.%I
   USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
   WITH CHECK (current_user = 'agentdb_owner')$p$,t);
 END LOOP;
END $$;

-- The coordinator's tenant purge reads and deletes the purged tenant's rows of every tenant
-- table (20261223000100).
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['message_recipients','message_spend_budgets','message_spend_reservations',
   'message_spend_suspensions'] LOOP
  EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR SELECT TO agentdb_owner'
   ' USING (tenant_id = (SELECT core.tenant_purge_target()))',
   core.tenant_purge_policy_name(t,'read'),t);
  EXECUTE format('CREATE POLICY %I ON core.%I AS PERMISSIVE FOR DELETE TO agentdb_owner'
   ' USING (tenant_id = (SELECT core.tenant_purge_target()))',
   core.tenant_purge_policy_name(t,'delete'),t);
 END LOOP;
END $$;

-- Start of the UTC period that contains the current database time, and its end.
CREATE FUNCTION core.message_spend_period(p_period text, OUT period_start timestamptz, OUT period_end timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT date_trunc(p_period, clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
        (date_trunc(p_period, clock_timestamp() AT TIME ZONE 'UTC') + ('1 '||p_period)::interval) AT TIME ZONE 'UTC';
$$;
ALTER FUNCTION core.message_spend_period(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_spend_period(text) FROM PUBLIC;

-- Spend counted against budgets: the settled amount when the run has ended, else its cap.
CREATE FUNCTION core.message_spend_used(p_tenant uuid, p_principal uuid, p_since timestamptz)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE(sum(COALESCE(r.settled, r.reserved)), 0)::numeric
   FROM core.message_spend_reservations r
  WHERE r.tenant_id = p_tenant AND (p_principal IS NULL OR r.principal_id = p_principal)
    AND r.created_at >= p_since;
$$;
ALTER FUNCTION core.message_spend_used(uuid,uuid,timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_spend_used(uuid,uuid,timestamptz) FROM PUBLIC;

-- Governed budget change by a tenant administrator; every change is an audit event.
CREATE FUNCTION core.put_message_spend_budget(p_principal uuid, p_period text, p_currency text,
 p_amount text, p_spike_amount text, p_spike_window_seconds integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid := core.current_tenant_id(); actor uuid := core.current_principal_id();
  result core.message_spend_budgets; decimal_re text := '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$';
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(tenant);
 IF NOT EXISTS (SELECT 1 FROM core.memberships m WHERE m.tenant_id = tenant AND m.principal_id = actor
   AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
   AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
  PERFORM core.fail_closed('permission_denied','tenant administrator required'); END IF;
 IF p_period IS NULL OR p_period NOT IN ('day','month') OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$'
   OR p_amount IS NULL OR p_amount !~ decimal_re
   OR (p_spike_amount IS NULL) <> (p_spike_window_seconds IS NULL)
   OR (p_spike_amount IS NOT NULL AND (p_spike_amount !~ decimal_re OR p_spike_amount::numeric = 0))
   OR (p_spike_window_seconds IS NOT NULL AND p_spike_window_seconds NOT BETWEEN 60 AND 2678400) THEN
  PERFORM core.fail_closed('validation_failed','message spend budget'); END IF;
 IF p_principal IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.memberships m WHERE m.tenant_id = tenant
   AND m.principal_id = p_principal AND m.revoked_at IS NULL) THEN
  PERFORM core.fail_closed('not_found','budget principal'); END IF;
 SELECT * INTO result FROM core.message_spend_budgets WHERE tenant_id = tenant
  AND principal_id IS NOT DISTINCT FROM p_principal AND period = p_period FOR UPDATE;
 IF result.budget_id IS NULL THEN
  INSERT INTO core.message_spend_budgets(tenant_id,budget_id,principal_id,period,currency,amount,
   spike_amount,spike_window_seconds,updated_by)
  VALUES(tenant,gen_random_uuid(),p_principal,p_period,p_currency,p_amount::numeric,
   p_spike_amount::numeric,p_spike_window_seconds,actor) RETURNING * INTO result;
 ELSE
  UPDATE core.message_spend_budgets SET currency=p_currency, amount=p_amount::numeric,
   spike_amount=p_spike_amount::numeric, spike_window_seconds=p_spike_window_seconds,
   revision=revision+1, updated_by=actor, updated_at=clock_timestamp()
  WHERE tenant_id=tenant AND budget_id=result.budget_id RETURNING * INTO result;
 END IF;
 PERFORM core.record_message_event(tenant,'message.budget_changed',
  jsonb_build_object('budgetId',result.budget_id,'principalId',result.principal_id,'period',result.period,
   'currency',result.currency,'amount',result.amount::text,'spikeAmount',result.spike_amount::text,
   'spikeWindowSeconds',result.spike_window_seconds,'revision',result.revision),
  NULL,'message-budget:'||result.budget_id::text||':'||result.revision::text);
 RETURN jsonb_build_object('budgetId',result.budget_id,'principalId',result.principal_id,
  'period',result.period,'currency',result.currency,'amount',result.amount::text,
  'spikeAmount',result.spike_amount::text,'spikeWindowSeconds',result.spike_window_seconds,
  'revision',result.revision);
END; $$;
ALTER FUNCTION core.put_message_spend_budget(uuid,text,text,text,text,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.put_message_spend_budget(uuid,text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.put_message_spend_budget(uuid,text,text,text,text,integer) TO agentdb_api, agentdb_queue_api;

-- Reserve a native run's admission cap for the calling principal. Returns the decision; the
-- caller fails the admission transaction on a refusal, so no binding or job remains.
CREATE FUNCTION core.reserve_message_spend(p_run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid := core.current_tenant_id(); caller uuid := core.current_principal_id();
  spend core.run_model_spend; budget core.message_spend_budgets; window_used numeric;
  bounds record; used numeric; found_budget boolean := false; retry_after integer := 0;
BEGIN
 PERFORM core.require_scope('tenant');
 SELECT * INTO spend FROM core.run_model_spend WHERE tenant_id = tenant AND run_id = p_run;
 IF spend.run_id IS NULL THEN PERFORM core.fail_closed('not_found','run model spend'); END IF;
 IF EXISTS (SELECT 1 FROM core.message_spend_reservations WHERE tenant_id = tenant AND run_id = p_run) THEN
  RETURN jsonb_build_object('outcome','reserved','replay',true); END IF;
 IF EXISTS (SELECT 1 FROM core.message_spend_suspensions WHERE tenant_id = tenant
   AND principal_id = caller AND lifted_at IS NULL) THEN
  RETURN jsonb_build_object('outcome','caller_suspended'); END IF;
 -- Lock every applicable budget in a stable order so racing admissions serialize.
 FOR budget IN SELECT * FROM core.message_spend_budgets WHERE tenant_id = tenant
   AND (principal_id = caller OR principal_id IS NULL) ORDER BY budget_id FOR UPDATE LOOP
  found_budget := true;
  IF spend.currency IS NOT NULL AND spend.currency <> budget.currency THEN
   PERFORM core.fail_closed('validation_failed','budget currency differs from model spend policy'); END IF;
  IF budget.spike_amount IS NOT NULL THEN
   window_used := core.message_spend_used(tenant, caller,
     clock_timestamp() - budget.spike_window_seconds * interval '1 second');
   IF window_used + spend.cap > budget.spike_amount THEN
    RETURN jsonb_build_object('outcome','caller_suspended','suspend',true,'budgetId',budget.budget_id);
   END IF;
  END IF;
  bounds := core.message_spend_period(budget.period);
  used := core.message_spend_used(tenant, budget.principal_id, bounds.period_start);
  IF used + spend.cap > budget.amount THEN
   retry_after := GREATEST(retry_after, GREATEST(1, ceil(extract(epoch FROM bounds.period_end - clock_timestamp()))::integer));
  END IF;
 END LOOP;
 IF NOT found_budget THEN
  RETURN jsonb_build_object('outcome','budget_exhausted','retryAfterSeconds',
   GREATEST(1, ceil(extract(epoch FROM (core.message_spend_period('day')).period_end - clock_timestamp()))::integer));
 END IF;
 IF retry_after > 0 THEN
  RETURN jsonb_build_object('outcome','budget_exhausted','retryAfterSeconds',retry_after); END IF;
 INSERT INTO core.message_spend_reservations(tenant_id,run_id,principal_id,currency,reserved)
 VALUES(tenant,p_run,caller,spend.currency,spend.cap);
 RETURN jsonb_build_object('outcome','reserved','reserved',spend.cap::text,'currency',spend.currency);
END; $$;
ALTER FUNCTION core.reserve_message_spend(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reserve_message_spend(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.reserve_message_spend(uuid) TO agentdb_queue_api;

-- Recorded in its own transaction after the refused admission rolled back.
CREATE FUNCTION core.record_message_spend_suspension(p_budget uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid := core.current_tenant_id(); caller uuid := core.current_principal_id();
  budget core.message_spend_budgets; created core.message_spend_suspensions;
BEGIN
 PERFORM core.require_scope('tenant');
 SELECT * INTO budget FROM core.message_spend_budgets WHERE tenant_id = tenant AND budget_id = p_budget
  AND (principal_id = caller OR principal_id IS NULL) AND spike_amount IS NOT NULL;
 IF budget.budget_id IS NULL THEN PERFORM core.fail_closed('not_found','spike budget'); END IF;
 INSERT INTO core.message_spend_suspensions(tenant_id,suspension_id,principal_id,budget_id)
 VALUES(tenant,gen_random_uuid(),caller,p_budget)
 ON CONFLICT (tenant_id, principal_id) WHERE lifted_at IS NULL DO NOTHING
 RETURNING * INTO created;
 IF created.suspension_id IS NOT NULL THEN
  PERFORM core.record_message_event(tenant,'message.caller_suspended',
   jsonb_build_object('suspensionId',created.suspension_id,'principalId',caller,'budgetId',p_budget),
   NULL,'message-suspension:'||created.suspension_id::text);
 END IF;
 RETURN jsonb_build_object('suspended',true,'suspensionId',created.suspension_id);
END; $$;
ALTER FUNCTION core.record_message_spend_suspension(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_message_spend_suspension(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_message_spend_suspension(uuid) TO agentdb_queue_api;

-- Lifting needs a platform administrator and a reason; both are recorded.
CREATE FUNCTION core.lift_message_spend_suspension(p_tenant uuid, p_principal uuid, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE lifted core.message_spend_suspensions;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN
  PERFORM core.fail_closed('validation_failed','lift reason'); END IF;
 UPDATE core.message_spend_suspensions SET lifted_at = clock_timestamp(),
  lifted_by = core.current_principal_id(), lift_reason = p_reason
 WHERE tenant_id = p_tenant AND principal_id = p_principal AND lifted_at IS NULL RETURNING * INTO lifted;
 IF lifted.suspension_id IS NULL THEN PERFORM core.fail_closed('not_found','active suspension'); END IF;
 PERFORM core.record_message_event(p_tenant,'message.suspension_lifted',
  jsonb_build_object('suspensionId',lifted.suspension_id,'principalId',p_principal,'reason',p_reason),
  NULL,'message-suspension-lift:'||lifted.suspension_id::text);
 RETURN jsonb_build_object('suspensionId',lifted.suspension_id,'liftedAt',lifted.lifted_at);
END; $$;
ALTER FUNCTION core.lift_message_spend_suspension(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lift_message_spend_suspension(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lift_message_spend_suspension(uuid,uuid,text) TO agentdb_api;

-- Settlement: when a reserved run ends, and again when one of its calls is reconciled, the
-- reservation becomes the run's settled plus still-unresolved spend. Recomputing is
-- idempotent, so settling twice changes nothing.
CREATE FUNCTION core.settle_message_spend(p_tenant uuid, p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE balance jsonb;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM core.message_spend_reservations WHERE tenant_id = p_tenant AND run_id = p_run)
  THEN RETURN; END IF;
 IF NOT EXISTS (SELECT 1 FROM core.runs WHERE tenant_id = p_tenant AND run_id = p_run
   AND lifecycle IN ('succeeded','failed','cancelled')) THEN RETURN; END IF;
 balance := core.model_spend_balance(p_tenant, p_run);
 UPDATE core.message_spend_reservations
    SET settled = LEAST(reserved, (balance->>'spent')::numeric + (balance->>'outstanding')::numeric),
        settled_at = COALESCE(settled_at, clock_timestamp())
  WHERE tenant_id = p_tenant AND run_id = p_run;
END; $$;
ALTER FUNCTION core.settle_message_spend(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.settle_message_spend(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.settle_message_spend_on_run() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.settle_message_spend(NEW.tenant_id, NEW.run_id);
 RETURN NULL;
END; $$;
ALTER FUNCTION core.settle_message_spend_on_run() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.settle_message_spend_on_run() FROM PUBLIC;
CREATE TRIGGER message_spend_settle_run AFTER UPDATE OF lifecycle ON core.runs
 FOR EACH ROW WHEN (NEW.lifecycle IN ('succeeded','failed','cancelled') AND OLD.lifecycle IS DISTINCT FROM NEW.lifecycle)
 EXECUTE FUNCTION core.settle_message_spend_on_run();
CREATE TRIGGER message_spend_settle_resolution AFTER INSERT ON core.model_call_resolutions
 FOR EACH ROW EXECUTE FUNCTION core.settle_message_spend_on_run();

-- The message host acts as the recipient's admission principal inside its own request
-- transaction (000300 granted the switch to the queue API role).
GRANT EXECUTE ON FUNCTION core.switch_request_principal(uuid) TO agentdb_queue_api;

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
