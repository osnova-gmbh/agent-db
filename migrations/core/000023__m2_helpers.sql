-- Worker begin_request, queue outbox, run ACL, and attempt token helpers.

CREATE FUNCTION core.write_outbox_dest(p_tenant_id uuid, p_destination text, p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO core.outbox_messages (
    tenant_id, outbox_id, destination, payload, lifecycle
  ) VALUES (
    p_tenant_id, v_id, p_destination, p_payload, 'pending'
  );
  RETURN v_id;
END;
$$;
ALTER FUNCTION core.write_outbox_dest(uuid, text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.write_outbox_dest(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.write_outbox_dest(uuid, text, jsonb)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.attempt_token_hash(p_attempt_id uuid, p_generation integer, p_worker uuid)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT sha256(
    convert_to(
      'agentdb.attempt.v1' || p_attempt_id::text || ':' || p_generation::text || ':' || p_worker::text,
      'UTF8'
    )
  );
$$;
ALTER FUNCTION core.attempt_token_hash(uuid, integer, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attempt_token_hash(uuid, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.attempt_token_hash(uuid, integer, uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_run_permission(p_run_id uuid, p_permission text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  IF v_tenant IS NULL OR v_actor IS NULL THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM core.run_access_grants g
     WHERE g.tenant_id = v_tenant
       AND g.run_id = p_run_id
       AND g.principal_id = v_actor
       AND g.revoked_at IS NULL
       AND p_permission = ANY (g.permissions)
  ) THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  RETURN v_tenant;
END;
$$;
ALTER FUNCTION core.require_run_permission(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_run_permission(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_run_permission(uuid, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.queue_job_id(p_dispatch_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT 'agentdb-dispatch-' || p_dispatch_id::text;
$$;
ALTER FUNCTION core.queue_job_id(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_job_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_job_id(uuid) TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.begin_request(
  p_scope text,
  p_tenant_id uuid,
  p_principal_id uuid,
  p_request_id uuid,
  p_correlation_id uuid,
  p_attempt_id uuid DEFAULT NULL
)
RETURNS void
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
   WHERE backend_pid = pg_backend_pid()
      OR established_at < clock_timestamp() - interval '1 hour';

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
