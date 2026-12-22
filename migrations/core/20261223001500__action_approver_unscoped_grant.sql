-- A human action approver holds an unscoped action.approve grant.
--
-- A module-scoped grant ({"moduleKey": ...}) authorizes a module's own invocation of an
-- agent installation principal. core.cmd_transition_action and the governance snapshot
-- already require an unscoped grant (000182); the restored review-queue authority check
-- (20261223000900) now requires the same.

CREATE OR REPLACE FUNCTION core.require_action_approver()
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.principals p
      JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = t
      JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = t
      WHERE p.principal_id = actor AND p.status = 'active'
        AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
        AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey')
        AND g.capability = 'action.approve') THEN
    PERFORM core.fail_closed('permission_denied', 'action approver');
  END IF;
  RETURN t;
END;
$$;
