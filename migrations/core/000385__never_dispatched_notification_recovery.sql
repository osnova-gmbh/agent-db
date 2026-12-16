-- Preserve the public recovery freeze, administrator, version and replay fences.
-- An exhausted dispatch job is completed by the queue when it projects review.
-- Its immutable binding plus zero retained attempts proves no provider call was made.
-- Existing attempted/uncertain/financial actions retain status-only reconciliation.
CREATE OR REPLACE FUNCTION core.cmd_transition_action_before_recovery_fence(
  p_action uuid,p_version bigint,p_lifecycle text,p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_action core.actions%ROWTYPE; v_replay jsonb; v_result jsonb;
  v_resource text; v_exhausted_job uuid;
BEGIN
  IF p_lifecycle IN ('approved','rejected') THEN
    PERFORM core.require_scope('tenant');
    IF NOT EXISTS(SELECT 1 FROM core.principals p
      JOIN core.memberships m ON m.principal_id=p.principal_id
        AND m.tenant_id=v_tenant
      JOIN core.capability_grants g ON g.principal_id=p.principal_id
        AND g.tenant_id=v_tenant
      WHERE p.principal_id=v_actor AND p.status='active'
        AND m.revoked_at IS NULL AND m.valid_from<=core.now()
        AND (m.valid_until IS NULL OR m.valid_until>core.now())
        AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability='action.approve') THEN
      PERFORM core.fail_closed('permission_denied','action approver');
    END IF;
  END IF;
  IF p_lifecycle='reconciliation_required' THEN
    PERFORM core.require_scope('tenant');
    SELECT * INTO v_action FROM core.actions
      WHERE tenant_id=v_tenant AND action_id=p_action;
    IF v_action.lifecycle='review_required' THEN
      IF NOT EXISTS(SELECT 1 FROM core.memberships m
        WHERE m.tenant_id=v_tenant AND m.principal_id=v_actor
          AND m.role_name='tenant_admin' AND m.revoked_at IS NULL
          AND m.valid_from<=core.now()
          AND (m.valid_until IS NULL OR m.valid_until>core.now())) THEN
        PERFORM core.fail_closed('permission_denied','tenant administrator required');
      END IF;
      v_replay:=core.claim_idempotency(v_tenant,v_actor,'actions.transition',p_key,p_hash);
      IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
      SELECT * INTO v_action FROM core.actions
        WHERE tenant_id=v_tenant AND action_id=p_action FOR UPDATE;
      IF v_action.lifecycle<>'review_required'
        OR v_action.version IS DISTINCT FROM p_version THEN
        PERFORM core.fail_closed('version_conflict','review resolution'); END IF;
      -- A zero-attempt notification has no possible provider side effect. This
      -- exception never applies to financial actions or any prior dispatch/lookup.
      IF v_action.provider='microsoft-teams' AND v_action.operation='notification.send'
        AND v_action.review_reason='queue_defer_exhausted'
        AND NOT EXISTS(SELECT 1 FROM core.action_attempts
          WHERE tenant_id=v_tenant AND action_id=p_action) THEN
        PERFORM core.require_active_tenant(v_tenant);
        IF NOT core.notification_operation_allowed(v_tenant,v_action.principal_id,
            v_action.provider,v_action.credential_account,v_action.operation)
          OR NOT core.notification_source_allowed(v_tenant,v_action.principal_id,
            v_action.input_attachments)
          OR NOT EXISTS(SELECT 1 FROM core.principals
            WHERE principal_id=v_action.principal_id AND status='active') THEN
          PERFORM core.fail_closed('permission_denied','notification authority');
        END IF;
        SELECT resource_key INTO v_resource FROM core.provider_account_resources
          WHERE tenant_id=v_tenant AND provider=v_action.provider
            AND credential_account=v_action.credential_account;
        -- The same resource lock is acquired after the action lock by dispatch.
        IF v_resource IS NOT NULL THEN
          PERFORM pg_advisory_xact_lock(hashtextextended(v_resource,2));
        END IF;
        SELECT q.pgboss_job_id INTO v_exhausted_job
          FROM core.action_queue_jobs q JOIN pgboss.job j
            ON j.id=q.pgboss_job_id AND j.name=q.queue_name
          WHERE q.tenant_id=v_tenant AND q.action_id=p_action AND q.kind='dispatch'
            AND q.transition_version=p_version-1 AND j.state='completed'
            AND j.retry_count>=j.retry_limit;
        IF v_action.current_attempt_id IS NOT NULL OR v_resource IS NULL
          OR v_action.requires_approval OR v_action.case_id IS NOT NULL
          OR v_action.execution_id IS NOT NULL OR v_action.compensates_action_id IS NOT NULL
          OR v_action.input_artifact_id IS NULL OR v_exhausted_job IS NULL
          OR NOT EXISTS(SELECT 1 FROM core.provider_operations
            WHERE provider=v_action.provider AND operation=v_action.operation
              AND NOT requires_approval AND has_status_lookup)
          OR NOT EXISTS(SELECT 1 FROM core.artifacts
            WHERE tenant_id=v_tenant AND artifact_id=v_action.input_artifact_id
              AND sha256=v_action.input_sha256)
          OR EXISTS(SELECT 1 FROM core.action_work_bindings
            WHERE tenant_id=v_tenant AND action_id=p_action)
          OR EXISTS(SELECT 1 FROM core.action_evidence_artifacts
            WHERE tenant_id=v_tenant AND action_id=p_action)
          OR EXISTS(SELECT 1 FROM core.provider_resource_ownership
            WHERE resource_key=v_resource OR (tenant_id=v_tenant AND action_id=p_action))
          OR EXISTS(SELECT 1 FROM core.action_queue_jobs q JOIN pgboss.job j
            ON j.id=q.pgboss_job_id AND j.name=q.queue_name
            WHERE q.tenant_id=v_tenant AND q.action_id=p_action
              AND j.state IN ('created','retry','active')) THEN
          PERFORM core.fail_closed('invalid_transition','notification delivery not proven idle');
        END IF;
        UPDATE core.actions SET lifecycle='retry_authorized',review_reason=NULL,
          version=version+1,updated_at=core.now()
          WHERE tenant_id=v_tenant AND action_id=p_action RETURNING * INTO v_action;
        PERFORM core.append_event(v_tenant,gen_random_uuid(),'action.retry_authorized',
          jsonb_build_object('actionId',p_action,'lifecycle','retry_authorized',
            'reason','authorized_never_dispatched_notification','priorVersion',p_version,
            'exhaustedJobId',v_exhausted_job,'priorAttemptCount',0),
          p_action,'subject',NULL,p_key,NULL,NULL);
        PERFORM core.write_outbox_dest(v_tenant,'action.dispatch',
          jsonb_build_object('kind','action.dispatch','actionId',p_action));
        v_result:=core.action_json(v_action);
        PERFORM core.finish_idempotency(v_tenant,v_actor,'actions.transition',
          p_key,200,v_result,'action',p_action);
        RETURN v_result;
      END IF;
      UPDATE core.actions SET lifecycle='reconciliation_required',
        version=version+1,updated_at=core.now()
        WHERE tenant_id=v_tenant AND action_id=p_action RETURNING * INTO v_action;
      PERFORM core.append_event(v_tenant,gen_random_uuid(),
        'action.reconciliation_required',
        jsonb_build_object('actionId',p_action,'lifecycle','reconciliation_required',
          'reason','authorized_review_resolution'),
        p_action,'subject',NULL,p_key,NULL,NULL);
      PERFORM core.write_outbox_dest(v_tenant,'action.reconcile',
        jsonb_build_object('kind','action.reconcile','actionId',p_action));
      v_result:=core.action_json(v_action);
      PERFORM core.finish_idempotency(v_tenant,v_actor,'actions.transition',
        p_key,200,v_result,'action',p_action);
      RETURN v_result;
    END IF;
  END IF;
  v_result:=core.transition_action_without_processing_wake(
    p_action,p_version,p_lifecycle,p_key,p_hash);
  PERFORM core.wake_processing_for_action(v_tenant,p_action);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_transition_action_before_recovery_fence(uuid,bigint,text,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_action_before_recovery_fence(uuid,bigint,text,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
