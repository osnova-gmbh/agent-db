-- Cheaper core.begin_request: one context row per backend, updated in place.
--
-- Every transaction of the API and the message host starts with core.begin_request. It
-- deleted the backend's row of the previous transaction and inserted a new one keyed by
-- (backend_pid, xact_id): a heap delete, a heap insert and a new primary-key index entry
-- per transaction (about 0.49 ms, three transactions per message), and a table and index
-- that autovacuum has to keep trimming.
--
-- The primary key is now backend_pid alone. A transaction's context is the row of its
-- backend whose xact_id is the current transaction id; every reader already filters on
-- both columns, so a row of an earlier transaction never matches. The first call of a
-- transaction takes over the backend's row with one UPDATE that changes no indexed
-- column (a HOT update: no index write, dead versions pruned in the page); a backend's
-- first call ever inserts. A rolled-back transaction restores the previous row, which is
-- taken over the same way. The sweep of rows older than an hour runs when this backend
-- has no row, and never removes this backend's own row, so a transaction older than an
-- hour cannot lose its context.
--
-- Kept from migration 300: a second call in the same transaction must name the same
-- scope, tenant and principal or fails with "mismatched request context", a matching call
-- re-checks principal, tenant and membership and changes nothing, and
-- core.switch_request_principal is untouched. core.tenant_purge_finish opens a context row
-- of its own, as does core.adopt_system_context; both now write it with ON CONFLICT on the
-- new key.

DELETE FROM core.request_contexts r
 USING core.request_contexts newer
 WHERE r.backend_pid = newer.backend_pid
   AND (r.established_at, r.xact_id::text) < (newer.established_at, newer.xact_id::text);
ALTER TABLE core.request_contexts DROP CONSTRAINT request_contexts_pkey;
ALTER TABLE core.request_contexts ADD CONSTRAINT request_contexts_pkey PRIMARY KEY (backend_pid);
ALTER TABLE core.request_contexts SET (fillfactor = 50);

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
  v_current boolean;
  v_stale boolean;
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

  -- One row per backend (primary key backend_pid): the row of this transaction, or the
  -- row left by this backend's previous transaction, which this call takes over below.
  SELECT scope, tenant_id, principal_id, xact_id = pg_current_xact_id()
    INTO v_scope, v_tenant_id, v_principal_id, v_current
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid();
  v_existing := COALESCE(v_current, false);
  v_stale := FOUND AND NOT v_existing;

  IF v_existing THEN
    IF v_scope IS DISTINCT FROM p_scope
       OR v_tenant_id IS DISTINCT FROM p_tenant_id
       OR v_principal_id IS DISTINCT FROM p_principal_id THEN
      PERFORM core.fail_closed('authentication_required', 'mismatched request context');
    END IF;
  ELSIF NOT v_stale THEN
    -- No row of this backend: sweep rows older than an hour left by ended backends.
    DELETE FROM core.request_contexts
     WHERE established_at < clock_timestamp() - interval '1 hour'
       AND backend_pid <> pg_backend_pid();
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

  IF v_stale THEN
    -- No key column changes: a HOT update, no index entry and no dead index tuple.
    UPDATE core.request_contexts
       SET xact_id = pg_current_xact_id(), scope = p_scope, tenant_id = p_tenant_id,
           principal_id = p_principal_id, request_id = p_request_id,
           correlation_id = p_correlation_id, attempt_id = p_attempt_id, attempt_token = NULL,
           established_at = clock_timestamp()
     WHERE backend_pid = pg_backend_pid();
  ELSE
    INSERT INTO core.request_contexts (
      backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id, attempt_id
    ) VALUES (
      pg_backend_pid(), pg_current_xact_id(), p_scope, p_tenant_id, p_principal_id,
      p_request_id, p_correlation_id, p_attempt_id
    );
  END IF;
END;
$$;


