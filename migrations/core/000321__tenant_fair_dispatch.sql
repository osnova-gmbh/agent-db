-- Tenant-fair start order on the shared pg-boss queues.
--
-- Workers and pg-boss queues stay shared by all tenants; pg-boss tables and code are not
-- changed. AgentDB only chooses the public pg-boss send option `priority` for each job it
-- binds. pg-boss 12 fetches ready jobs ORDER BY priority DESC, created_on, id
-- (plans.fetchNextJob), and a fetched job is the job a worker claim starts.
--
-- A tenant's new job gets priority -c, where c counts that tenant's other unsettled jobs on
-- the same queue (bound work dispatches in lifecycle pending/published; actions waiting in
-- the lifecycle the queue serves). The k-th unsettled job of every tenant therefore sits at
-- priority -k or lower, so jobs start round-robin across tenants instead of in arrival
-- order. Invariant, for every tenant T, queue Q and m >= 0: at most m+1 of T's unsettled
-- jobs on Q have priority >= -m. Inserting at -c with c >= (T's unsettled jobs) keeps it,
-- settling only removes jobs, and pg-boss retries keep a job unsettled. Bound: a job bound
-- at priority -k starts after at most k+1 jobs of each other tenant that were waiting when
-- it was bound, plus jobs a tenant binds later only while that tenant has fewer than k
-- unsettled jobs. A light tenant's first job (k = 0) waits for at most one job of each
-- other tenant, however large their backlog. Concurrent binding transactions of one tenant
-- may each count the same c, which adds at most one job per concurrent transaction.
-- Counts stop at 10000, so priorities are never below -10000 and the bound holds for
-- k < 10000.

-- Unsettled bound work dispatches per tenant and queue.
CREATE INDEX queue_dispatches_tenant_unsettled_idx
  ON core.queue_dispatches (tenant_id, queue_name)
  WHERE lifecycle IN ('pending','published') AND pgboss_job_id IS NOT NULL;

-- Actions per tenant and lifecycle (the action count filters by a lifecycle array).
CREATE INDEX actions_tenant_lifecycle_idx ON core.actions (tenant_id, lifecycle);

-- Internal: no runtime role may call this directly.
CREATE FUNCTION core.queue_fair_work_priority(p_tenant uuid,p_queue text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT -count(*)::integer FROM (
    SELECT 1 FROM core.queue_dispatches d
      WHERE d.tenant_id=p_tenant AND d.queue_name=p_queue
        AND d.lifecycle IN ('pending','published') AND d.pgboss_job_id IS NOT NULL
      LIMIT 10000) unsettled;
$$;
ALTER FUNCTION core.queue_fair_work_priority(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fair_work_priority(uuid,text) FROM PUBLIC;

-- Priority for a dispatch tagged by this queue transaction and not yet bound.
CREATE FUNCTION core.queue_transaction_fair_priority(p_dispatch uuid) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid; v_tenant uuid; v_queue text;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','queue transaction'); END IF;
  SELECT tenant_id,queue_name INTO v_tenant,v_queue FROM core.queue_dispatches
    WHERE queue_transaction_nonce=v_nonce AND dispatch_id=p_dispatch
      AND pgboss_job_id IS NULL AND lifecycle IN ('pending','published');
  IF v_tenant IS NULL THEN PERFORM core.fail_closed('not_found','dispatch'); END IF;
  RETURN core.queue_fair_work_priority(v_tenant,v_queue);
END; $$;
ALTER FUNCTION core.queue_transaction_fair_priority(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_transaction_fair_priority(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_transaction_fair_priority(uuid)
  TO agentdb_queue_api,agentdb_queue_coordinator;

-- Priority for the caller tenant's admitted, not yet bound dispatch.
CREATE FUNCTION core.queue_admission_fair_priority(p_dispatch uuid) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_queue text;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT tenant_id,queue_name INTO v_tenant,v_queue FROM core.queue_dispatches
    WHERE tenant_id=core.current_tenant_id() AND dispatch_id=p_dispatch
      AND pgboss_job_id IS NULL AND lifecycle IN ('pending','published');
  IF v_tenant IS NULL THEN PERFORM core.fail_closed('not_found','dispatch'); END IF;
  RETURN core.queue_fair_work_priority(v_tenant,v_queue);
END; $$;
ALTER FUNCTION core.queue_admission_fair_priority(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_admission_fair_priority(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_admission_fair_priority(uuid) TO agentdb_queue_api;

-- Priority for an action transition tagged by this queue transaction and not yet bound.
-- Counts the tenant's other actions waiting in the lifecycle this queue serves; actions
-- without a bound job are counted too, which only lowers the priority.
CREATE FUNCTION core.queue_action_fair_priority(p_tenant uuid,p_action uuid,p_kind text,p_version bigint)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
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
  RETURN -v_count;
END; $$;
ALTER FUNCTION core.queue_action_fair_priority(uuid,uuid,text,bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_fair_priority(uuid,uuid,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_fair_priority(uuid,uuid,text,bigint)
  TO agentdb_queue_api,agentdb_queue_coordinator;
