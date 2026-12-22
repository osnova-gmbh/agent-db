-- Baseline 2: Tenants, workspaces, agent groups, memberships, capability grants,
SET LOCAL check_function_bodies = off;
CREATE TABLE core.tenants (tenant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL, display_name text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active', version bigint NOT NULL DEFAULT 1,
  external_revision bigint, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), CONSTRAINT tenants_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT tenants_display_name_check CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 256),
  CONSTRAINT tenants_lifecycle_check
    CHECK (lifecycle IN ('provisioning', 'active', 'suspended', 'deleting', 'deleted')),
  CONSTRAINT tenants_version_check CHECK (version >= 1), CONSTRAINT tenants_external_revision_check
    CHECK (external_revision IS NULL OR external_revision >= 0));
CREATE UNIQUE INDEX tenants_slug_live_uidx ON core.tenants (slug) WHERE lifecycle <> 'deleted';
ALTER TABLE core.tenants OWNER TO agentdb_owner;
SELECT core.apply_forced_rls('core.tenants');
CREATE POLICY tenants_isolation ON core.tenants USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
CREATE TABLE core.workspaces (tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  workspace_id uuid NOT NULL DEFAULT gen_random_uuid(), slug text NOT NULL,
  display_name text NOT NULL, is_default boolean NOT NULL DEFAULT false,
  lifecycle text NOT NULL DEFAULT 'active', version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY (tenant_id, workspace_id),
  UNIQUE (tenant_id, slug), CONSTRAINT workspaces_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT workspaces_lifecycle_check CHECK (lifecycle IN ('active', 'suspended')),
  CONSTRAINT workspaces_version_check CHECK (version >= 1));
CREATE UNIQUE INDEX workspaces_one_active_default_uidx ON core.workspaces (tenant_id)
  WHERE is_default AND lifecycle = 'active';
ALTER TABLE core.workspaces OWNER TO agentdb_owner;
SELECT core.apply_forced_rls('core.workspaces');
CREATE POLICY workspaces_isolation ON core.workspaces USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
CREATE TABLE core.principals (principal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL, display_name text NOT NULL,
  status text NOT NULL DEFAULT 'active', version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), CONSTRAINT principals_kind_check
    CHECK (kind IN ('user', 'agent', 'service', 'platform_admin')),
  CONSTRAINT principals_status_check CHECK (status IN ('active', 'revoked')),
  CONSTRAINT principals_version_check CHECK (version >= 1));
ALTER TABLE core.principals OWNER TO agentdb_owner;
CREATE TABLE core.principal_identities (identity_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id), issuer text NOT NULL,
  subject text NOT NULL, key_id text NOT NULL, key_algorithm text NOT NULL, public_key_spki bytea,
  revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (issuer, subject), UNIQUE (issuer, key_id), CONSTRAINT principal_identities_issuer_check
    CHECK (issuer = lower(btrim(issuer)) AND char_length(issuer) BETWEEN 1 AND 512),
  CONSTRAINT principal_identities_subject_check
    CHECK (subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 512),
  CONSTRAINT principal_identities_key_id_check
    CHECK (key_id = btrim(key_id) AND char_length(key_id) BETWEEN 1 AND 128),
  CONSTRAINT principal_identities_pq_only_check CHECK (key_algorithm IN ('ML-DSA-65', 'ML-DSA-87')),
  CONSTRAINT principal_identities_pubkey_check
    CHECK (public_key_spki IS NULL OR octet_length(public_key_spki) BETWEEN 128 AND 8192));
CREATE INDEX principal_identities_principal_idx ON core.principal_identities (principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.principal_identities OWNER TO agentdb_owner;
CREATE TABLE core.agent_groups (tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  group_id uuid NOT NULL DEFAULT gen_random_uuid(), slug text NOT NULL,
  display_name text NOT NULL, description text,
  lifecycle text NOT NULL DEFAULT 'active', version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY (tenant_id, group_id),
  UNIQUE (tenant_id, slug), CONSTRAINT agent_groups_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9_-]{1,62}$'),
  CONSTRAINT agent_groups_lifecycle_check CHECK (lifecycle IN ('active', 'archived')),
  CONSTRAINT agent_groups_version_check CHECK (version >= 1));
ALTER TABLE core.agent_groups OWNER TO agentdb_owner;
SELECT core.apply_forced_rls('core.agent_groups');
CREATE POLICY agent_groups_isolation ON core.agent_groups USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
CREATE TABLE core.agent_group_members (tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  group_id uuid NOT NULL, principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(), revoked_at timestamptz,
  PRIMARY KEY (tenant_id, group_id, principal_id),
  FOREIGN KEY (tenant_id, group_id) REFERENCES core.agent_groups (tenant_id, group_id));
CREATE INDEX agent_group_members_principal_idx ON core.agent_group_members (tenant_id, principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.agent_group_members OWNER TO agentdb_owner;
SELECT core.apply_forced_rls('core.agent_group_members');
CREATE POLICY agent_group_members_isolation ON core.agent_group_members
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE TABLE core.memberships (tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  membership_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id), workspace_id uuid,
  role_name text NOT NULL, valid_from timestamptz NOT NULL DEFAULT clock_timestamp(),
  valid_until timestamptz, revoked_at timestamptz,
  version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY (tenant_id, membership_id),
  CONSTRAINT memberships_role_check
    CHECK (role_name IN ('tenant_admin', 'member', 'viewer', 'provisioner', 'auditor')),
  CONSTRAINT memberships_version_check CHECK (version >= 1),
  CONSTRAINT memberships_validity_check CHECK (valid_until IS NULL OR valid_until > valid_from),
  FOREIGN KEY (tenant_id, workspace_id) REFERENCES core.workspaces (tenant_id, workspace_id));