CREATE OR REPLACE FUNCTION core.tenant_purge_finish(p_tenant uuid, p_receipt jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
  v_fields jsonb;
  v_scope text;
  v_principal uuid;
  v_own_context boolean := false;
BEGIN
  SELECT * INTO v_row FROM core.tenant_purges WHERE purged_tenant_id = p_tenant FOR UPDATE;
  IF FOUND AND v_row.phase = 'done' THEN
    RETURN v_row.receipt;
  END IF;
  v_row := core.tenant_purge_lock(p_tenant, ARRAY['finishing']);
  IF p_receipt IS NULL OR jsonb_typeof(p_receipt) <> 'object'
     OR jsonb_typeof(p_receipt -> 'kid') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_receipt -> 'alg') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_receipt -> 'signature') IS DISTINCT FROM 'string'
     OR btrim(p_receipt ->> 'kid') = '' OR btrim(p_receipt ->> 'alg') = ''
     OR btrim(p_receipt ->> 'signature') = '' THEN
    PERFORM core.fail_closed('validation_failed', 'signed receipt');
  END IF;
  v_fields := core.tenant_purge_receipt_fields(p_tenant);
  IF (p_receipt - 'kid' - 'alg' - 'signature') IS DISTINCT FROM v_fields THEN
    PERFORM core.fail_closed('validation_failed', 'receipt fields');
  END IF;
  UPDATE core.tenant_purges
     SET receipt = p_receipt,
         phase = 'done',
         finished_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE purged_tenant_id = p_tenant;
  UPDATE core.tenants
     SET lifecycle = 'deleted',
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant;

  SELECT scope, principal_id INTO v_scope, v_principal
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  IF FOUND THEN
    IF v_scope IS DISTINCT FROM 'platform' OR v_principal IS DISTINCT FROM v_row.requested_by THEN
      PERFORM core.fail_closed('conflict', 'request context already open');
    END IF;
  ELSE
    INSERT INTO core.request_contexts (
      backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id
    ) VALUES (
      pg_backend_pid(), pg_current_xact_id(), 'platform', NULL, v_row.requested_by,
      gen_random_uuid(), gen_random_uuid()
    )
    ON CONFLICT (backend_pid) DO UPDATE
      SET xact_id = EXCLUDED.xact_id, scope = EXCLUDED.scope, tenant_id = EXCLUDED.tenant_id,
          principal_id = EXCLUDED.principal_id, request_id = EXCLUDED.request_id,
          correlation_id = EXCLUDED.correlation_id, attempt_id = NULL, attempt_token = NULL,
          established_at = clock_timestamp();
    v_own_context := true;
  END IF;
  PERFORM core.append_event(
    NULL, gen_random_uuid(), 'tenant.deleted',
    jsonb_build_object('tenantId', p_tenant, 'receipt', p_receipt),
    p_tenant, 'subject', core.platform_audit_stream(),
    'tenant.deleted:' || p_tenant::text, NULL, NULL
  );
  IF v_own_context THEN
    DELETE FROM core.request_contexts
     WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  END IF;
  RETURN p_receipt;
END;
$$;

-- core.adopt_system_context opens a platform context without begin_request, for the
-- coordinator's maintenance commands. A coordinator backend keeps the row of its previous
-- transaction, which the new key would reject, so the row is taken over as in
-- core.begin_request. Same grants as before (CREATE OR REPLACE keeps owner and ACL).
CREATE OR REPLACE FUNCTION core.adopt_system_context()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.current_principal_id() IS NOT NULL THEN
    RETURN;
  END IF;
  INSERT INTO core.request_contexts (
    backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id
  ) VALUES (
    pg_backend_pid(), pg_current_xact_id(), 'platform', NULL,
    '11111111-1111-1111-1111-111111111111', gen_random_uuid(), gen_random_uuid()
  )
  ON CONFLICT (backend_pid) DO UPDATE
    SET xact_id = EXCLUDED.xact_id, scope = EXCLUDED.scope, tenant_id = EXCLUDED.tenant_id,
        principal_id = EXCLUDED.principal_id, request_id = EXCLUDED.request_id,
        correlation_id = EXCLUDED.correlation_id, attempt_id = NULL, attempt_token = NULL,
        established_at = clock_timestamp();
END;
$$;
