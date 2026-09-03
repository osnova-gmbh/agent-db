-- M1 identity tables and transaction-local request context.
-- Tenant rows carry tenant_id. Principals are platform identity; access is membership.

CREATE TABLE core.tenants (
  tenant_id uuid PRIMARY KEY,
  slug text NOT NULL,
  display_name text NOT NULL,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  external_revision bigint,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT tenants_slug_check CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT tenants_lifecycle_check
    CHECK (lifecycle IN ('provisioning', 'active', 'suspended', 'deleting', 'deleted')),
  CONSTRAINT tenants_version_check CHECK (version >= 1),
  CONSTRAINT tenants_external_revision_check CHECK (external_revision IS NULL OR external_revision >= 0)
);
CREATE UNIQUE INDEX tenants_slug_live_uidx ON core.tenants (slug)
  WHERE lifecycle <> 'deleted';
CREATE INDEX tenants_tenant_id_idx ON core.tenants (tenant_id);
ALTER TABLE core.tenants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenants FROM PUBLIC;
GRANT SELECT ON TABLE core.tenants TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.workspaces (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  workspace_id uuid NOT NULL,
  slug text NOT NULL,
  display_name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  lifecycle text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, workspace_id),
  CONSTRAINT workspaces_slug_check CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT workspaces_lifecycle_check CHECK (lifecycle IN ('active', 'suspended')),
  CONSTRAINT workspaces_version_check CHECK (version >= 1),
  UNIQUE (tenant_id, slug)
);
CREATE UNIQUE INDEX workspaces_one_active_default_uidx
  ON core.workspaces (tenant_id)
  WHERE is_default AND lifecycle = 'active';
CREATE INDEX workspaces_tenant_id_idx ON core.workspaces (tenant_id);
ALTER TABLE core.workspaces OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.workspaces FROM PUBLIC;
GRANT SELECT ON TABLE core.workspaces TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.principals (
  principal_id uuid PRIMARY KEY,
  kind text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT principals_kind_check CHECK (kind IN ('user', 'agent', 'service', 'platform_admin')),
  CONSTRAINT principals_status_check CHECK (status IN ('active', 'revoked')),
  CONSTRAINT principals_version_check CHECK (version >= 1)
);
ALTER TABLE core.principals OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.principals FROM PUBLIC;
GRANT SELECT ON TABLE core.principals TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.principal_identities (
  identity_id uuid PRIMARY KEY,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  issuer text NOT NULL,
  subject text NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT principal_identities_issuer_check
    CHECK (issuer = lower(btrim(issuer)) AND char_length(issuer) BETWEEN 1 AND 512),
  CONSTRAINT principal_identities_subject_check
    CHECK (subject = btrim(subject) AND char_length(subject) BETWEEN 1 AND 512),
  UNIQUE (issuer, subject)
);
ALTER TABLE core.principal_identities OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.principal_identities FROM PUBLIC;
GRANT SELECT ON TABLE core.principal_identities TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.memberships (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  membership_id uuid NOT NULL,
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
  CONSTRAINT memberships_role_check CHECK (role_name IN ('tenant_admin', 'member', 'viewer')),
  CONSTRAINT memberships_version_check CHECK (version >= 1),
  CONSTRAINT memberships_validity_check CHECK (valid_until IS NULL OR valid_until > valid_from),
  FOREIGN KEY (tenant_id, workspace_id) REFERENCES core.workspaces (tenant_id, workspace_id)
);
CREATE INDEX memberships_tenant_id_idx ON core.memberships (tenant_id);
CREATE INDEX memberships_principal_idx ON core.memberships (tenant_id, principal_id);
ALTER TABLE core.memberships OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.memberships FROM PUBLIC;
GRANT SELECT ON TABLE core.memberships TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.capability_grants (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  grant_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  capability text NOT NULL,
  scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  revoked_at timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, grant_id),
  CONSTRAINT capability_grants_capability_check
    CHECK (capability = lower(btrim(capability)) AND capability ~ '^[a-z][a-z0-9._-]{1,127}$'),
  CONSTRAINT capability_grants_version_check CHECK (version >= 1)
);
CREATE INDEX capability_grants_tenant_id_idx ON core.capability_grants (tenant_id);
ALTER TABLE core.capability_grants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.capability_grants FROM PUBLIC;
GRANT SELECT ON TABLE core.capability_grants TO agentdb_api, agentdb_coordinator;

INSERT INTO core.principals (principal_id, kind, display_name, status)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  'platform_admin',
  'Bootstrap platform administrator',
  'active'
);
INSERT INTO core.principal_identities (identity_id, principal_id, issuer, subject)
VALUES (
  '11111111-1111-1111-1111-111111111112',
  '11111111-1111-1111-1111-111111111111',
  'agentdb.local',
  'platform-admin'
);

CREATE TABLE core.request_contexts (
  backend_pid integer NOT NULL,
  xact_id xid8 NOT NULL,
  scope text NOT NULL,
  tenant_id uuid,
  principal_id uuid NOT NULL,
  request_id uuid NOT NULL,
  correlation_id uuid NOT NULL,
  attempt_id uuid,
  established_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (backend_pid, xact_id),
  CONSTRAINT request_contexts_scope_check CHECK (scope IN ('platform', 'tenant')),
  CONSTRAINT request_contexts_tenant_scope_check
    CHECK ((scope = 'platform' AND tenant_id IS NULL) OR (scope = 'tenant' AND tenant_id IS NOT NULL))
);
ALTER TABLE core.request_contexts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.request_contexts FROM PUBLIC;

CREATE FUNCTION core.fail_closed(code text, detail text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION '%', code
    USING ERRCODE = 'P0001',
          DETAIL = COALESCE(detail, code);
END;
$$;
ALTER FUNCTION core.fail_closed(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.fail_closed(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.fail_closed(text, text) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.current_scope()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT scope
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
$$;
ALTER FUNCTION core.current_scope() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_scope() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_scope() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT tenant_id
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
$$;
ALTER FUNCTION core.current_tenant_id() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_tenant_id() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.current_principal_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT principal_id
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
$$;
ALTER FUNCTION core.current_principal_id() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_principal_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_principal_id() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.tenant_visible(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT core.current_scope() = 'platform'
      OR (p_tenant_id IS NOT NULL AND p_tenant_id = core.current_tenant_id());
$$;
ALTER FUNCTION core.tenant_visible(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_visible(uuid) TO agentdb_api, agentdb_coordinator;