CREATE INDEX memberships_principal_active_idx ON core.memberships (tenant_id, principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.memberships OWNER TO agentdb_owner;
SELECT core.apply_forced_rls('core.memberships');
CREATE POLICY memberships_isolation ON core.memberships USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
CREATE TABLE core.operator_bootstrap (
  bootstrap_key text PRIMARY KEY CHECK (bootstrap_key = 'singleton'),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id), issuer text NOT NULL,
  subject text NOT NULL,
  key_algorithm text NOT NULL CHECK (key_algorithm IN ('ML-DSA-65', 'ML-DSA-87')),
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT operator_bootstrap_issuer_check
    CHECK (issuer = lower(btrim(issuer)) AND char_length(issuer) BETWEEN 1 AND 512),
  CONSTRAINT operator_bootstrap_subject_check
    CHECK (subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 512));
ALTER TABLE core.operator_bootstrap OWNER TO agentdb_owner;
CREATE TABLE core.capability_grants (tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  grant_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id), capability text NOT NULL,
  scope jsonb NOT NULL DEFAULT '{}'::jsonb, revoked_at timestamptz,
  version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY (tenant_id, grant_id),
  CONSTRAINT capability_grants_capability_check
    CHECK (capability = lower(btrim(capability)) AND capability ~ '^[a-z][a-z0-9._*-]{1,127}$'),
  CONSTRAINT capability_grants_scope_check CHECK (jsonb_typeof(scope) = 'object'),
  CONSTRAINT capability_grants_version_check CHECK (version >= 1));
CREATE INDEX capability_grants_principal_active_idx
  ON core.capability_grants (tenant_id, principal_id, capability) WHERE revoked_at IS NULL;
