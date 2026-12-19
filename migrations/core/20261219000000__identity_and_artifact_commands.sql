-- Command layer for the PostgreSQL 17 baseline: request context, idempotency, tenant,
-- principal, membership and artifact-upload commands.
--
-- The clean baseline (20261218*) dropped the pre-baseline command functions while the API
-- still calls them (`POST /v1/admin/tenants` failed with 500: function
-- core.cmd_create_tenant does not exist). This migration restores the surface the packaged
-- runtime gate and the principal directory use, adapted to the baseline model:
--   * the request context lives in transaction-local GUCs (no core.request_contexts table);
--   * idempotency records are tenant-scoped (tenant_id NOT NULL), so platform commands that
--     run before a tenant exists record no replay entry;
--   * event envelopes are plain rows of core.events (no per-event hash chain);
--   * an artifact upload is a core.artifacts row in status 'pending' (artifact id = upload
--     id) until finalized; there is no separate upload table.

CREATE FUNCTION core.require_scope(p_scope text)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.current_scope() IS DISTINCT FROM p_scope THEN
    PERFORM core.fail_closed('permission_denied', 'scope');
  END IF;
END;
$$;
ALTER FUNCTION core.require_scope(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_scope(text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_active_tenant(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_lifecycle text;
BEGIN
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = p_tenant_id;
  IF v_lifecycle IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;
  IF v_lifecycle <> 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
END;
$$;
ALTER FUNCTION core.require_active_tenant(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_active_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_active_tenant(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.require_sha256(p_hex text)
RETURNS bytea
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_hex IS NULL OR p_hex !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('validation_failed', 'sha256');
  END IF;
  RETURN decode(p_hex, 'hex');
END;
$$;
ALTER FUNCTION core.require_sha256(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_sha256(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_sha256(text) TO agentdb_api, agentdb_coordinator;

-- Idempotency (tenant-scoped). Returns the stored response of a completed record, NULL when
-- the caller must run the command. A key reused with a different request hash fails closed.
CREATE FUNCTION core.claim_idempotency(
  p_tenant_id uuid,
  p_principal_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.idempotency_records%ROWTYPE;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'Idempotency-Key required');
  END IF;
  IF p_tenant_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_row
    FROM core.idempotency_records
   WHERE tenant_id = p_tenant_id
     AND principal_id = p_principal_id
     AND operation = p_operation
     AND idempotency_key = p_idempotency_key
   FOR UPDATE;
  IF FOUND THEN
    IF v_row.request_sha256 <> p_request_hash THEN
      PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
    END IF;
    RETURN CASE WHEN v_row.status = 'completed' THEN v_row.response END;
  END IF;
  INSERT INTO core.idempotency_records (
    tenant_id, principal_id, operation, idempotency_key, request_sha256, expires_at
  ) VALUES (
    p_tenant_id, p_principal_id, p_operation, p_idempotency_key, p_request_hash,
    clock_timestamp() + interval '24 hours'
  );
  RETURN NULL;
END;
$$;
ALTER FUNCTION core.claim_idempotency(uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_idempotency(uuid, uuid, text, text, bytea) FROM PUBLIC;

CREATE FUNCTION core.finish_idempotency(
  p_tenant_id uuid,
  p_principal_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_status integer,
  p_body jsonb,
  p_resource_kind text,
  p_resource_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_tenant_id IS NULL THEN
    RETURN;
  END IF;
  UPDATE core.idempotency_records
     SET status = 'completed',
         http_status = p_status,
         response = p_body,
         resource_kind = p_resource_kind,
         resource_id = p_resource_id,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id
     AND principal_id = p_principal_id
     AND operation = p_operation
     AND idempotency_key = p_idempotency_key;
END;
$$;
ALTER FUNCTION core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid)
  FROM PUBLIC;

-- Audit event helper: one core.events row for the tenant, attributed to the request actor.
CREATE FUNCTION core.record_tenant_event(p_tenant_id uuid, p_event_type text, p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_event uuid := gen_random_uuid();
  v_payload jsonb := COALESCE(p_payload, '{}'::jsonb);
BEGIN
  INSERT INTO core.events (
    tenant_id, event_id, event_type, actor_principal_id, request_id, payload, payload_sha256
  ) VALUES (
    p_tenant_id, v_event, p_event_type, core.current_principal_id(),
    NULLIF(current_setting('agentdb.request_id', true), ''),
    v_payload, sha256(convert_to(v_payload::text, 'UTF8'))
  );
  RETURN v_event;
END;
$$;
ALTER FUNCTION core.record_tenant_event(uuid, text, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_tenant_event(uuid, text, jsonb) FROM PUBLIC;

-- Request context: validates the principal for the scope and sets the transaction-local
-- GUCs the RLS policies and current_*() helpers read.
CREATE FUNCTION core.begin_request(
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
  v_kind text;
  v_status text;
  v_lifecycle text;
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('platform', 'tenant', 'worker')
     OR p_principal_id IS NULL OR p_request_id IS NULL OR p_correlation_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF core.current_scope() IS NOT NULL
     AND (core.current_scope() IS DISTINCT FROM p_scope
          OR core.current_tenant_id() IS DISTINCT FROM p_tenant_id
          OR core.current_principal_id() IS DISTINCT FROM p_principal_id) THEN
    PERFORM core.fail_closed('authentication_required', 'mismatched request context');
  END IF;

  -- Row-level security reads the request GUCs, so establish them before any tenant-scoped
  -- read; a failed check aborts the transaction and discards them.
  PERFORM set_config('agentdb.scope', p_scope, true);
  PERFORM set_config('agentdb.tenant_id', COALESCE(p_tenant_id::text, ''), true);
  PERFORM set_config('agentdb.principal_id', p_principal_id::text, true);
  PERFORM set_config('agentdb.request_id', p_request_id::text, true);
  PERFORM set_config('agentdb.correlation_id', p_correlation_id::text, true);
  PERFORM set_config('agentdb.attempt_id', COALESCE(p_attempt_id::text, ''), true);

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
    IF NOT EXISTS (
      SELECT 1 FROM core.pool_workers w
       WHERE w.principal_id = p_principal_id AND w.status = 'active'
    ) THEN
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
    IF NOT EXISTS (
      SELECT 1 FROM core.memberships m
       WHERE m.tenant_id = p_tenant_id
         AND m.principal_id = p_principal_id
         AND m.revoked_at IS NULL
         AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
    ) THEN
      PERFORM core.fail_closed('permission_denied', 'active membership required');
    END IF;
  END IF;

END;
$$;
ALTER FUNCTION core.begin_request(text, uuid, uuid, uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.begin_request(text, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.begin_request(text, uuid, uuid, uuid, uuid, uuid)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.switch_request_principal(p_principal_id uuid) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant_id uuid := core.current_tenant_id();
  v_status text;
  v_lifecycle text;
BEGIN
  IF p_principal_id IS NULL OR core.current_scope() IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF core.current_scope() <> 'tenant' OR v_tenant_id IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'principal switch requires tenant context');
  END IF;
  SELECT status INTO v_status FROM core.principals WHERE principal_id = p_principal_id;
  IF v_status IS NULL OR v_status <> 'active' THEN
    PERFORM core.fail_closed('authentication_required', 'principal missing or revoked');
  END IF;
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = v_tenant_id;
  IF v_lifecycle IS NULL OR v_lifecycle IN ('deleted', 'deleting') THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.memberships m
     WHERE m.tenant_id = v_tenant_id
       AND m.principal_id = p_principal_id
       AND m.revoked_at IS NULL
       AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'active membership required');
  END IF;
  PERFORM set_config('agentdb.principal_id', p_principal_id::text, true);
END;
$$;
ALTER FUNCTION core.switch_request_principal(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.switch_request_principal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.switch_request_principal(uuid) TO agentdb_api, agentdb_coordinator;

-- Tenant lifecycle, principal resolution and membership commands.
CREATE FUNCTION core.cmd_create_tenant(
  p_tenant_id uuid,
  p_workspace_id uuid,
  p_slug text,
  p_display_name text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_slug text := lower(btrim(p_slug));
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'Idempotency-Key required');
  END IF;
  INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
  VALUES (p_tenant_id, v_slug, btrim(p_display_name), 'provisioning');
  INSERT INTO core.workspaces (tenant_id, workspace_id, slug, display_name, is_default, lifecycle)
  VALUES (p_tenant_id, p_workspace_id, 'default', 'Default workspace', true, 'active');
  PERFORM core.record_tenant_event(
    p_tenant_id, 'tenant.created', jsonb_build_object('slug', v_slug)
  );
  v_result := jsonb_build_object(
    'tenantId', p_tenant_id,
    'workspaceId', p_workspace_id,
    'slug', v_slug,
    'displayName', btrim(p_display_name),
    'lifecycle', 'provisioning',
    'version', 1
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_tenant(uuid, uuid, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_tenant(uuid, uuid, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_tenant(uuid, uuid, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_transition_tenant(
  p_tenant_id uuid,
  p_expected_version bigint,
  p_next_lifecycle text,
  p_event_type text,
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
  v_version bigint;
  v_lifecycle text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, 'admin.tenants.transition', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT version, lifecycle INTO v_version, v_lifecycle
    FROM core.tenants
   WHERE tenant_id = p_tenant_id
   FOR UPDATE;
  IF v_version IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;
  IF p_expected_version IS DISTINCT FROM v_version THEN
    PERFORM core.fail_closed('version_conflict', 'tenant version');
  END IF;
  IF p_next_lifecycle = 'active' AND v_lifecycle NOT IN ('provisioning', 'suspended') THEN
    PERFORM core.fail_closed('invalid_transition', v_lifecycle);
  END IF;
  IF p_next_lifecycle = 'suspended' AND v_lifecycle <> 'active' THEN
    PERFORM core.fail_closed('invalid_transition', v_lifecycle);
  END IF;
  IF p_next_lifecycle = 'active' AND NOT EXISTS (
    SELECT 1 FROM core.workspaces
     WHERE tenant_id = p_tenant_id AND is_default AND lifecycle = 'active'
  ) THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  UPDATE core.tenants
     SET lifecycle = p_next_lifecycle,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id;
  PERFORM core.record_tenant_event(
    p_tenant_id, p_event_type, jsonb_build_object('lifecycle', p_next_lifecycle)
  );
  v_result := jsonb_build_object(
    'tenantId', p_tenant_id,
    'lifecycle', p_next_lifecycle,
    'version', v_version + 1
  );
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, 'admin.tenants.transition', p_idempotency_key, 200, v_result,
    'tenant', p_tenant_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

-- Resolves (or creates) the principal of an external identity. Identities created here carry
-- no public key yet: the key id is derived from the identity and the algorithm is the
-- baseline's PQ default, matching the shape of provisioned identities.
CREATE FUNCTION core.cmd_resolve_principal(
  p_principal_id uuid,
  p_identity_id uuid,
  p_issuer text,
  p_subject text,
  p_kind text,
  p_display_name text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_issuer text := lower(btrim(p_issuer));
  v_subject text := btrim(p_subject);
  v_existing uuid;
  v_status text;
  v_revoked timestamptz;
  v_result jsonb;
BEGIN
  IF core.current_scope() IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'Idempotency-Key required');
  END IF;
  SELECT i.principal_id, i.revoked_at, p.status
    INTO v_existing, v_revoked, v_status
    FROM core.principal_identities i
    JOIN core.principals p ON p.principal_id = i.principal_id
   WHERE i.issuer = v_issuer AND i.subject = v_subject;
  IF v_existing IS NOT NULL THEN
    IF v_revoked IS NOT NULL OR v_status <> 'active' THEN
      PERFORM core.fail_closed('authentication_required', 'identity revoked');
    END IF;
    RETURN jsonb_build_object('principalId', v_existing, 'created', false);
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('user', 'agent', 'service') THEN
    PERFORM core.fail_closed('validation_failed', 'kind');
  END IF;
  INSERT INTO core.principals (principal_id, kind, display_name, status)
  VALUES (p_principal_id, p_kind, btrim(p_display_name), 'active');
  INSERT INTO core.principal_identities (
    identity_id, principal_id, issuer, subject, key_id, key_algorithm
  ) VALUES (
    p_identity_id, p_principal_id, v_issuer, v_subject,
    'resolved:' || p_identity_id::text, 'ML-DSA-65'
  );
  v_result := jsonb_build_object('principalId', p_principal_id, 'created', true);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_resolve_principal(uuid, uuid, text, text, text, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resolve_principal(uuid, uuid, text, text, text, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resolve_principal(uuid, uuid, text, text, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_membership(
  p_tenant_id uuid,
  p_membership_id uuid,
  p_principal_id uuid,
  p_workspace_id uuid,
  p_role_name text,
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
  v_scope text := core.current_scope();
  v_tenant uuid;
  v_result jsonb;
BEGIN
  IF v_scope = 'tenant' THEN
    IF p_tenant_id IS DISTINCT FROM core.current_tenant_id() THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'membership tenant');
    END IF;
    v_tenant := core.current_tenant_id();
  ELSIF v_scope = 'platform' THEN
    v_tenant := p_tenant_id;
  ELSE
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'tenant required');
  END IF;
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.memberships.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.principals WHERE principal_id = p_principal_id AND status = 'active'
  ) THEN
    PERFORM core.fail_closed('not_found', 'principal');
  END IF;
  INSERT INTO core.memberships (tenant_id, membership_id, principal_id, workspace_id, role_name)
  VALUES (v_tenant, p_membership_id, p_principal_id, p_workspace_id, p_role_name);
  PERFORM core.record_tenant_event(
    v_tenant, 'membership.created',
    jsonb_build_object('role', p_role_name, 'principalId', p_principal_id)
  );
  v_result := jsonb_build_object(
    'membershipId', p_membership_id,
    'principalId', p_principal_id,
    'role', p_role_name,
    'version', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.memberships.create', p_idempotency_key, 201, v_result,
    'membership', p_membership_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_membership(uuid, uuid, uuid, uuid, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_membership(uuid, uuid, uuid, uuid, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_membership(uuid, uuid, uuid, uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

-- Artifact upload: allocation inserts a 'pending' core.artifacts row (artifact id = upload
-- id) whose storage handle is the lease; finalize marks it 'finalized'. Unknown digest or
-- size at allocation are stored as zero values flagged in metadata.
CREATE FUNCTION core.cmd_allocate_artifact_upload(
  p_upload_id uuid,
  p_media_type text,
  p_classification text,
  p_sha256 text,
  p_byte_length bigint,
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
  v_tenant uuid := core.current_tenant_id();
  v_digest bytea;
  v_handle text;
  v_expires timestamptz := core.now_utc() + interval '15 minutes';
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF p_classification IS NULL
     OR p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  IF p_byte_length IS NOT NULL AND p_byte_length < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'byteLength');
  END IF;
  v_digest := CASE
    WHEN p_sha256 IS NULL OR btrim(p_sha256) = '' THEN NULL
    ELSE core.require_sha256(p_sha256)
  END;
  v_handle := 't/' || v_tenant::text || '/u/' || p_upload_id::text || '/g/1';
  INSERT INTO core.artifacts (
    tenant_id, artifact_id, content_sha256, byte_size, media_type, storage_handle,
    classification, status, metadata, created_by_principal_id
  ) VALUES (
    v_tenant, p_upload_id, COALESCE(v_digest, decode(repeat('00', 32), 'hex')),
    COALESCE(p_byte_length, 0), btrim(p_media_type), v_handle, p_classification, 'pending',
    jsonb_strip_nulls(jsonb_build_object(
      'expiresAt', v_expires,
      'digestUnknown', CASE WHEN v_digest IS NULL THEN true END,
      'sizeUnknown', CASE WHEN p_byte_length IS NULL THEN true END
    )),
    v_actor
  );
  PERFORM core.record_tenant_event(
    v_tenant, 'artifact.upload.allocated',
    jsonb_build_object('uploadId', p_upload_id, 'sha256', p_sha256, 'byteLength', p_byte_length)
  );
  v_result := jsonb_build_object(
    'uploadId', p_upload_id, 'handle', v_handle, 'generation', 1, 'expiresAt', v_expires
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, 201, v_result,
    'upload', p_upload_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.artifact_resource(p_row core.artifacts)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'artifactId', p_row.artifact_id,
    'sha256', encode(p_row.content_sha256, 'hex'),
    'byteLength', p_row.byte_size,
    'mediaType', p_row.media_type,
    'classification', p_row.classification,
    'handle', p_row.storage_handle
  );
$$;
ALTER FUNCTION core.artifact_resource(core.artifacts) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.artifact_resource(core.artifacts) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.artifact_resource(core.artifacts) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finalize_artifact_upload(
  p_upload_id uuid,
  p_artifact_id uuid,
  p_sha256 text,
  p_byte_length bigint,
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
  v_tenant uuid := core.current_tenant_id();
  v_digest bytea;
  v_row core.artifacts%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_digest := core.require_sha256(p_sha256);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_row
    FROM core.artifacts
   WHERE tenant_id = v_tenant AND artifact_id = p_upload_id
   FOR UPDATE;
  IF v_row.artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'upload');
  END IF;
  IF v_row.status <> 'pending'
     OR (v_row.metadata ->> 'expiresAt')::timestamptz <= core.now_utc() THEN
    PERFORM core.fail_closed('invalid_transition', 'upload');
  END IF;
  IF p_byte_length IS NULL OR p_byte_length < 0
     OR (v_row.metadata -> 'digestUnknown') IS NULL AND v_row.content_sha256 <> v_digest
     OR (v_row.metadata -> 'sizeUnknown') IS NULL AND v_row.byte_size <> p_byte_length THEN
    PERFORM core.fail_closed('validation_failed', 'upload commitment');
  END IF;
  UPDATE core.artifacts
     SET content_sha256 = v_digest,
         byte_size = p_byte_length,
         status = 'finalized',
         finalized_at = clock_timestamp(),
         metadata = metadata - 'digestUnknown' - 'sizeUnknown' - 'expiresAt'
   WHERE tenant_id = v_tenant AND artifact_id = p_upload_id
   RETURNING * INTO v_row;
  PERFORM core.record_tenant_event(
    v_tenant, 'artifact.finalized',
    jsonb_build_object('artifactId', v_row.artifact_id, 'sha256', p_sha256)
  );
  v_result := core.artifact_resource(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, 200, v_result,
    'artifact', v_row.artifact_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_artifact(p_artifact_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.artifacts%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_row
    FROM core.artifacts
   WHERE artifact_id = p_artifact_id
     AND tenant_id = core.current_tenant_id()
     AND status = 'finalized';
  IF v_row.artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  RETURN core.artifact_resource(v_row);
END;
$$;
ALTER FUNCTION core.cmd_get_artifact(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_artifact(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_artifact(uuid) TO agentdb_api, agentdb_coordinator;

-- Upload lease read used by the content PUT: shaped like the pre-baseline artifact_uploads row.
CREATE FUNCTION core.get_artifact_upload(p_upload_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.artifacts%ROWTYPE;
  v_expires timestamptz;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_row
    FROM core.artifacts
   WHERE artifact_id = p_upload_id AND tenant_id = core.current_tenant_id();
  IF v_row.artifact_id IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;
  v_expires := (v_row.metadata ->> 'expiresAt')::timestamptz;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'handle', v_row.storage_handle,
    'sha256', CASE WHEN (v_row.metadata -> 'digestUnknown') IS NULL
                   THEN encode(v_row.content_sha256, 'hex') END,
    'byteLength', CASE WHEN (v_row.metadata -> 'sizeUnknown') IS NULL
                       THEN v_row.byte_size END,
    'lifecycle', CASE v_row.status WHEN 'pending' THEN 'allocated' ELSE v_row.status END,
    'expiresAt', v_expires,
    'expired', COALESCE(v_expires <= core.now_utc(), false)
  ));
END;
$$;
ALTER FUNCTION core.get_artifact_upload(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_artifact_upload(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_artifact_upload(uuid) TO agentdb_api, agentdb_coordinator;

-- Binds a worker request that carries an attempt to that attempt's tenant: the attempt token
-- must match an active, unexpired attempt leased to this request's worker principal. Any
-- other credential fails closed as authentication_required (HTTP 401).
CREATE FUNCTION core.bind_worker_attempt(p_attempt_id uuid, p_attempt_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_principal uuid := core.current_principal_id();
  v_tenant uuid;
BEGIN
  IF core.current_scope() IS DISTINCT FROM 'worker' OR v_principal IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'worker context required');
  END IF;
  IF p_attempt_id IS NULL OR p_attempt_token IS NULL OR btrim(p_attempt_token) = '' THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  -- Attempts are tenant rows: read them with platform visibility, then narrow to the tenant.
  PERFORM set_config('agentdb.scope', 'platform', true);
  SELECT wa.tenant_id INTO v_tenant
    FROM core.work_attempts wa
    LEFT JOIN core.pool_workers pw
      ON pw.tenant_id = wa.tenant_id AND pw.worker_id = wa.worker_id
   WHERE wa.attempt_id = p_attempt_id
     AND wa.attempt_token_sha256 = sha256(convert_to(btrim(p_attempt_token), 'UTF8'))
     AND wa.lifecycle = 'active'
     AND wa.lease_expires_at > clock_timestamp()
     AND (
       wa.worker_id IS NULL
       OR (pw.principal_id = v_principal AND pw.revoked_at IS NULL AND pw.status <> 'revoked')
     );
  PERFORM set_config('agentdb.scope', 'worker', true);
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'attempt credential');
  END IF;
  PERFORM set_config('agentdb.tenant_id', v_tenant::text, true);
  PERFORM set_config('agentdb.attempt_id', p_attempt_id::text, true);
END;
$$;
ALTER FUNCTION core.bind_worker_attempt(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_worker_attempt(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bind_worker_attempt(uuid, text) TO agentdb_api, agentdb_coordinator;

-- Attempt-token verification for attempt-keyed worker routes. The queue role has no access to
-- core tables, so it reaches the attempt only through this definer entry point. It returns the
-- attempt when the token digest matches an active, unexpired lease held by the calling worker
-- principal (or an unassigned attempt) and, when asked, narrows the transaction to the
-- attempt's tenant. No row means the credential is invalid or expired.
CREATE FUNCTION core.verify_worker_attempt(
  p_attempt_id uuid,
  p_attempt_token_sha256 bytea,
  p_worker_principal_id uuid,
  p_bind_tenant boolean
)
RETURNS TABLE (
  tenant_id uuid,
  attempt_id uuid,
  work_item_id uuid,
  run_id uuid,
  generation integer,
  lease_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row record;
BEGIN
  SELECT wa.tenant_id, wa.attempt_id, wa.work_item_id, wa.run_id, wa.generation,
         wa.lease_expires_at
    INTO v_row
    FROM core.work_attempts wa
    LEFT JOIN core.pool_workers pw
      ON pw.tenant_id = wa.tenant_id AND pw.worker_id = wa.worker_id
   WHERE wa.attempt_id = p_attempt_id
     AND wa.attempt_token_sha256 = p_attempt_token_sha256
     AND wa.lifecycle = 'active'
     AND wa.lease_expires_at > clock_timestamp()
     AND (
       wa.worker_id IS NULL
       OR (
         p_worker_principal_id IS NOT NULL
         AND pw.principal_id = p_worker_principal_id
         AND pw.revoked_at IS NULL
         AND pw.status <> 'revoked'
       )
     );
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF p_bind_tenant THEN
    PERFORM set_config('agentdb.scope', 'worker', true);
    PERFORM set_config('agentdb.tenant_id', v_row.tenant_id::text, true);
  END IF;
  tenant_id := v_row.tenant_id;
  attempt_id := v_row.attempt_id;
  work_item_id := v_row.work_item_id;
  run_id := v_row.run_id;
  generation := v_row.generation;
  lease_expires_at := v_row.lease_expires_at;
  RETURN NEXT;
END;
$$;
ALTER FUNCTION core.verify_worker_attempt(uuid, bytea, uuid, boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.verify_worker_attempt(uuid, bytea, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.verify_worker_attempt(uuid, bytea, uuid, boolean)
  TO agentdb_api, agentdb_coordinator, agentdb_queue_api;
GRANT USAGE ON SCHEMA core TO agentdb_queue_api;

-- Provider callbacks arrive after the HTTP edge verified their signature. The baseline's
-- actions carry no provider, credential account or operation to match a callback against, so
-- no action can be bound to one: the command fails closed (not_found, HTTP 404) and changes
-- nothing. A provider-aware action model must replace this body before callbacks can settle
-- actions.
CREATE FUNCTION core.cmd_provider_callback(
  p_provider text,
  p_account text,
  p_operation text,
  p_key text,
  p_delivery text,
  p_result text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.fail_closed('not_found', 'provider callback action');
  RETURN NULL;
END;
$$;
ALTER FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_provider_callback(text, text, text, text, text, text)
  TO agentdb_api, agentdb_coordinator;
