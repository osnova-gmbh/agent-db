-- Recovery freeze and unfreeze keep an attributed record, and unfreeze waits for
-- unresolved provider actions.
--
-- The numbered schema appended a recovery.unfrozen event and refused unfreeze while
-- uncertain actions lacked a reconciliation disposition (000060/000063). The restored
-- core.cmd_recovery_unfreeze (20261223000100) only flips core.recovery_state. On the
-- baseline an action whose provider outcome is not known is in lifecycle 'unknown' or
-- 'reconciliation_required' (20261223000901); unfreeze now refuses while any exists. Every
-- freeze and unfreeze appends to core.recovery_transitions with the acting principal, and
-- unfreeze requires an active platform administrator in platform scope.

CREATE TABLE core.recovery_transitions (
  transition_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('active', 'freeze')),
  actor_principal_id uuid REFERENCES core.principals (principal_id),
  request_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE core.recovery_transitions OWNER TO agentdb_owner;
REVOKE ALL ON core.recovery_transitions FROM PUBLIC;
GRANT SELECT ON core.recovery_transitions TO agentdb_api, agentdb_coordinator;
CREATE TRIGGER recovery_transitions_immutable BEFORE UPDATE OR DELETE ON core.recovery_transitions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.record_recovery_transition(p_mode text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog AS $$
  INSERT INTO core.recovery_transitions (mode, actor_principal_id, request_id)
  VALUES (p_mode, core.current_principal_id(), NULLIF(current_setting('agentdb.request_id', true), ''));
$$;
ALTER FUNCTION core.record_recovery_transition(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_recovery_transition(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.enter_recovery_freeze()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  UPDATE core.recovery_state
     SET mode = 'freeze', updated_at = core.now_utc()
   WHERE state_key = 'singleton';
  PERFORM core.record_recovery_transition('freeze');
  RETURN jsonb_build_object('mode', 'freeze');
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_recovery_unfreeze(
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  PERFORM 1 FROM core.principals
   WHERE principal_id = v_actor AND kind = 'platform_admin' AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('permission_denied', 'platform administrator');
  END IF;
  v_replay := core.claim_idempotency(
    NULL, v_actor, 'admin.recovery.unfreeze', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF EXISTS (SELECT FROM core.actions WHERE lifecycle IN ('unknown', 'reconciliation_required')) THEN
    PERFORM core.fail_closed('action_reconciliation_required', 'unresolved provider actions');
  END IF;
  UPDATE core.recovery_state
     SET mode = 'active', updated_at = core.now_utc()
   WHERE state_key = 'singleton';
  PERFORM core.record_recovery_transition('active');
  v_result := jsonb_build_object('mode', 'active');
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.recovery.unfreeze', p_idempotency_key, 200, v_result, 'recovery', NULL
  );
  RETURN v_result;
END;
$$;