ALTER TABLE core.capability_grants OWNER TO agentdb_owner;
SELECT core.apply_forced_rls('core.capability_grants');
CREATE POLICY capability_grants_isolation ON core.capability_grants
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE FUNCTION core.notify_auth_revocation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  v_payload jsonb;
BEGIN
  v_payload := jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP,
    'principalId', COALESCE(to_jsonb(NEW) ->> 'principal_id', to_jsonb(OLD) ->> 'principal_id'),
    'tenantId', COALESCE(to_jsonb(NEW) ->> 'tenant_id', to_jsonb(OLD) ->> 'tenant_id'));
  PERFORM pg_notify('agentdb_revocation', v_payload::text);
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER principals_revocation_notify AFTER UPDATE OF status ON core.principals
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION core.notify_auth_revocation();
CREATE TRIGGER principal_identities_revocation_notify
  AFTER UPDATE OF revoked_at ON core.principal_identities
  FOR EACH ROW WHEN (NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
  EXECUTE FUNCTION core.notify_auth_revocation();
CREATE TRIGGER memberships_revocation_notify
  AFTER INSERT OR UPDATE OF role_name, revoked_at, valid_until ON core.memberships
  FOR EACH ROW EXECUTE FUNCTION core.notify_auth_revocation();
CREATE TRIGGER capability_grants_revocation_notify
  AFTER INSERT OR UPDATE OF capability, scope, revoked_at ON core.capability_grants
  FOR EACH ROW EXECUTE FUNCTION core.notify_auth_revocation();
CREATE TRIGGER agent_group_members_revocation_notify
  AFTER INSERT OR UPDATE OF revoked_at ON core.agent_group_members
  FOR EACH ROW EXECUTE FUNCTION core.notify_auth_revocation();
CREATE FUNCTION core.require_active_tenant(p_tenant_id uuid) RETURNS void LANGUAGE plpgsql STABLE
SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_lifecycle text;
BEGIN
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = p_tenant_id;
  IF v_lifecycle IS NULL THEN PERFORM core.fail_closed('not_found', 'tenant'); END IF;
  IF v_lifecycle <> 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
END $$;
CREATE FUNCTION core.claim_idempotency(p_tenant_id uuid, p_principal_id uuid, p_operation text,
  p_idempotency_key text, p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_row core.idempotency_records%ROWTYPE;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    PERFORM core.fail_closed('validation_failed', 'Idempotency-Key required');
  END IF;
  IF p_tenant_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM core.idempotency_records
   WHERE tenant_id = p_tenant_id AND principal_id = p_principal_id
     AND operation = p_operation AND idempotency_key = p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_row.request_sha256 <> p_request_hash THEN
      PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
    END IF;
    RETURN CASE WHEN v_row.status = 'completed' THEN v_row.response END;
  END IF;
  INSERT INTO core.idempotency_records (
    tenant_id, principal_id, operation, idempotency_key, request_sha256, expires_at) VALUES (
    p_tenant_id, p_principal_id, p_operation, p_idempotency_key, p_request_hash,
    clock_timestamp() + interval '24 hours');
  RETURN NULL;
END $$;
CREATE FUNCTION core.finish_idempotency(p_tenant_id uuid, p_principal_id uuid, p_operation text,
  p_idempotency_key text, p_status integer, p_body jsonb, p_resource_kind text,
  p_resource_id uuid) RETURNS void LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF p_tenant_id IS NULL THEN RETURN; END IF;
  UPDATE core.idempotency_records SET status = 'completed',
         http_status = p_status, response = p_body,
         resource_kind = p_resource_kind, resource_id = p_resource_id,
         updated_at = clock_timestamp() WHERE tenant_id = p_tenant_id
     AND principal_id = p_principal_id AND operation = p_operation
     AND idempotency_key = p_idempotency_key;
END $$;
CREATE FUNCTION core.record_tenant_event(p_tenant_id uuid, p_event_type text, p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_event uuid := gen_random_uuid();
  v_payload jsonb := COALESCE(p_payload, '{}'::jsonb);
BEGIN
  INSERT INTO core.events (
    tenant_id, event_id, event_type, actor_principal_id, request_id, payload, payload_sha256
  ) VALUES (p_tenant_id, v_event, p_event_type, core.current_principal_id(),
    NULLIF(current_setting('agentdb.request_id', true), ''),
    v_payload, sha256(convert_to(v_payload::text, 'UTF8')));
  RETURN v_event;
END $$;
CREATE FUNCTION core.begin_request(p_scope text, p_tenant_id uuid, p_principal_id uuid,
  p_request_id uuid, p_correlation_id uuid, p_attempt_id uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_kind text;
  v_status text;
  v_lifecycle text;
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('platform', 'tenant', 'worker')
     OR p_principal_id IS NULL OR p_request_id IS NULL OR p_correlation_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF core.current_scope() IS NOT NULL AND (core.current_scope() IS DISTINCT FROM p_scope
          OR core.current_tenant_id() IS DISTINCT FROM p_tenant_id
          OR core.current_principal_id() IS DISTINCT FROM p_principal_id) THEN
    PERFORM core.fail_closed('authentication_required', 'mismatched request context');
  END IF;
  PERFORM set_config('agentdb.scope', p_scope, true);
  PERFORM set_config('agentdb.tenant_id', COALESCE(p_tenant_id::text, ''), true);
  PERFORM set_config('agentdb.principal_id', p_principal_id::text, true);
  PERFORM set_config('agentdb.request_id', p_request_id::text, true);
  PERFORM set_config('agentdb.correlation_id', p_correlation_id::text, true);
  PERFORM set_config('agentdb.attempt_id', COALESCE(p_attempt_id::text, ''), true);
  SELECT kind, status INTO v_kind, v_status FROM core.principals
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
    IF NOT EXISTS (SELECT 1 FROM core.pool_workers w
       WHERE w.principal_id = p_principal_id AND w.status = 'active') THEN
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
    IF NOT EXISTS (SELECT 1 FROM core.memberships m
       WHERE m.tenant_id = p_tenant_id AND m.principal_id = p_principal_id
         AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
      PERFORM core.fail_closed('permission_denied', 'active membership required');
    END IF;
  END IF;
END $$;
CREATE FUNCTION core.switch_request_principal(p_principal_id uuid) RETURNS void LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog AS $$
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
  IF NOT EXISTS (SELECT 1 FROM core.memberships m
     WHERE m.tenant_id = v_tenant_id AND m.principal_id = p_principal_id
       AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
       AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
    PERFORM core.fail_closed('permission_denied', 'active membership required');
  END IF;
  PERFORM set_config('agentdb.principal_id', p_principal_id::text, true);
END $$;
CREATE FUNCTION core.cmd_create_tenant(p_tenant_id uuid, p_workspace_id uuid, p_slug text,
  p_display_name text, p_idempotency_key text, p_request_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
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
  PERFORM core.record_tenant_event(p_tenant_id, 'tenant.created', jsonb_build_object('slug', v_slug)
  );
  v_result := jsonb_build_object('tenantId', p_tenant_id,
    'workspaceId', p_workspace_id, 'slug', v_slug,
    'displayName', btrim(p_display_name), 'lifecycle', 'provisioning', 'version', 1);
  RETURN v_result;
END $$;
CREATE FUNCTION core.cmd_transition_tenant(p_tenant_id uuid,
  p_expected_version bigint, p_next_lifecycle text, p_event_type text, p_idempotency_key text,
  p_request_hash bytea) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_version bigint;
  v_lifecycle text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, 'admin.tenants.transition', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT version, lifecycle INTO v_version, v_lifecycle FROM core.tenants
   WHERE tenant_id = p_tenant_id FOR UPDATE;
  IF v_version IS NULL THEN PERFORM core.fail_closed('not_found', 'tenant'); END IF;
  IF p_expected_version IS DISTINCT FROM v_version THEN
    PERFORM core.fail_closed('version_conflict', 'tenant version');
  END IF;
  IF p_next_lifecycle = 'active' AND v_lifecycle NOT IN ('provisioning', 'suspended') THEN
    PERFORM core.fail_closed('invalid_transition', v_lifecycle);
  END IF;
  IF p_next_lifecycle = 'suspended' AND v_lifecycle <> 'active' THEN
    PERFORM core.fail_closed('invalid_transition', v_lifecycle);
  END IF;
  IF p_next_lifecycle = 'active' AND NOT EXISTS (SELECT 1 FROM core.workspaces
     WHERE tenant_id = p_tenant_id AND is_default AND lifecycle = 'active') THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  UPDATE core.tenants SET lifecycle = p_next_lifecycle,
         version = version + 1, updated_at = clock_timestamp() WHERE tenant_id = p_tenant_id;
  PERFORM core.record_tenant_event(
    p_tenant_id, p_event_type, jsonb_build_object('lifecycle', p_next_lifecycle));
  v_result := jsonb_build_object('tenantId', p_tenant_id,
    'lifecycle', p_next_lifecycle, 'version', v_version + 1);
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, 'admin.tenants.transition', p_idempotency_key, 200, v_result,
    'tenant', p_tenant_id);
  RETURN v_result;
END $$;
CREATE FUNCTION core.cmd_resolve_principal(p_principal_id uuid, p_identity_id uuid, p_issuer text,
  p_subject text, p_kind text, p_display_name text, p_idempotency_key text,
  p_request_hash bytea) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog AS $$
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
  SELECT i.principal_id, i.revoked_at, p.status INTO v_existing, v_revoked, v_status
    FROM core.principal_identities i JOIN core.principals p ON p.principal_id = i.principal_id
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
    identity_id, principal_id, issuer, subject, key_id, key_algorithm) VALUES (
    p_identity_id, p_principal_id, v_issuer, v_subject,
    'resolved:' || p_identity_id::text, 'ML-DSA-65');
  v_result := jsonb_build_object('principalId', p_principal_id, 'created', true);
  RETURN v_result;
END $$;
CREATE FUNCTION core.cmd_create_membership(p_tenant_id uuid,
  p_membership_id uuid, p_principal_id uuid, p_workspace_id uuid, p_role_name text,
  p_idempotency_key text, p_request_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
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
    IF NOT EXISTS (SELECT 1 FROM core.memberships m
       WHERE m.tenant_id = v_tenant AND m.principal_id = v_actor AND m.role_name = 'tenant_admin'
         AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())) THEN
      PERFORM core.fail_closed('permission_denied', 'tenant administrator required');
    END IF;
  ELSIF v_scope = 'platform' THEN
    v_tenant := p_tenant_id;
  ELSE
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  IF v_tenant IS NULL THEN PERFORM core.fail_closed('validation_failed', 'tenant required'); END IF;
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.memberships.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.principals WHERE principal_id = p_principal_id AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'principal');
  END IF;
  INSERT INTO core.memberships (tenant_id, membership_id, principal_id, workspace_id, role_name)
  VALUES (v_tenant, p_membership_id, p_principal_id, p_workspace_id, p_role_name);
  PERFORM core.record_tenant_event(v_tenant, 'membership.created',
    jsonb_build_object('role', p_role_name, 'principalId', p_principal_id));
  v_result := jsonb_build_object('membershipId', p_membership_id,
    'principalId', p_principal_id, 'role', p_role_name, 'version', 1);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.memberships.create', p_idempotency_key, 201, v_result,
    'membership', p_membership_id);
  RETURN v_result;
END $$;
CREATE FUNCTION core.capability_grant_resource(g core.capability_grants) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('tenantId',g.tenant_id,'grantId',g.grant_id,
  'principalId',g.principal_id,'capability',g.capability,'scope',g.scope,
  'version',g.version,'createdAt',g.created_at,'updatedAt',g.updated_at,'revokedAt',g.revoked_at);
$$;
CREATE FUNCTION core.require_grant_admin(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('platform');
 PERFORM 1 FROM core.principals WHERE principal_id=core.current_principal_id()
   AND kind='platform_admin' AND status='active';
 IF NOT FOUND THEN
  PERFORM core.fail_closed('permission_denied','grant administrator'); END IF;
 PERFORM 1 FROM core.tenants WHERE tenant_id=p_tenant;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','tenant'); END IF;
END $$;
CREATE FUNCTION core.resolve_grant_target(p_tenant uuid,p_principal uuid,p_installation uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE target uuid;
BEGIN
 IF (p_principal IS NULL)=(p_installation IS NULL) THEN
  PERFORM core.fail_closed('validation_failed','exactly one grant target'); END IF;
 IF p_installation IS NOT NULL THEN
  SELECT principal_id INTO target FROM core.agent_installations
   WHERE tenant_id=p_tenant AND installation_id=p_installation AND lifecycle='active';
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','installation'); END IF;
  IF (SELECT count(*) FROM core.agent_installations WHERE tenant_id=p_tenant
    AND principal_id=target AND lifecycle='active')>1 THEN
   PERFORM core.fail_closed('validation_failed','shared principal requires explicit principal target'); END IF;
 ELSE target:=p_principal;
  PERFORM 1 FROM core.memberships WHERE tenant_id=p_tenant
   AND principal_id=target AND revoked_at IS NULL AND valid_from<=clock_timestamp()
   AND (valid_until IS NULL OR valid_until>clock_timestamp());
  IF NOT FOUND THEN
   PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
    AND principal_id=target AND lifecycle='active';
   IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','grant target tenant membership'); END IF;
  END IF;
 END IF;
 PERFORM 1 FROM core.principals WHERE principal_id=target AND status='active';
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','principal'); END IF;
 RETURN target;
END $$;
CREATE FUNCTION core.validate_invocation_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_capability IS NULL OR length(p_capability)>128
  OR p_capability !~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'
  OR p_scope IS NULL OR jsonb_typeof(p_scope)<>'object'
  OR (p_scope<>'{}'::jsonb AND (jsonb_typeof(p_scope->'moduleKey') IS DISTINCT FROM 'string'
   OR (p_scope->>'moduleKey') !~ '^[a-z][a-z0-9._-]{1,95}$'
   OR p_scope<>jsonb_build_object('moduleKey',p_scope->>'moduleKey'))) THEN
  PERFORM core.fail_closed('validation_failed','capability or supported scope'); END IF;
 IF p_scope='{}'::jsonb THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM core.tenant_module_installations t
  JOIN core.modules m ON m.module_key=t.module_key AND m.publication_authority='approved_first_party'
  JOIN core.module_versions v ON v.module_key=t.module_key AND v.version=t.module_version
   AND v.artifact_sha256=t.artifact_sha256
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v.manifest->'exports')='array'
   THEN v.manifest->'exports' ELSE '[]'::jsonb END) e
  JOIN core.agent_installations i ON i.tenant_id=t.tenant_id AND i.principal_id=p_principal
   AND i.lifecycle='active' JOIN core.agent_installation_modules a ON a.tenant_id=i.tenant_id
   AND a.installation_id=i.installation_id AND a.module_key=t.module_key
  WHERE t.tenant_id=p_tenant AND t.module_key=p_scope->>'moduleKey' AND t.status='active'
   AND e->>'capability'=p_capability
   AND (e->>'kind' NOT IN('query','command') OR e->>'internal'='true'
    OR (e->'callerKinds' ? 'fenced_worker' AND a.approved_exports @> jsonb_build_array(
     jsonb_build_object('key',e->>'key','kind',e->>'kind','exportVersion',e->>'version',
      'contractId',e->>'contractId'))))) THEN
  PERFORM core.fail_closed('permission_denied','module grant target or export'); END IF;
END $$;
CREATE FUNCTION core.validate_grant_scope_before_messages(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE field text; stamp timestamptz;
BEGIN
 IF p_scope IS NULL OR jsonb_typeof(p_scope)<>'object' OR p_capability IS NULL THEN
  PERFORM core.fail_closed('validation_failed','capability or supported scope'); END IF;
 IF p_scope ? 'installationId' THEN
  IF p_capability NOT IN ('agent.settings.read','agent.settings.write')
   OR jsonb_typeof(p_scope->'installationId') IS DISTINCT FROM 'string'
   OR p_scope->>'installationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR p_scope<>jsonb_build_object('installationId',p_scope->>'installationId') THEN
   PERFORM core.fail_closed('validation_failed','installation settings scope'); END IF;
  PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
   AND installation_id=(p_scope->>'installationId')::uuid AND lifecycle='active';
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','settings installation'); END IF;
  RETURN;
 END IF;
 IF NOT (p_scope ? 'objectId') THEN
  PERFORM core.validate_invocation_grant_scope(p_tenant,p_principal,p_capability,p_scope);
  RETURN;
 END IF;
 IF p_capability NOT IN ('object.read','object.events.read')
  OR jsonb_typeof(p_scope->'objectId') IS DISTINCT FROM 'string'
  OR p_scope->>'objectId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_scope) k
   WHERE k NOT IN ('objectId','purpose','maxClassification','validFrom','validUntil'))
  OR (p_scope ? 'purpose' AND (jsonb_typeof(p_scope->'purpose') IS DISTINCT FROM 'string'
   OR p_scope->>'purpose' !~ '^[a-z][a-z0-9._:-]{0,127}$'))
  OR (p_scope ? 'maxClassification' AND (jsonb_typeof(p_scope->'maxClassification') IS DISTINCT FROM 'string'
   OR p_scope->>'maxClassification' NOT IN ('public','internal','confidential','restricted'))) THEN
  PERFORM core.fail_closed('validation_failed','object effect scope'); END IF;
 FOREACH field IN ARRAY ARRAY['validFrom','validUntil'] LOOP
  IF p_scope ? field THEN
   IF jsonb_typeof(p_scope->field) IS DISTINCT FROM 'string'
    OR p_scope->>field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
    OR NOT pg_input_is_valid(p_scope->>field,'timestamptz') THEN
    PERFORM core.fail_closed('validation_failed','canonical UTC object validity'); END IF;
   stamp:=(p_scope->>field)::timestamptz;
   IF to_char(stamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>p_scope->>field THEN
    PERFORM core.fail_closed('validation_failed','canonical UTC object validity'); END IF;
  END IF;
 END LOOP;
 IF p_scope ? 'validFrom' AND p_scope ? 'validUntil'
  AND (p_scope->>'validFrom')::timestamptz >= (p_scope->>'validUntil')::timestamptz THEN
  PERFORM core.fail_closed('validation_failed','object validity interval'); END IF;
 PERFORM 1 FROM core.artifacts WHERE tenant_id=p_tenant
  AND artifact_id=(p_scope->>'objectId')::uuid;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','effect object'); END IF;
END $$;
CREATE FUNCTION core.validate_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_scope ? 'recipientId' OR p_capability IN('messages.send','messages.read','messages.cancel') THEN
  IF p_capability NOT IN('messages.send','messages.read','messages.cancel')
   OR jsonb_typeof(p_scope->'recipientId') IS DISTINCT FROM 'string'
   OR length(p_scope->>'recipientId') NOT BETWEEN 1 AND 256
   OR p_scope<>jsonb_build_object('recipientId',p_scope->>'recipientId') THEN
   PERFORM core.fail_closed('validation_failed','message recipient scope'); END IF;
 ELSE PERFORM core.validate_grant_scope_before_messages(p_tenant,p_principal,p_capability,p_scope);
 END IF;
END; $$;
CREATE FUNCTION core.record_capability_grant_change(g core.capability_grants,p_type text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.record_tenant_event(g.tenant_id,p_type,core.capability_grant_resource(g));
END $$;
CREATE FUNCTION core.cmd_grant_capability(p_tenant uuid,p_principal uuid,p_installation uuid,
 p_capability text,p_scope jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE replay jsonb; target uuid; g core.capability_grants; result jsonb;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 PERFORM core.require_active_tenant(p_tenant);
 IF p_key IS NULL OR length(p_key)<1 OR length(p_key)>256 OR p_key~'[[:cntrl:]]' THEN
  PERFORM core.fail_closed('validation_failed','idempotency key'); END IF;
 replay:=core.claim_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.create',p_key,p_hash);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 target:=core.resolve_grant_target(p_tenant,p_principal,p_installation);
 PERFORM core.validate_grant_scope(p_tenant,target,p_capability,p_scope);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||target::text||p_capability||p_scope::text,0));
 IF EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=p_tenant AND principal_id=target
   AND capability=p_capability AND scope=p_scope AND revoked_at IS NULL) THEN
  PERFORM core.fail_closed('version_conflict','equivalent grant active'); END IF;
 INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
  VALUES(p_tenant,gen_random_uuid(),target,p_capability,p_scope) RETURNING * INTO g;
 PERFORM core.record_capability_grant_change(g,'capability.granted');
 result:=core.capability_grant_resource(g);
 PERFORM core.finish_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.create',
  p_key,201,result,'capability_grant',g.grant_id);
 RETURN result;
END $$;
CREATE FUNCTION core.cmd_revoke_capability(p_tenant uuid,p_grant uuid,p_version bigint,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE replay jsonb; g core.capability_grants; result jsonb;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 IF p_version IS NULL OR p_version<1 THEN PERFORM core.fail_closed('validation_failed','expected version'); END IF;
 IF p_key IS NULL OR length(p_key)<1 OR length(p_key)>256 OR p_key~'[[:cntrl:]]' THEN
  PERFORM core.fail_closed('validation_failed','idempotency key'); END IF;
 replay:=core.claim_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.revoke',p_key,p_hash);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 SELECT * INTO g FROM core.capability_grants WHERE tenant_id=p_tenant AND grant_id=p_grant FOR UPDATE;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','grant'); END IF;
 IF g.version<>p_version OR g.revoked_at IS NOT NULL THEN
  PERFORM core.fail_closed('version_conflict','grant changed or revoked'); END IF;
 UPDATE core.capability_grants SET revoked_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1
  WHERE tenant_id=p_tenant AND grant_id=p_grant RETURNING * INTO g;
 PERFORM core.record_capability_grant_change(g,'capability.revoked');
 result:=core.capability_grant_resource(g);
 PERFORM core.finish_idempotency(p_tenant,core.current_principal_id(),'admin.capability-grants.revoke',
  p_key,200,result,'capability_grant',g.grant_id);
 RETURN result;
END $$;
CREATE FUNCTION core.list_capability_grants(p_tenant uuid,p_limit integer,p_after uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 IF p_limit IS NULL OR p_limit<1 OR p_limit>100 THEN PERFORM core.fail_closed('validation_failed','limit'); END IF;
 WITH page AS (SELECT g.* FROM core.capability_grants g WHERE tenant_id=p_tenant
  AND (p_after IS NULL OR grant_id>p_after) ORDER BY grant_id LIMIT p_limit+1),
 selected AS (SELECT * FROM page ORDER BY grant_id LIMIT p_limit)
 SELECT jsonb_build_object('items',COALESCE((SELECT jsonb_agg(core.capability_grant_resource(s::core.capability_grants)
  ORDER BY s.grant_id) FROM selected s),'[]'::jsonb),'nextCursor',CASE WHEN
  (SELECT count(*) FROM page)>p_limit THEN (SELECT grant_id FROM selected ORDER BY grant_id DESC LIMIT 1) ELSE NULL END)
 INTO result;
 RETURN result;
END $$;
CREATE FUNCTION core.require_message_capability(p_recipient text,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF p_action NOT IN('send','read','cancel') THEN PERFORM core.fail_closed('permission_denied','message action'); END IF;
 PERFORM g.grant_id FROM core.principals x JOIN core.memberships m ON m.principal_id=x.principal_id
  JOIN core.capability_grants g ON g.principal_id=x.principal_id AND g.tenant_id=m.tenant_id
  WHERE x.principal_id=p AND x.status='active' AND m.tenant_id=t AND m.revoked_at IS NULL
   AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
   AND g.capability='messages.'||p_action AND g.revoked_at IS NULL
   AND g.scope=jsonb_build_object('recipientId',p_recipient);
 IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','message recipient'); END IF;
END; $$;
CREATE FUNCTION core.bootstrap_operator(p_issuer text, p_subject text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_receipt core.operator_bootstrap%ROWTYPE;
  v_admin constant uuid := '11111111-1111-1111-1111-111111111111';
  v_identity uuid := gen_random_uuid();
  v_scope text := current_setting('agentdb.scope', true);
  v_untouched boolean;
BEGIN
  IF p_issuer IS NULL OR p_subject IS NULL OR p_issuer<>lower(btrim(p_issuer))
     OR p_issuer !~ '^https://[^/@?#[:space:]]+(:[0-9]+)?(/[^?#[:space:]]*)?$'
     OR char_length(p_issuer)>512 OR char_length(p_subject) NOT BETWEEN 1 AND 512
     OR p_subject<>btrim(p_subject) THEN
    PERFORM core.fail_closed('validation_failed', 'invalid bootstrap binding');
  END IF;
  LOCK TABLE core.operator_bootstrap, core.tenants, core.principals,
    core.principal_identities, core.memberships, core.publishers IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO v_receipt FROM core.operator_bootstrap WHERE bootstrap_key='singleton';
  IF FOUND THEN
    IF v_receipt.issuer<>p_issuer OR v_receipt.subject<>p_subject OR NOT EXISTS (
      SELECT 1 FROM core.principal_identities i JOIN core.principals p USING (principal_id)
      WHERE i.issuer=p_issuer AND i.subject=p_subject
        AND i.principal_id=v_receipt.principal_id AND i.revoked_at IS NULL
        AND p.kind='platform_admin' AND p.status='active') THEN
      PERFORM core.fail_closed('version_conflict', 'bootstrap binding differs or is revoked');
    END IF;
    RETURN jsonb_build_object('principalId',v_receipt.principal_id,'completedAt',v_receipt.completed_at);
  END IF;
  PERFORM set_config('agentdb.scope', 'platform', true);
  v_untouched := NOT EXISTS (SELECT 1 FROM core.tenants) AND NOT EXISTS (SELECT 1 FROM core.memberships)
     AND NOT EXISTS (SELECT 1 FROM core.publishers) AND NOT EXISTS (SELECT 1 FROM core.principals)
     AND NOT EXISTS (SELECT 1 FROM core.principal_identities);
  PERFORM set_config('agentdb.scope', COALESCE(v_scope, ''), true);
  IF NOT v_untouched THEN
    PERFORM core.fail_closed('invalid_transition', 'bootstrap requires an untouched installation');
  END IF;
  INSERT INTO core.principals(principal_id,kind,display_name,status)
    VALUES(v_admin,'platform_admin','Platform operator','active');
  INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject,key_id,key_algorithm)
    VALUES(v_identity,v_admin,p_issuer,p_subject,'bootstrap:'||v_identity::text,'ML-DSA-65');
  INSERT INTO core.operator_bootstrap(bootstrap_key,principal_id,issuer,subject,key_algorithm)
    VALUES('singleton',v_admin,p_issuer,p_subject,'ML-DSA-65') RETURNING * INTO v_receipt;
  RETURN jsonb_build_object('principalId',v_receipt.principal_id,'completedAt',v_receipt.completed_at);
END $$;
CREATE FUNCTION core.guard_runtime_capability_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF current_user IN ('agentdb_api', 'agentdb_coordinator')
     AND NOT (jsonb_typeof(NEW.scope) = 'object' AND jsonb_typeof(NEW.scope->'moduleKey') = 'string'
       AND NEW.scope = jsonb_build_object('moduleKey', NEW.scope->>'moduleKey')
       AND core.current_scope() = 'platform'
       AND EXISTS (SELECT FROM core.principals WHERE principal_id = core.current_principal_id()
         AND kind = 'platform_admin' AND status = 'active')) THEN
    PERFORM core.fail_closed('permission_denied', 'capability grant administration');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER capability_grants_runtime_insert BEFORE INSERT ON core.capability_grants
  FOR EACH ROW EXECUTE FUNCTION core.guard_runtime_capability_grant();
CREATE FUNCTION core.bootstrap_local_test_admin() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  LOCK TABLE core.principals, core.principal_identities IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM core.principals) THEN RETURN; END IF;
  INSERT INTO core.principals (principal_id, kind, display_name)
  VALUES ('11111111-1111-4111-8111-111111111111', 'platform_admin', 'Local test administrator');
  INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
  VALUES ('11111111-1111-4111-8111-111111111111', 'agentdb.local', 'platform-admin',
    'local-test-admin', 'ML-DSA-65');
END $$;
-- Tenant offboarding allowance for guard triggers: true only inside core.cmd_delete_tenant
-- (current_user agentdb_owner, the transaction-local agentdb.tenant_purge naming this tenant,
-- and the tenant in 'deleting'). Guards consult it instead of being switched off.
CREATE FUNCTION core.tenant_purge_allows(p_tenant_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_tenant_id IS NULL OR current_user <> 'agentdb_owner'
     OR NULLIF(current_setting('agentdb.tenant_purge', true), '') IS DISTINCT FROM p_tenant_id::text THEN
    RETURN false;
  END IF;
  RETURN EXISTS (SELECT FROM core.tenants t WHERE t.tenant_id = p_tenant_id AND t.lifecycle = 'deleting');
END $$;
ALTER FUNCTION core.tenant_purge_allows(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_allows(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_allows(uuid) TO agentdb_api, agentdb_coordinator;

-- Tenant offboarding (data-protection deletion). Platform administrator only, and only for a
-- suspended tenant. Deletes every row of every core table that carries tenant_id, children
-- before parents (derived from the foreign keys, so tables of later files are covered
-- without a list here). core.events rows stay as payload-free tombstones: payload_sha256
-- and the Merkle batch link are kept, so sealed batches (core.event_merkle_batches, kept)
-- stay verifiable. The tenant row stays as 'deleted' (its slug becomes free) and anchors the
-- tombstones and the audit event. Guard triggers stay on: immutability and retention guards
-- allow this tenant's rows through core.tenant_purge_allows, and no table is locked or altered.
CREATE FUNCTION core.cmd_delete_tenant(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_left regclass[]; v_next regclass[]; v_t regclass; v_n bigint; v_rows bigint := 0;
  v_events bigint; v_version bigint; v_broken oid[] := '{}'; v_fk record;
BEGIN
  PERFORM core.require_scope('platform');
  IF NOT EXISTS (SELECT FROM core.principals WHERE principal_id = core.current_principal_id()
      AND kind = 'platform_admin' AND status = 'active') THEN
    PERFORM core.fail_closed('permission_denied', 'platform administrator required');
  END IF;
  SELECT version INTO v_version FROM core.tenants
   WHERE tenant_id = p_tenant_id AND lifecycle = 'suspended' FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM core.fail_closed(CASE WHEN EXISTS (SELECT FROM core.tenants WHERE tenant_id = p_tenant_id)
      THEN 'invalid_transition' ELSE 'not_found' END, 'tenant must be suspended');
  END IF;
  UPDATE core.tenants SET lifecycle = 'deleting', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id;
  PERFORM set_config('agentdb.tenant_purge', p_tenant_id::text, true);
  SELECT array_agg(c.oid::regclass) INTO v_left
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
   WHERE n.nspname = 'core' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     AND c.oid NOT IN ('core.tenants'::regclass, 'core.events'::regclass,
                       'core.event_merkle_batches'::regclass);
  WHILE cardinality(v_left) > 0 LOOP
    SELECT array_agg(t) INTO v_next FROM unnest(v_left) t WHERE NOT EXISTS (
      SELECT FROM pg_catalog.pg_constraint k WHERE k.contype = 'f' AND k.confrelid = t
        AND k.conrelid <> t AND k.conrelid = ANY (v_left) AND k.conparentid = 0
        AND k.oid <> ALL (v_broken));
    IF v_next IS NULL THEN
      FOR v_fk IN SELECT k.oid, k.conrelid::regclass AS tbl,
               string_agg(format('%I = NULL', a.attname), ', ') AS sets FROM pg_catalog.pg_constraint k
          JOIN pg_catalog.pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
         WHERE k.contype = 'f' AND k.conrelid = ANY (v_left) AND k.confrelid = ANY (v_left)
           AND k.conrelid <> k.confrelid AND k.conparentid = 0 AND k.oid <> ALL (v_broken)
           AND a.attname <> 'tenant_id' GROUP BY k.oid, k.conrelid
        HAVING bool_and(NOT a.attnotnull) LOOP
        EXECUTE format('UPDATE %s SET %s WHERE tenant_id = $1', v_fk.tbl, v_fk.sets) USING p_tenant_id;
        v_broken := v_broken || v_fk.oid;
      END LOOP;
      IF NOT FOUND THEN
        PERFORM core.fail_closed('internal_error', 'tenant tables form a foreign key cycle');
      END IF;
      CONTINUE;
    END IF;
    FOREACH v_t IN ARRAY v_next LOOP
      EXECUTE format('DELETE FROM %s WHERE tenant_id = $1', v_t) USING p_tenant_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_rows := v_rows + v_n;
    END LOOP;
    v_left := ARRAY(SELECT t FROM unnest(v_left) t WHERE t <> ALL (v_next));
  END LOOP;
  UPDATE core.events SET payload = '{}'::jsonb, config_fingerprint = '{}'::jsonb,
         source_identity = NULL, request_id = NULL
   WHERE tenant_id = p_tenant_id AND (payload <> '{}'::jsonb OR config_fingerprint <> '{}'::jsonb
     OR source_identity IS NOT NULL OR request_id IS NOT NULL);
  GET DIAGNOSTICS v_events = ROW_COUNT;
  PERFORM set_config('agentdb.tenant_purge', '', true);
  UPDATE core.tenants SET lifecycle = 'deleted', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id;
  PERFORM core.record_tenant_event(p_tenant_id, 'tenant.deleted', '{}'::jsonb);
  RETURN jsonb_build_object('tenantId', p_tenant_id, 'lifecycle', 'deleted',
    'version', v_version + 2, 'deletedRows', v_rows, 'tombstonedEvents', v_events);
END $$;
DO $own$ DECLARE f regprocedure; BEGIN FOREACH f IN ARRAY ARRAY[
  'core.notify_auth_revocation()', 'core.require_active_tenant(uuid)',
  'core.claim_idempotency(uuid, uuid, text, text, bytea)',
  'core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid)',
  'core.record_tenant_event(uuid, text, jsonb)',
  'core.begin_request(text, uuid, uuid, uuid, uuid, uuid)', 'core.switch_request_principal(uuid)',
  'core.cmd_create_tenant(uuid, uuid, text, text, text, bytea)',
  'core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea)',
  'core.cmd_resolve_principal(uuid, uuid, text, text, text, text, text, bytea)',
  'core.cmd_create_membership(uuid, uuid, uuid, uuid, text, text, bytea)',
  'core.capability_grant_resource(core.capability_grants)', 'core.require_grant_admin(uuid)',
  'core.resolve_grant_target(uuid, uuid, uuid)',
  'core.validate_invocation_grant_scope(uuid, uuid, text, jsonb)',
  'core.validate_grant_scope_before_messages(uuid, uuid, text, jsonb)',
  'core.validate_grant_scope(uuid, uuid, text, jsonb)',
  'core.record_capability_grant_change(core.capability_grants, text)',
  'core.cmd_grant_capability(uuid, uuid, uuid, text, jsonb, text, bytea)',
  'core.cmd_revoke_capability(uuid, uuid, bigint, text, bytea)',
  'core.list_capability_grants(uuid, integer, uuid)', 'core.require_message_capability(text, text)',
  'core.bootstrap_operator(text, text)', 'core.guard_runtime_capability_grant()',
  'core.bootstrap_local_test_admin()', 'core.cmd_delete_tenant(uuid)']::regprocedure[] LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner', f); END LOOP; END $own$;
REVOKE ALL ON FUNCTION core.notify_auth_revocation(), core.require_active_tenant(uuid),
  core.claim_idempotency(uuid, uuid, text, text, bytea),
  core.finish_idempotency(uuid, uuid, text, text, integer, jsonb, text, uuid),
  core.record_tenant_event(uuid, text, jsonb),
  core.begin_request(text, uuid, uuid, uuid, uuid, uuid), core.switch_request_principal(uuid),
  core.cmd_create_tenant(uuid, uuid, text, text, text, bytea),
  core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea),
  core.cmd_resolve_principal(uuid, uuid, text, text, text, text, text, bytea),
  core.cmd_create_membership(uuid, uuid, uuid, uuid, text, text, bytea),
  core.capability_grant_resource(core.capability_grants), core.require_grant_admin(uuid),
  core.resolve_grant_target(uuid, uuid, uuid),
  core.validate_invocation_grant_scope(uuid, uuid, text, jsonb),
  core.validate_grant_scope_before_messages(uuid, uuid, text, jsonb),
  core.validate_grant_scope(uuid, uuid, text, jsonb),
  core.record_capability_grant_change(core.capability_grants, text),
  core.cmd_grant_capability(uuid, uuid, uuid, text, jsonb, text, bytea),
  core.cmd_revoke_capability(uuid, uuid, bigint, text, bytea),
  core.list_capability_grants(uuid, integer, uuid), core.require_message_capability(text, text),
  core.bootstrap_operator(text, text), core.guard_runtime_capability_grant(),
  core.bootstrap_local_test_admin(), core.cmd_delete_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_active_tenant(uuid),
  core.begin_request(text, uuid, uuid, uuid, uuid, uuid), core.switch_request_principal(uuid),
  core.cmd_create_tenant(uuid, uuid, text, text, text, bytea),
  core.cmd_transition_tenant(uuid, bigint, text, text, text, bytea),
  core.cmd_resolve_principal(uuid, uuid, text, text, text, text, text, bytea),
  core.cmd_create_membership(uuid, uuid, uuid, uuid, text, text, bytea) TO agentdb_api, agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.switch_request_principal(uuid) TO agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.cmd_grant_capability(uuid, uuid, uuid, text, jsonb, text, bytea),
  core.cmd_revoke_capability(uuid, uuid, bigint, text, bytea),
  core.list_capability_grants(uuid, integer, uuid), core.bootstrap_local_test_admin(),
  core.cmd_delete_tenant(uuid) TO agentdb_api;
GRANT EXECUTE ON FUNCTION
  core.require_message_capability(text, text) TO agentdb_api, agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.bootstrap_operator(text, text) TO agentdb_migrator;
REVOKE ALL ON TABLE core.tenants, core.workspaces, core.principals, core.principal_identities,
  core.agent_groups, core.agent_group_members, core.memberships, core.operator_bootstrap,
  core.capability_grants FROM PUBLIC;
GRANT SELECT ON TABLE core.tenants, core.workspaces, core.principals, core.principal_identities,
  core.agent_groups, core.agent_group_members, core.memberships, core.operator_bootstrap,
  core.capability_grants TO agentdb_api, agentdb_coordinator;
