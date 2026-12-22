-- Action approval gate on every path.
--
-- The numbered schema policed approval with triggers on core.actions
-- (guard_governed_action, 000152/000176; guard_universal_policy_action, 000208/000212),
-- whichever command moved an action. The baseline has neither, and the restored
-- core.cmd_transition_action (20261223000901) and core.queue_decide_action_review
-- (20261223000900) check only that the caller holds action.approve. So:
--   * an action held by the universal policy path (policy_decision.target set by the
--     protected action preparation) could be approved directly, although that path
--     requires a designated reviewer who is not the actor and today fails closed because
--     the universal-policy.v1 catalogue is not installed (20261223000600);
--   * the principal named as the action's actor could approve its own action.
-- This gate restores both checks for every update of core.actions.lifecycle.

CREATE FUNCTION core.guard_action_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.lifecycle IS NOT DISTINCT FROM OLD.lifecycle THEN
    RETURN NEW;
  END IF;
  IF jsonb_typeof(OLD.policy_decision) = 'object' AND OLD.policy_decision ? 'target' THEN
    -- Only the universal policy review may release a policy target; its catalogue is not
    -- installed, so nothing may.
    PERFORM core.fail_closed('policy_denied', 'universal policy target holds the action');
  END IF;
  IF NEW.lifecycle = 'approved' AND core.current_principal_id() IS NOT NULL
     AND NEW.intent->>'actorPrincipalId' = core.current_principal_id()::text THEN
    PERFORM core.fail_closed('permission_denied', 'action actor cannot approve');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_action_approval() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_action_approval() FROM PUBLIC;

CREATE TRIGGER action_approval_gate BEFORE UPDATE OF lifecycle ON core.actions
  FOR EACH ROW WHEN (NEW.lifecycle IN ('approved', 'dispatching'))
  EXECUTE FUNCTION core.guard_action_approval();
