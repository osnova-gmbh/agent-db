-- Legacy coordinator paths may continue for unbound work during A1 rollout.
-- They may not replace or expire an attempt backed by a pg-boss delivery.
ALTER FUNCTION core.cmd_replace_dispatch(uuid,uuid) RENAME TO unmanaged_replace_dispatch;
REVOKE ALL ON FUNCTION core.unmanaged_replace_dispatch(uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.cmd_replace_dispatch(p_old uuid,p_new uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.require_coordinator_role();
  IF EXISTS(SELECT 1 FROM core.queue_dispatches WHERE dispatch_id=p_old
    AND pgboss_job_id IS NOT NULL) THEN
    PERFORM core.fail_closed('invalid_transition','pgboss-bound dispatch'); END IF;
  RETURN core.unmanaged_replace_dispatch(p_old,p_new);
END; $$;
ALTER FUNCTION core.cmd_replace_dispatch(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_replace_dispatch(uuid,uuid) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_replace_dispatch(uuid,uuid) TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_expire_stale_work_attempts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_new_dispatch uuid;
  v_source text;
  v_expired_count integer;
  v_expired_event_id uuid;
  v_dead_event_id uuid;
  v_signal_id uuid;
  v_attention_id uuid;
  v_signal_output text;
  v_case_id uuid;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_attempt IN
    SELECT attempt.*
      FROM core.work_attempts attempt
      JOIN core.work_items work
        ON work.tenant_id = attempt.tenant_id
       AND work.work_item_id = attempt.work_item_id
     WHERE attempt.lifecycle = 'active'
       AND attempt.lease_expires_at <= clock_timestamp()
       AND attempt.pgboss_job_id IS NULL
       AND work.current_attempt_id = attempt.attempt_id
     ORDER BY attempt.lease_expires_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
     FOR UPDATE OF attempt SKIP LOCKED
  LOOP
    SELECT work.case_id INTO v_case_id
      FROM core.work_items work
     WHERE work.tenant_id = v_attempt.tenant_id
       AND work.work_item_id = v_attempt.work_item_id;
    IF v_case_id IS NOT NULL THEN
      PERFORM core.lock_case_for_tenant(v_attempt.tenant_id, v_case_id);
    END IF;
    SELECT * INTO v_work
      FROM core.work_items
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id
       AND current_attempt_id = v_attempt.attempt_id
     FOR UPDATE;
    IF v_work.work_item_id IS NULL THEN
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM core.processing_items WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id) THEN
      v_claimed := v_claimed || jsonb_build_array(core.processing_apply_outcome(v_attempt,'retry','lease_expired',NULL,true));
      CONTINUE;
    END IF;
    UPDATE core.executions
       SET lifecycle = 'interrupted',
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'running';
    UPDATE core.work_attempts
       SET lifecycle = 'expired',
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'active';
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    SELECT count(*)::integer INTO v_expired_count
      FROM core.work_attempts attempt
      JOIN core.work_items work
        ON work.tenant_id = attempt.tenant_id
       AND work.work_item_id = attempt.work_item_id
     WHERE work.tenant_id = v_work.tenant_id
       AND work.root_work_item_id = v_work.root_work_item_id
       AND attempt.lifecycle = 'expired';
    v_source :=
      'worker:attempt.expired:' || v_attempt.attempt_id::text
      || ':' || v_attempt.generation::text;
    v_expired_event_id := gen_random_uuid();
    IF v_expired_count < 5 THEN
      UPDATE core.work_items
         SET lifecycle = 'queued',
             current_attempt_id = NULL,
             generation = generation + 1,
             version = version + 1,
             updated_at = clock_timestamp()
       WHERE tenant_id = v_attempt.tenant_id
         AND work_item_id = v_attempt.work_item_id
         AND current_attempt_id = v_attempt.attempt_id;
      v_new_dispatch := gen_random_uuid();
      PERFORM core.cmd_replace_dispatch(v_attempt.dispatch_id, v_new_dispatch);
      PERFORM core.append_work_shape_attributed_event(
        v_attempt.tenant_id, v_expired_event_id, 'attempt.expired',
        jsonb_build_object(
          'workItemId', v_work.work_item_id,
          'rootWorkItemId', v_work.root_work_item_id,
          'attemptId', v_attempt.attempt_id,
          'dispatchId', v_attempt.dispatch_id,
          'replacementDispatchId', v_new_dispatch,
          'generation', v_attempt.generation,
          'expirationCount', v_expired_count,
          'retryPolicyVersion', 1
        ),
        v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
        NULL, NULL, v_source, NULL
      );
      v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
        'attemptId', v_attempt.attempt_id,
        'replacementDispatchId', v_new_dispatch
      ));
      CONTINUE;
    END IF;
    UPDATE core.work_items
       SET lifecycle = 'dead',
           current_attempt_id = NULL,
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id
       AND current_attempt_id = v_attempt.attempt_id;
    UPDATE core.queue_dispatches
       SET lifecycle = 'obsolete'
     WHERE tenant_id = v_attempt.tenant_id
       AND dispatch_id = v_attempt.dispatch_id
       AND lifecycle IN ('pending', 'published');
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, v_expired_event_id, 'attempt.expired',
      jsonb_build_object(
        'workItemId', v_work.work_item_id,
        'rootWorkItemId', v_work.root_work_item_id,
        'attemptId', v_attempt.attempt_id,
        'dispatchId', v_attempt.dispatch_id,
        'generation', v_attempt.generation,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1,
        'exhausted', true
      ),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      NULL, NULL, v_source, NULL
    );
    v_dead_event_id := gen_random_uuid();
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, v_dead_event_id, 'work.dead',
      jsonb_build_object(
        'workItemId', v_work.work_item_id,
        'rootWorkItemId', v_work.root_work_item_id,
        'attemptId', v_attempt.attempt_id,
        'dispatchId', v_attempt.dispatch_id,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1,
        'recoverability', 'requires_operator'
      ),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      NULL, NULL, 'work:dead:' || v_work.work_item_id::text, v_expired_event_id
    );
    v_signal_id := gen_random_uuid();
    v_signal_output := encode(sha256(convert_to(core.rfc8785_jsonb(
      jsonb_build_object(
        'rootWorkItemId', v_work.root_work_item_id,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1,
        'recoverability', 'requires_operator'
      )
    ), 'UTF8')), 'hex');
    PERFORM core.record_normalized_signal(
      v_work.tenant_id,
      v_signal_id,
      'work:exhausted:' || v_work.root_work_item_id::text || ':policy:1',
      'work.exhausted',
      1,
      'high',
      'requires_operator',
      jsonb_build_array(jsonb_build_object(
        'objectId', v_work.work_item_id,
        'roleName', 'affected'
      )),
      jsonb_strip_nulls(jsonb_build_object(
        'caseId', v_work.case_id,
        'taskId', v_work.task_id,
        'attemptId', v_attempt.attempt_id
      )),
      jsonb_build_object('eventId', v_expired_event_id),
      'WORK_RETRY_BUDGET_EXHAUSTED',
      jsonb_build_object(
        'rootWorkItemId', v_work.root_work_item_id,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1
      ),
      jsonb_build_object(
        'sourceInputHash', v_signal_output,
        'normalizerKey', 'agentdb.work.exhaustion',
        'normalizerVersion', 1,
        'normalizerDigest', repeat('0', 64),
        'configurationDigest', repeat('0', 64),
        'outputHash', v_signal_output
      ),
      'internal',
      jsonb_build_object(
        'registryVersion', 1,
        'profileVersion', 1
      ),
      clock_timestamp()
    );
    IF v_work.case_id IS NOT NULL THEN
      v_attention_id := v_work.work_item_id;
      INSERT INTO core.attention_items (
        tenant_id, attention_id, case_id, reason, lifecycle
      ) VALUES (
        v_work.tenant_id, v_attention_id, v_work.case_id,
        'Dead work requires authorized redrive: ' || v_work.work_item_id::text,
        'open'
      )
      ON CONFLICT (tenant_id, attention_id) DO NOTHING;
      IF FOUND THEN
        PERFORM core.append_case_attributed_event(
          v_work.tenant_id, gen_random_uuid(), 'attention.requested',
          jsonb_build_object(
            'attentionId', v_attention_id,
            'workItemId', v_work.work_item_id,
            'reasonCode', 'dead_work'
          ),
          v_work.case_id, NULL,
          'work:dead:attention:' || v_work.work_item_id::text,
          v_dead_event_id
        );
      END IF;
    END IF;
    IF v_work.task_id IS NOT NULL THEN
      PERFORM core.evaluate_task_settlement_v1(
        v_work.tenant_id, v_work.task_id, v_work.work_item_id, v_dead_event_id
      );
    END IF;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'attemptId', v_attempt.attempt_id,
      'deadWorkItemId', v_work.work_item_id,
      'expirationCount', v_expired_count
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;

ALTER FUNCTION core.cmd_expire_stale_work_attempts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_expire_stale_work_attempts(integer) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_expire_stale_work_attempts(integer) TO agentdb_coordinator;
