-- An explicit tenant administrator may restart read-only reconciliation after
-- review. The old transition surface remains for all other transitions.
CREATE OR REPLACE FUNCTION core.cmd_transition_action(
  p_action uuid,p_version bigint,p_lifecycle text,p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id();
  v_action core.actions%ROWTYPE; v_replay jsonb; v_result jsonb;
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
        AND g.revoked_at IS NULL AND g.capability='action.approve') THEN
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
ALTER FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  TO agentdb_api,agentdb_coordinator;
