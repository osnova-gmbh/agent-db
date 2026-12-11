-- A transaction keeps the scope and tenant of its first core.begin_request.
--
-- core.begin_request first deleted every row of the calling backend, the current
-- transaction's row included, and only then compared the request with the row of the
-- current transaction. That comparison never found a row, so a second call in the same
-- transaction replaced the context: `BEGIN; begin_request('tenant', B, bev, ...);
-- begin_request('tenant', A, ada, ...)` left the transaction in tenant A, and the
-- "mismatched request context" guard could not fire.
--
-- Now the current transaction's row is read first and kept. A second call in the same
-- transaction must name the same scope, tenant and principal; anything else fails with
-- authentication_required / "mismatched request context" before any other check. A
-- matching call still re-checks the principal, the tenant and the membership, as module
-- commands rely on when they re-enter after waiting on a lock, and then returns without
-- changing the row. Only this backend's rows of earlier transactions are deleted, by the
-- primary key's leading column as in migration 291. The sweep of rows older than an hour
-- runs on a backend's first request of a transaction when it had no earlier row, and
-- never removes this backend's rows, so a transaction older than an hour cannot lose its
-- own context and start over.
--
-- Acting as another principal of the same tenant inside one transaction, which the
-- message host does for an agent's admission principal, goes through the new
-- core.switch_request_principal(principal). It keeps scope, tenant, request, correlation
-- and attempt ids, accepts only a tenant context, and requires the principal to be active
-- and to hold an active membership of that tenant, which must not be deleting or deleted.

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

  IF v_existing THEN
    IF v_scope IS DISTINCT FROM p_scope
       OR v_tenant_id IS DISTINCT FROM p_tenant_id
       OR v_principal_id IS DISTINCT FROM p_principal_id THEN
      PERFORM core.fail_closed('authentication_required', 'mismatched request context');
    END IF;
  ELSE
    DELETE FROM core.request_contexts
     WHERE backend_pid = pg_backend_pid();
    IF NOT FOUND THEN
      DELETE FROM core.request_contexts
       WHERE established_at < clock_timestamp() - interval '1 hour'
         AND backend_pid <> pg_backend_pid();
    END IF;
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

  INSERT INTO core.request_contexts (
    backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id, attempt_id
  ) VALUES (
    pg_backend_pid(), pg_current_xact_id(), p_scope, p_tenant_id, p_principal_id,
    p_request_id, p_correlation_id, p_attempt_id
  );
END;
$$;

CREATE FUNCTION core.switch_request_principal(p_principal_id uuid) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_scope text;
  v_tenant_id uuid;
  v_status text;
  v_lifecycle text;
  v_membership_ok boolean;
BEGIN
  IF p_principal_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;

  SELECT scope, tenant_id INTO v_scope, v_tenant_id
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id()
     FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF v_scope IS DISTINCT FROM 'tenant' OR v_tenant_id IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'principal switch requires tenant context');
  END IF;

  SELECT status INTO v_status
    FROM core.principals
   WHERE principal_id = p_principal_id;
  IF v_status IS NULL OR v_status <> 'active' THEN
    PERFORM core.fail_closed('authentication_required', 'principal missing or revoked');
  END IF;

  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = v_tenant_id;
  IF v_lifecycle IS NULL OR v_lifecycle IN ('deleted', 'deleting') THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM core.memberships m
     WHERE m.tenant_id = v_tenant_id
       AND m.principal_id = p_principal_id
       AND m.revoked_at IS NULL
       AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
  ) INTO v_membership_ok;
  IF NOT v_membership_ok THEN
    PERFORM core.fail_closed('permission_denied', 'active membership required');
  END IF;

  UPDATE core.request_contexts
     SET principal_id = p_principal_id
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
END;
$$;
ALTER FUNCTION core.switch_request_principal(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.switch_request_principal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.switch_request_principal(uuid)
  TO agentdb_api, agentdb_coordinator, agentdb_queue_api;
