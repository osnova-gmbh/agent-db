-- Baseline 2: Tenants, workspaces, agent groups, memberships, capability grants,
-- operator bootstrap, and post-quantum-only principal identities (ML-DSA-65 / ML-DSA-87).

CREATE TABLE core.tenants (
  tenant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  display_name text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  external_revision bigint,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT tenants_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT tenants_display_name_check
    CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 256),
  CONSTRAINT tenants_lifecycle_check
    CHECK (lifecycle IN ('provisioning', 'active', 'suspended', 'deleting', 'deleted')),
  CONSTRAINT tenants_version_check CHECK (version >= 1),
  CONSTRAINT tenants_external_revision_check
    CHECK (external_revision IS NULL OR external_revision >= 0)
);
CREATE UNIQUE INDEX tenants_slug_live_uidx
  ON core.tenants (slug)
  WHERE lifecycle <> 'deleted';
ALTER TABLE core.tenants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenants FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.tenants TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.tenants');
CREATE POLICY tenants_isolation ON core.tenants
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.workspaces (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  workspace_id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  display_name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, workspace_id),
  UNIQUE (tenant_id, slug),
  CONSTRAINT workspaces_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT workspaces_lifecycle_check CHECK (lifecycle IN ('active', 'suspended')),
  CONSTRAINT workspaces_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX workspaces_one_active_default_uidx
  ON core.workspaces (tenant_id)
  WHERE is_default AND lifecycle = 'active';
ALTER TABLE core.workspaces OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.workspaces FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.workspaces TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.workspaces');
CREATE POLICY workspaces_isolation ON core.workspaces
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.principals (
  principal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT principals_kind_check
    CHECK (kind IN ('user', 'agent', 'service', 'platform_admin')),
  CONSTRAINT principals_status_check CHECK (status IN ('active', 'revoked')),
  CONSTRAINT principals_version_check CHECK (version >= 1)
);
ALTER TABLE core.principals OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.principals FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.principals TO agentdb_api, agentdb_coordinator;

-- Strictly post-quantum principal identities: only FIPS 204 ML-DSA-65 and ML-DSA-87.
-- Classical algorithms (RS256, ES256, EdDSA, HS256, etc.) are physically rejected.
CREATE TABLE core.principal_identities (
  identity_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  issuer text NOT NULL,
  subject text NOT NULL,
  key_id text NOT NULL,
  key_algorithm text NOT NULL,
  public_key_spki bytea,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (issuer, subject),
  UNIQUE (issuer, key_id),
  CONSTRAINT principal_identities_issuer_check
    CHECK (issuer = lower(btrim(issuer)) AND char_length(issuer) BETWEEN 1 AND 512),
  CONSTRAINT principal_identities_subject_check
    CHECK (subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 512),
  CONSTRAINT principal_identities_key_id_check
    CHECK (key_id = btrim(key_id) AND char_length(key_id) BETWEEN 1 AND 128),
  CONSTRAINT principal_identities_pq_only_check
    CHECK (key_algorithm IN ('ML-DSA-65', 'ML-DSA-87')),
  CONSTRAINT principal_identities_pubkey_check
    CHECK (public_key_spki IS NULL OR octet_length(public_key_spki) BETWEEN 128 AND 8192)
);
CREATE INDEX principal_identities_principal_idx
  ON core.principal_identities (principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.principal_identities OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.principal_identities FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.principal_identities TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.agent_groups (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  group_id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  display_name text NOT NULL,
  description text,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, group_id),
  UNIQUE (tenant_id, slug),
  CONSTRAINT agent_groups_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9_-]{1,62}$'),
  CONSTRAINT agent_groups_lifecycle_check CHECK (lifecycle IN ('active', 'archived')),
  CONSTRAINT agent_groups_version_check CHECK (version >= 1)
);
ALTER TABLE core.agent_groups OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_groups FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_groups TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_groups');
CREATE POLICY agent_groups_isolation ON core.agent_groups
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.agent_group_members (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  group_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY (tenant_id, group_id, principal_id),
  FOREIGN KEY (tenant_id, group_id) REFERENCES core.agent_groups (tenant_id, group_id)
);
CREATE INDEX agent_group_members_principal_idx
  ON core.agent_group_members (tenant_id, principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.agent_group_members OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_group_members FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_group_members TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_group_members');
CREATE POLICY agent_group_members_isolation ON core.agent_group_members
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.memberships (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  membership_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  workspace_id uuid,
  role_name text NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT clock_timestamp(),
  valid_until timestamptz,
  revoked_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, membership_id),
  CONSTRAINT memberships_role_check
    CHECK (role_name IN ('tenant_admin', 'member', 'viewer', 'provisioner', 'auditor')),
  CONSTRAINT memberships_version_check CHECK (version >= 1),
  CONSTRAINT memberships_validity_check CHECK (valid_until IS NULL OR valid_until > valid_from),
  FOREIGN KEY (tenant_id, workspace_id) REFERENCES core.workspaces (tenant_id, workspace_id)
);
CREATE INDEX memberships_principal_active_idx
  ON core.memberships (tenant_id, principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.memberships OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.memberships FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.memberships TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.memberships');
CREATE POLICY memberships_isolation ON core.memberships
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.operator_bootstrap (
  bootstrap_key text PRIMARY KEY CHECK (bootstrap_key = 'singleton'),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  issuer text NOT NULL,
  subject text NOT NULL,
  key_algorithm text NOT NULL CHECK (key_algorithm IN ('ML-DSA-65', 'ML-DSA-87')),
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT operator_bootstrap_issuer_check
    CHECK (issuer = lower(btrim(issuer)) AND char_length(issuer) BETWEEN 1 AND 512),
  CONSTRAINT operator_bootstrap_subject_check
    CHECK (subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 512)
);
ALTER TABLE core.operator_bootstrap OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.operator_bootstrap FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.operator_bootstrap TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.capability_grants (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  grant_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  capability text NOT NULL,
  scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  revoked_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, grant_id),
  CONSTRAINT capability_grants_capability_check
    CHECK (capability = lower(btrim(capability)) AND capability ~ '^[a-z][a-z0-9._*-]{1,127}$'),
  CONSTRAINT capability_grants_scope_check CHECK (jsonb_typeof(scope) = 'object'),
  CONSTRAINT capability_grants_version_check CHECK (version >= 1)
);
CREATE INDEX capability_grants_principal_active_idx
  ON core.capability_grants (tenant_id, principal_id, capability)
  WHERE revoked_at IS NULL;
ALTER TABLE core.capability_grants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.capability_grants FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.capability_grants TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.capability_grants');
CREATE POLICY capability_grants_isolation ON core.capability_grants
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Instant cache invalidation channel for in-process auth/grant caches (zero Redis).
CREATE FUNCTION core.notify_auth_revocation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_payload jsonb;
BEGIN
  v_payload := jsonb_build_object(
    'table', TG_TABLE_NAME,
    'op', TG_OP,
    'principalId', COALESCE(to_jsonb(NEW) ->> 'principal_id', to_jsonb(OLD) ->> 'principal_id'),
    'tenantId', COALESCE(to_jsonb(NEW) ->> 'tenant_id', to_jsonb(OLD) ->> 'tenant_id')
  );
  PERFORM pg_notify('agentdb_revocation', v_payload::text);
  RETURN COALESCE(NEW, OLD);
END;
$$;
ALTER FUNCTION core.notify_auth_revocation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.notify_auth_revocation() FROM PUBLIC;

CREATE TRIGGER principals_revocation_notify
  AFTER UPDATE OF status ON core.principals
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
