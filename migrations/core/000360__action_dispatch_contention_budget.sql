-- Browser-backed action dispatches may wait behind a long invoice batch. Keep
-- provider attempts fenced by their fetched job while allowing lock deferrals
-- to outlive the prior three-claim budget. Reconciliation/review stay bounded
-- by their existing budgets.
CREATE OR REPLACE FUNCTION core.queue_action_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_targets jsonb; v_target jsonb; v_result jsonb:='[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  v_targets:=core.queue_action_transaction_targets_before_freeze_guard();
  FOR v_target IN SELECT value FROM jsonb_array_elements(v_targets) LOOP
    IF v_target->>'kind'='dispatch' THEN
      v_target:=jsonb_set(v_target,'{retryLimit}',to_jsonb(120));
      v_target:=jsonb_set(v_target,'{retryDelay}',to_jsonb(60));
    END IF;
    v_result:=v_result||jsonb_build_array(v_target);
  END LOOP;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_action_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_transaction_targets()
  TO agentdb_queue_api,agentdb_queue_coordinator;

INSERT INTO core.event_types(type_key,display_name)
VALUES('action.dispatch_deferred','Action dispatch waits for provider resource')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('action.dispatch_deferred',1,
  '{"version":1,"typeKey":"action.dispatch_deferred"}'::jsonb)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION core.queue_claim_action_delivery(
  p_tenant uuid,p_action uuid,p_kind text,p_version bigint,p_job uuid,p_retry integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb; v_busy boolean;
BEGIN
  PERFORM core.queue_require_recovery_active();
  -- Preserve live dispatches queued before this migration. Only the old
  -- two-attempt/60-second signature is upgraded, under the fetched job lock.
  IF p_kind='dispatch' THEN
    UPDATE pgboss.job j SET retry_limit=120
      FROM core.action_queue_jobs q JOIN core.actions a
        ON a.tenant_id=q.tenant_id AND a.action_id=q.action_id
      WHERE q.tenant_id=p_tenant AND q.action_id=p_action
        AND q.kind='dispatch' AND q.transition_version=p_version
        AND q.pgboss_job_id=p_job AND j.id=p_job AND j.name=q.queue_name
        AND j.state='active' AND j.retry_count=p_retry
        AND j.retry_limit=2 AND j.retry_delay=60
        AND a.lifecycle IN ('prepared','approved','retry_authorized');
  END IF;
  v_result:=core.queue_claim_action_delivery_before_freeze_guard(
    p_tenant,p_action,p_kind,p_version,p_job,p_retry);
  IF v_result->>'disposition'='defer' THEN
    SELECT EXISTS(
      SELECT 1 FROM core.actions a
      JOIN core.provider_account_resources r
        ON r.tenant_id=a.tenant_id AND r.provider=a.provider
        AND r.credential_account=a.credential_account
      JOIN core.provider_resource_ownership o ON o.resource_key=r.resource_key
      WHERE a.tenant_id=p_tenant AND a.action_id=p_action
    ) INTO v_busy;
    PERFORM core.append_event(p_tenant,gen_random_uuid(),'action.dispatch_deferred',
      jsonb_build_object('actionId',p_action,'kind',p_kind,
        'retryCount',p_retry,'reasonCode',
        CASE WHEN v_busy THEN 'provider_resource_busy' ELSE 'action_not_claimable' END),
      p_action,'subject',NULL,NULL,NULL,NULL);
  END IF;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer)
  TO agentdb_queue_coordinator;

