-- The recovery fence holds the freeze switch until the fenced transaction ends.
--
-- The numbered schema read core.recovery_state FOR SHARE in the queue fence (000142), so
-- a freeze waited for every transaction that had already passed the fence (provider
-- consumption, approvals, claims and binders) to commit or roll back. The baseline fence
-- read the mode without a row lock; the shared row lock is restored here.

CREATE OR REPLACE FUNCTION core.queue_require_recovery_active()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_mode text;
BEGIN
  SELECT mode INTO v_mode FROM core.recovery_state WHERE state_key = 'singleton' FOR SHARE;
  IF v_mode IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied','recovery freeze');
  END IF;
END;
$$;
