-- core.begin_request writes the context row of a transaction in one statement.
--
-- After migration 000300 a first call in a transaction ran: a SELECT for the
-- transaction's own row, a DELETE of this backend's rows of earlier transactions, and an
-- INSERT of the new row, about 0.49 ms per transaction and three transactions per
-- message. Two of those are now one statement, and the row is cheaper to write:
--
--   * the DELETE of earlier rows and the INSERT of the new row are one statement with a
--     data-modifying CTE; its count of deleted rows decides whether the sweep of other
--     backends' rows older than an hour is needed, so the steady state is two statements
--     instead of three. The validation reads moved ahead of the write; a failure still
--     aborts the transaction, so nothing is left behind either way;
--   * core.request_contexts becomes UNLOGGED. The table only holds the context of open
--     transactions, which a crash ends; after a crash it is empty and no transaction id
--     in it can be reused, so nothing needs the WAL. The row insert, the delete and the
--     update of switch_request_principal no longer write WAL records for the table or
--     its primary key.
--
-- Every guarantee of migration 000300 stays: the current transaction's row is read first
-- and kept, a second call with another scope, tenant or principal fails with
-- authentication_required / "mismatched request context" before any other check, a
-- matching call re-checks principal, tenant and membership and changes nothing, only this
-- backend's earlier rows and other backends' rows older than an hour are swept (a
-- transaction's own row is never deleted), and core.switch_request_principal is not
-- touched.

ALTER TABLE core.request_contexts SET UNLOGGED;

CREATE OR REPLACE FUNCTION core.begin_request(
  p_scope text,
  p_tenant_id uuid,
  p_principal_id uuid,
  p_request_id uuid,
  p_correlation_id uuid,
  p_attempt_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_scope text;
  v_tenant_id uuid;
  v_principal_id uuid;
  v_existing boolean;
  v_kind text;
  v_status text;
  v_lifecycle text;
  v_membership_ok boolean;
  v_worker_ok boolean;
  v_replaced bigint;
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('platform', 'tenant', 'worker')
     OR p_principal_id IS NULL OR p_request_id IS NULL OR p_correlation_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;

  SELECT scope, tenant_id, principal_id INTO v_scope, v_tenant_id, v_principal_id
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
  v_existing := FOUND;

  IF v_existing
     AND (v_scope IS DISTINCT FROM p_scope
          OR v_tenant_id IS DISTINCT FROM p_tenant_id
          OR v_principal_id IS DISTINCT FROM p_principal_id) THEN
    PERFORM core.fail_closed('authentication_required', 'mismatched request context');
  END IF;

  SELECT kind, status INTO v_kind, v_status
    FROM core.principals
   WHERE principal_id = p_principal_id;
  IF v_kind IS NULL OR v_status <> 'active' THEN
    PERFORM core.fail_closed('authentication_required', 'principal missing or revoked');
  END IF;

  IF p_scope = 'platform' THEN
    IF p_tenant_id IS NOT NULL THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'platform context cannot carry tenant');
    END IF;
    IF v_kind <> 'platform_admin' THEN
      PERFORM core.fail_closed('permission_denied', 'platform administrator required');
    END IF;
  ELSIF p_scope = 'worker' THEN
    IF p_tenant_id IS NOT NULL THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'worker context cannot carry tenant');
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM core.pool_workers w
       WHERE w.principal_id = p_principal_id AND w.status = 'active'
    ) INTO v_worker_ok;
    IF NOT v_worker_ok THEN
      PERFORM core.fail_closed('permission_denied', 'pool worker required');
    END IF;
  ELSE
    IF p_tenant_id IS NULL THEN
      PERFORM core.fail_closed('authentication_required', 'tenant context requires tenant');
    END IF;
    SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = p_tenant_id;
    IF v_lifecycle IS NULL OR v_lifecycle IN ('deleted', 'deleting') THEN
      PERFORM core.fail_closed('not_found', 'tenant');
    END IF;
    SELECT EXISTS (
      SELECT 1
        FROM core.memberships m
       WHERE m.tenant_id = p_tenant_id
         AND m.principal_id = p_principal_id
         AND m.revoked_at IS NULL
         AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
    ) INTO v_membership_ok;
    IF NOT v_membership_ok THEN
      PERFORM core.fail_closed('permission_denied', 'active membership required');
    END IF;
  END IF;

  IF v_existing THEN
    RETURN;
  END IF;

  -- One statement: drop this backend's rows of earlier transactions, insert the new row.
  WITH replaced AS (
    DELETE FROM core.request_contexts
     WHERE backend_pid = pg_backend_pid()
    RETURNING 1
  ), inserted AS (
    INSERT INTO core.request_contexts (
      backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id, attempt_id
    ) VALUES (
      pg_backend_pid(), pg_current_xact_id(), p_scope, p_tenant_id, p_principal_id,
      p_request_id, p_correlation_id, p_attempt_id
    )
    RETURNING 1
  )
  SELECT count(*) INTO v_replaced FROM replaced;

  -- A backend without an earlier row also sweeps the rows other backends left behind.
  IF v_replaced = 0 THEN
    DELETE FROM core.request_contexts
     WHERE established_at < clock_timestamp() - interval '1 hour'
       AND backend_pid <> pg_backend_pid();
  END IF;
END;
$$;
