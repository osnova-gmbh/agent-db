-- Tenant lifecycle, principal resolve, and membership commands.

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
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_stream uuid := gen_random_uuid();
  v_event uuid := gen_random_uuid();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.tenants.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle)
  VALUES (p_tenant_id, lower(btrim(p_slug)), btrim(p_display_name), 'provisioning');
  INSERT INTO core.workspaces (
    tenant_id, workspace_id, slug, display_name, is_default, lifecycle
  ) VALUES (
    p_tenant_id, p_workspace_id, 'default', 'Default workspace', true, 'active'
  );
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES
    (p_tenant_id, p_tenant_id, 'tenant', 1, p_workspace_id),
    (p_tenant_id, p_workspace_id, 'workspace', 1, p_workspace_id);
  INSERT INTO core.event_streams (
    tenant_id, stream_id, stream_key, current_position, current_hash
  ) VALUES (
    p_tenant_id, v_stream, 'tenant-audit', 0, decode(repeat('00', 32), 'hex')
  );
  PERFORM core.append_event(
    p_tenant_id, v_event, 'tenant.created',
    jsonb_build_object('slug', lower(btrim(p_slug))),
    p_tenant_id, 'subject', v_stream, p_idempotency_key, NULL, NULL
  );
  PERFORM core.write_outbox(
    p_tenant_id,
    jsonb_build_object('kind', 'event.published', 'eventId', v_event, 'streamId', v_stream)
  );
  v_result := jsonb_build_object(
    'tenantId', p_tenant_id,
    'workspaceId', p_workspace_id,
    'slug', lower(btrim(p_slug)),
    'displayName', btrim(p_display_name),
    'lifecycle', 'provisioning',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.tenants.create', p_idempotency_key, 201, v_result, 'tenant', p_tenant_id
  );
  PERFORM core.maybe_failpoint('after_projection_event_outbox');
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
  v_stream uuid;
  v_event uuid := gen_random_uuid();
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
  SELECT stream_id INTO v_stream
    FROM core.event_streams
   WHERE tenant_id = p_tenant_id AND stream_key = 'tenant-audit'
   FOR UPDATE;
  PERFORM core.append_event(
    p_tenant_id, v_event, p_event_type,
    jsonb_build_object('lifecycle', p_next_lifecycle),
    p_tenant_id, 'subject', v_stream, p_idempotency_key, NULL, NULL
  );
  PERFORM core.write_outbox(
    p_tenant_id,
    jsonb_build_object('kind', 'event.published', 'eventId', v_event, 'streamId', v_stream)
  );
  v_result := jsonb_build_object(
    'tenantId', p_tenant_id,
    'lifecycle', p_next_lifecycle,
    'version', v_version + 1
  );
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, 'admin.tenants.transition', p_idempotency_key, 200, v_result, 'tenant', p_tenant_id
  );
  PERFORM core.maybe_failpoint('after_projection_event_outbox');
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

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
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_issuer text := lower(btrim(p_issuer));
  v_subject text := btrim(p_subject);
  v_existing uuid;
  v_status text;
  v_revoked timestamptz;
  v_result jsonb;
  v_created boolean := false;
BEGIN
  IF core.current_scope() IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  v_replay := core.claim_idempotency(
    core.current_tenant_id(), v_actor, 'admin.principals.resolve', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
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
    v_result := jsonb_build_object('principalId', v_existing, 'created', false);
  ELSE
    IF p_kind IS NULL OR p_kind NOT IN ('user', 'agent', 'service') THEN
      PERFORM core.fail_closed('validation_failed', 'kind');
    END IF;
    INSERT INTO core.principals (principal_id, kind, display_name, status)
    VALUES (p_principal_id, p_kind, btrim(p_display_name), 'active');
    INSERT INTO core.principal_identities (identity_id, principal_id, issuer, subject)
    VALUES (p_identity_id, p_principal_id, v_issuer, v_subject);
    v_created := true;
    v_result := jsonb_build_object('principalId', p_principal_id, 'created', true);
  END IF;
  PERFORM core.finish_idempotency(
    core.current_tenant_id(), v_actor, 'admin.principals.resolve', p_idempotency_key,
    CASE WHEN v_created THEN 201 ELSE 200 END, v_result, 'principal',
    (v_result ->> 'principalId')::uuid
  );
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
  v_stream uuid;
  v_event uuid := gen_random_uuid();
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
  IF NOT EXISTS (SELECT 1 FROM core.principals WHERE principal_id = p_principal_id AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'principal');
  END IF;
  INSERT INTO core.memberships (
    tenant_id, membership_id, principal_id, workspace_id, role_name
  ) VALUES (
    v_tenant, p_membership_id, p_principal_id, p_workspace_id, p_role_name
  );
  SELECT stream_id INTO v_stream
    FROM core.event_streams
   WHERE tenant_id = v_tenant AND stream_key = 'tenant-audit'
   FOR UPDATE;
  PERFORM core.append_event(
    v_tenant, v_event, 'membership.created',
    jsonb_build_object('role', p_role_name),
    p_principal_id, 'member', v_stream, p_idempotency_key, NULL, NULL
  );
  PERFORM core.write_outbox(
    v_tenant,
    jsonb_build_object('kind', 'event.published', 'eventId', v_event, 'streamId', v_stream)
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
