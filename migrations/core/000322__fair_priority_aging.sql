-- Aged tenant-fair priorities: an old job of a busy tenant can no longer starve.
--
-- 000321 gave a tenant's new job pg-boss priority -c, c = that tenant's other unsettled
-- jobs on the queue. pg-boss stores the priority once, at send. A job bound at -5000 while
-- its tenant had a large backlog kept -5000 forever, while every later job of any tenant,
-- including the same tenant's own jobs once its backlog had shrunk, was bound higher and
-- started first. Under sustained load such a job never started.
--
-- Now a job's priority is -(s + 60*c), where s is whole seconds since 2026-01-01 UTC at
-- bind and c is the same count as before (capped at 10000). Its k-th waiting job counts
-- as if bound k minutes later. pg-boss still fetches ORDER BY priority DESC, created_on,
-- id, unchanged.
-- - No starvation: a job bound at time t with count c has tag t + 60c. Every job bound
--   after t + 60c seconds has a larger tag and starts after it, so it waits only for jobs
--   bound before then, a finite number.
-- - Fair share: a tenant whose backlog is served at least once a minute keeps the 000321
--   round-robin order. Its k-th waiting job is overtaken by another tenant's new job only
--   after it has waited longer than 60k seconds, and then it ages ahead.
-- - A light tenant's first job (c = 0) has tag t and starts before every busy-tenant job
--   bound with count c > (t - that job's bind time)/60.
-- Tags grow by about 3.2e7 a year, so priorities stay within integer for decades; beyond
-- 2^31-1 the bind fails closed instead of wrapping. Jobs bound by 000321 (priorities
-- -10000..0) sort ahead of all aged jobs, so they drain first after the upgrade.

CREATE FUNCTION core.queue_fair_aged_priority(p_waiting integer) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tag bigint;
BEGIN
  v_tag := greatest(floor(extract(epoch FROM clock_timestamp()))::bigint - 1767225600, 0)
    + 60 * least(greatest(coalesce(p_waiting, 0), 0), 10000)::bigint;
  IF v_tag > 2147483647 THEN PERFORM core.fail_closed('validation_failed', 'queue priority'); END IF;
  RETURN -v_tag::integer;
END; $$;
ALTER FUNCTION core.queue_fair_aged_priority(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fair_aged_priority(integer) FROM PUBLIC;

-- 000321's count, aged. Internal: no runtime role may call this directly.
CREATE OR REPLACE FUNCTION core.queue_fair_work_priority(p_tenant uuid,p_queue text) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT core.queue_fair_aged_priority(count(*)::integer) FROM (
    SELECT 1 FROM core.queue_dispatches d
      WHERE d.tenant_id=p_tenant AND d.queue_name=p_queue
        AND d.lifecycle IN ('pending','published') AND d.pgboss_job_id IS NOT NULL
      LIMIT 10000) unsettled;
$$;

-- The callers keep their bodies; they only change volatility, as they now read the clock.
ALTER FUNCTION core.queue_transaction_fair_priority(uuid) VOLATILE;
ALTER FUNCTION core.queue_admission_fair_priority(uuid) VOLATILE;

-- 000321's body, with the waiting-action count aged.
CREATE OR REPLACE FUNCTION core.queue_action_fair_priority(p_tenant uuid,p_action uuid,p_kind text,p_version bigint)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid; v_found boolean; v_states text[]; v_count integer;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','action transaction'); END IF;
  SELECT true INTO v_found FROM core.action_queue_jobs
    WHERE tenant_id=p_tenant AND action_id=p_action AND kind=p_kind
      AND transition_version=p_version AND queue_transaction_nonce=v_nonce
      AND pgboss_job_id IS NULL;
  IF v_found IS NULL THEN PERFORM core.fail_closed('not_found','action transition'); END IF;
  v_states:=CASE p_kind
    WHEN 'dispatch' THEN ARRAY['prepared','approved','retry_authorized']
    WHEN 'reconcile' THEN ARRAY['reconciliation_required']
    ELSE ARRAY['awaiting_approval'] END;
  SELECT count(*)::integer INTO v_count FROM (
    SELECT 1 FROM core.actions a
      WHERE a.tenant_id=p_tenant AND a.action_id<>p_action AND a.lifecycle=ANY(v_states)
      LIMIT 10000) waiting;
  RETURN core.queue_fair_aged_priority(v_count);
END; $$;
