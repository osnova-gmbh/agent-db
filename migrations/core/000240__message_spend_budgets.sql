-- Cost control for addressed messages. Budgets belong to a caller (tenant, principal) or to
-- a whole tenant and cover a UTC day or month in the currency of the installation's
-- model.spend.v1 policy. A native admission reserves its run's admission cap from
-- core.run_model_spend (migration 190) against every applicable budget in the admission
-- transaction; a caller without a budget can spend nothing. When the run ends the
-- reservation is replaced by the run's settled and still-unresolved spend, so uncertain
-- spend stays held until migration 190's reconciliation resolves it. A spike inside a
-- budget's window suspends the caller until a platform administrator lifts it.
-- Amounts reuse migration 190's numeric(24,12) decimal rules. AgentDB records and limits
-- spend; it does not invoice or bill.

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
ALTER TABLE core.message_spend_budgets OWNER TO agentdb_owner;
REVOKE ALL ON core.message_spend_budgets FROM PUBLIC;
GRANT SELECT ON core.message_spend_budgets TO agentdb_api, agentdb_queue_api;
SELECT core.apply_forced_rls('core.message_spend_budgets');
CREATE POLICY tenant_scope ON core.message_spend_budgets
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner');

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
ALTER TABLE core.message_spend_reservations OWNER TO agentdb_owner;
REVOKE ALL ON core.message_spend_reservations FROM PUBLIC;
GRANT SELECT ON core.message_spend_reservations TO agentdb_api, agentdb_queue_api;
SELECT core.apply_forced_rls('core.message_spend_reservations');
CREATE POLICY tenant_scope ON core.message_spend_reservations
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner');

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
ALTER TABLE core.message_spend_suspensions OWNER TO agentdb_owner;
REVOKE ALL ON core.message_spend_suspensions FROM PUBLIC;
GRANT SELECT ON core.message_spend_suspensions TO agentdb_api, agentdb_queue_api;
SELECT core.apply_forced_rls('core.message_spend_suspensions');
CREATE POLICY tenant_scope ON core.message_spend_suspensions
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner');

INSERT INTO core.event_types(type_key,display_name) VALUES
  ('message.budget_changed','Message spend budget changed'),
  ('message.caller_suspended','Message caller suspended for a spend spike'),
  ('message.suspension_lifted','Message caller suspension lifted');
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES
  ('message.budget_changed',1,'{}'),
  ('message.caller_suspended',1,'{}'),
  ('message.suspension_lifted',1,'{}');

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
 PERFORM core.append_event(tenant,gen_random_uuid(),'message.budget_changed',
  jsonb_build_object('budgetId',result.budget_id,'principalId',result.principal_id,'period',result.period,
   'currency',result.currency,'amount',result.amount::text,'spikeAmount',result.spike_amount::text,
   'spikeWindowSeconds',result.spike_window_seconds,'revision',result.revision),
  NULL,'subject',core.tenant_audit_stream_id(tenant),
  'message-budget:'||result.budget_id::text||':'||result.revision::text,NULL,NULL);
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
  PERFORM core.append_event(tenant,gen_random_uuid(),'message.caller_suspended',
   jsonb_build_object('suspensionId',created.suspension_id,'principalId',caller,'budgetId',p_budget),
   NULL,'subject',core.tenant_audit_stream_id(tenant),
   'message-suspension:'||created.suspension_id::text,NULL,NULL);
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
 PERFORM core.append_event(p_tenant,gen_random_uuid(),'message.suspension_lifted',
  jsonb_build_object('suspensionId',lifted.suspension_id,'principalId',p_principal,'reason',p_reason),
  NULL,'subject',core.tenant_audit_stream_id(p_tenant),
  'message-suspension-lift:'||lifted.suspension_id::text,NULL,NULL);
 RETURN jsonb_build_object('suspensionId',lifted.suspension_id,'liftedAt',lifted.lifted_at);
END; $$;
ALTER FUNCTION core.lift_message_spend_suspension(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lift_message_spend_suspension(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lift_message_spend_suspension(uuid,uuid,text) TO agentdb_api;

-- Settlement: when a reserved run ends, and again when one of its calls is reconciled,
-- the reservation becomes the run's settled plus still-unresolved spend. Recomputing is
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

-- budget_exhausted and caller_suspended join the published error codes; only the OpenAPI
-- document changes (the SDK and Python client are unchanged), so publish its new digest.
UPDATE core.component_versions
  SET version='68d1159f94f7f0c8cf38362177b37072a7cf856ba95bfbfcbd01b8fad1f74daa',
      recorded_at=clock_timestamp() WHERE component='openapi';
