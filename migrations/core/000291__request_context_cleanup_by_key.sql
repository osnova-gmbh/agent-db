-- core.begin_request removes the caller's earlier rows by key.
--
-- Every transaction of the API and the message host starts with core.begin_request, which
-- first removed this backend's rows of earlier transactions together with any row older
-- than an hour: one DELETE with `backend_pid = pg_backend_pid() OR established_at < ...`.
-- The OR has no index, so each call scanned the whole of core.request_contexts. The table
-- holds one live row per backend, but every transaction deletes one row and inserts
-- another, so its heap stays at the size autovacuum lets it reach: 47 pages in the message
-- load test, about 0.15 ms per call, three to four calls per delivered message.
--
-- Now the backend's own rows (the current transaction's included, as before) go by the
-- primary key's leading column. The sweep of rows older than an hour, which only matters
-- for backends that ended without a further request, runs when that DELETE found nothing:
-- on a session's first request and after a request that rolled back, so a pooled
-- connection no longer scans the table in every transaction. A leftover row never matches
-- a lookup: contexts are found by (backend_pid, xact_id), and a transaction id is never
-- reused. Everything else is unchanged.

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
  v_kind text;
  v_status text;
  v_lifecycle text;
  v_membership_ok boolean;
  v_worker_ok boolean;
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('platform', 'tenant', 'worker')
     OR p_principal_id IS NULL OR p_request_id IS NULL OR p_correlation_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;

  DELETE FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid();
  IF NOT FOUND THEN
    DELETE FROM core.request_contexts
     WHERE established_at < clock_timestamp() - interval '1 hour';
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

  SELECT scope, tenant_id, principal_id INTO v_scope, v_tenant_id, v_principal_id
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
  IF FOUND THEN
    IF v_scope IS DISTINCT FROM p_scope
       OR v_tenant_id IS DISTINCT FROM p_tenant_id
       OR v_principal_id IS DISTINCT FROM p_principal_id THEN
      PERFORM core.fail_closed('authentication_required', 'mismatched request context');
    END IF;
    RETURN;
  END IF;

  INSERT INTO core.request_contexts (
    backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id, attempt_id
  ) VALUES (
    pg_backend_pid(), pg_current_xact_id(), p_scope, p_tenant_id, p_principal_id,
    p_request_id, p_correlation_id, p_attempt_id
  );
END;
$$;
