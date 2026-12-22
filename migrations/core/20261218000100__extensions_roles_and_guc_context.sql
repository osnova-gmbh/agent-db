-- Baseline 1: Extensions, internal PostgreSQL roles, schema hardening,
-- immutability guards, recovery/test clock state, and inlinable GUC context helpers.
-- No request context table: every transaction sets transaction-local GUCs.
-- Also: the request context entry points, scope checks and the shared JSON validators.

SET LOCAL check_function_bodies = off;

REVOKE ALL ON SCHEMA core FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Verify the ten internal roles exist (provisioned during cluster bootstrap).
-- When executed as a role with CREATEROLE/SUPERUSER on a fresh cluster, create
-- any missing internal roles with least-privilege attributes.
DO $roles$
DECLARE
  v_role record;
BEGIN
  FOR v_role IN
    SELECT * FROM (VALUES
      ('agentdb_owner', false),
      ('agentdb_migrator', true),
      ('agentdb_extension_owner', false),
      ('agentdb_queue_owner', false),
      ('agentdb_queue_migrator', true),
      ('agentdb_health', true),
      ('agentdb_api', true),
      ('agentdb_queue_api', true),
      ('agentdb_coordinator', true),
      ('agentdb_queue_coordinator', true)
    ) AS t(rolname, can_login)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role.rolname) THEN
      IF v_role.can_login THEN
        EXECUTE format(
          'CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT',
          v_role.rolname
        );
      ELSE
        EXECUTE format(
          'CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT',
          v_role.rolname
        );
      END IF;
    END IF;
  END LOOP;
END;
$roles$;

GRANT USAGE ON SCHEMA core TO agentdb_api, agentdb_coordinator;

REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
GRANT SELECT ON TABLE core.schema_migrations TO agentdb_api, agentdb_coordinator;

-- Fail-closed error helper.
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

-- Append-only ledger immutability guard.
CREATE FUNCTION core.reject_schema_migration_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'core.schema_migrations is immutable'
    USING ERRCODE = '55000';
END;
$$;
ALTER FUNCTION core.reject_schema_migration_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_schema_migration_mutation() FROM PUBLIC;

CREATE TRIGGER schema_migrations_immutable
  BEFORE UPDATE OR DELETE ON core.schema_migrations
  FOR EACH ROW EXECUTE FUNCTION core.reject_schema_migration_mutation();

-- Generic immutability guard for append-only tables.
CREATE FUNCTION core.reject_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'immutable_record'
    USING ERRCODE = '55000',
          DETAIL = format('%I.%I rows are immutable', TG_TABLE_SCHEMA, TG_TABLE_NAME);
END;
$$;
ALTER FUNCTION core.reject_immutable_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_immutable_mutation() FROM PUBLIC;

-- Forced RLS helper for tenant-scoped tables.
CREATE FUNCTION core.apply_forced_rls(p_table regclass)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', p_table);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', p_table);
END;
$$;
ALTER FUNCTION core.apply_forced_rls(regclass) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.apply_forced_rls(regclass) FROM PUBLIC;

-- Inlinable LANGUAGE sql STABLE GUC context helpers.
-- Omitting SECURITY DEFINER and SET search_path allows PostgreSQL 17 to inline
-- these expressions directly into RLS predicates for index-friendly tenant pruning.
CREATE FUNCTION core.current_scope()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('agentdb.scope', true), '');
$$;
ALTER FUNCTION core.current_scope() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_scope() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_scope() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('agentdb.tenant_id', true), '')::uuid;
$$;
ALTER FUNCTION core.current_tenant_id() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_tenant_id() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.current_principal_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('agentdb.principal_id', true), '')::uuid;
$$;
ALTER FUNCTION core.current_principal_id() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_principal_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_principal_id() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.current_group_ids()
RETURNS uuid[]
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    CASE
      WHEN NULLIF(current_setting('agentdb.group_ids', true), '') IS NULL THEN NULL
      WHEN left(current_setting('agentdb.group_ids', true), 1) = '{'
        THEN current_setting('agentdb.group_ids', true)::uuid[]
      ELSE string_to_array(current_setting('agentdb.group_ids', true), ',')::uuid[]
    END,
    ARRAY[]::uuid[]
  );
$$;
ALTER FUNCTION core.current_group_ids() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_group_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.current_group_ids() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.tenant_visible(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('agentdb.scope', true), '') = 'platform'
      OR (
        p_tenant_id IS NOT NULL
        AND p_tenant_id = NULLIF(current_setting('agentdb.tenant_id', true), '')::uuid
      );
$$;
ALTER FUNCTION core.tenant_visible(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_visible(uuid)
  TO agentdb_api, agentdb_coordinator, agentdb_queue_api;

-- Singleton dispatch/recovery state read by /ready probes.
CREATE TABLE core.recovery_state (
  state_key text PRIMARY KEY CHECK (state_key = 'singleton'),
  mode text NOT NULL DEFAULT 'active' CHECK (mode IN ('active', 'freeze', 'draining')),
  reason text,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE core.recovery_state OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.recovery_state FROM PUBLIC;
GRANT SELECT ON TABLE core.recovery_state TO agentdb_api, agentdb_coordinator;

INSERT INTO core.recovery_state (state_key, mode)
VALUES ('singleton', 'active')
ON CONFLICT (state_key) DO NOTHING;

-- Deterministic test clock table for isolated test suites.
CREATE TABLE core.test_clock (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  now_utc timestamptz NOT NULL
);
ALTER TABLE core.test_clock OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.test_clock FROM PUBLIC;
GRANT SELECT ON TABLE core.test_clock TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.now_utc()
RETURNS timestamptz
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE((SELECT now_utc FROM core.test_clock LIMIT 1), clock_timestamp());
$$;
ALTER FUNCTION core.now_utc() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.now_utc() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.now_utc() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.set_test_clock(p_now timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_now IS NULL THEN
    DELETE FROM core.test_clock;
  ELSE
    INSERT INTO core.test_clock (singleton, now_utc)
    VALUES (true, p_now)
    ON CONFLICT (singleton) DO UPDATE SET now_utc = EXCLUDED.now_utc;
  END IF;
END;
$$;
ALTER FUNCTION core.set_test_clock(timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.set_test_clock(timestamptz) FROM PUBLIC;

-- Scope and input checks shared by every command.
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

CREATE FUNCTION core.assert_jsonb_exact_keys(p jsonb, keys text[]) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT (p ?& keys) OR p - keys <> '{}'::jsonb THEN
    PERFORM core.fail_closed('validation_failed','model spend fields');
  END IF;
END $$;
ALTER FUNCTION core.assert_jsonb_exact_keys(jsonb,text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_jsonb_exact_keys(jsonb,text[]) FROM PUBLIC;

CREATE FUNCTION core.assert_jsonb_int_range(v jsonb, lo integer, hi integer, field text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR v::text !~ '^[0-9]+$'
     OR v::numeric NOT BETWEEN lo AND hi THEN
    PERFORM core.fail_closed('validation_failed',field);
  END IF;
END $$;
ALTER FUNCTION core.assert_jsonb_int_range(jsonb,integer,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_jsonb_int_range(jsonb,integer,integer,text) FROM PUBLIC;
