-- Run only from a trusted operator session with psql -X -v manifest=... -f ...
-- See docs/operations.md#tenant-module-ownership. Never accept this list from a tenant.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE agentdb_owner;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '10s';
SELECT set_config('agentdb.repair_manifest', :'manifest', true) IS NOT NULL AS manifest_loaded \gset

DO $repair$
DECLARE
  plan jsonb := current_setting('agentdb.repair_manifest')::jsonb;
  tenant uuid := (plan->>'tenant_id')::uuid;
  key_name text := plan->>'module_key';
  target text := core.tenant_schema_name(tenant);
  ns oid;
  obj text;
  fn regprocedure;
  old_owner constant oid := 'agentdb_owner'::regrole;
  executor constant oid := 'agentdb_migration_executor'::regrole;
BEGIN
  IF session_user <> 'agentdb_migrator' THEN
    RAISE EXCEPTION 'use a dedicated agentdb_migrator session';
  END IF;
  IF tenant IS NULL OR key_name IS NULL
     OR jsonb_typeof(plan->'tables') IS DISTINCT FROM 'array'
     OR jsonb_typeof(plan->'functions') IS DISTINCT FROM 'array'
     OR (plan->'tables' = '[]' AND plan->'functions' = '[]')
     OR EXISTS (SELECT FROM jsonb_array_elements((plan->'tables') || (plan->'functions')) item
                WHERE jsonb_typeof(item) <> 'string') THEN
    RAISE EXCEPTION 'expected a reviewed, nonempty object inventory';
  END IF;

  -- Share the installer, publication and module-control locks with normal writes.
  PERFORM set_config('agentdb.scope', 'platform', true);
  PERFORM set_config('agentdb.tenant_id', tenant::text, true);
  PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text, 168));
  PERFORM pg_advisory_xact_lock(hashtextextended('module-control:' || tenant || ':' || key_name, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('approved-module:' || key_name, 168));
  PERFORM 1 FROM core.tenant_module_installations i JOIN core.modules m USING (module_key)
    WHERE i.tenant_id = tenant AND i.module_key = key_name AND i.schema_name = target
      AND i.status = 'active' AND m.publication_authority = 'tenant_provisioner'
      AND i.module_version = plan->>'version' AND i.artifact_sha256 = plan->>'artifact_sha256'
    FOR UPDATE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'active tenant module receipt does not match the reviewed artifact';
  END IF;

  -- Legacy receipts have no object provenance. Even an inactive package can still own DDL.
  IF EXISTS (SELECT FROM core.tenant_module_installations i JOIN core.modules m USING (module_key)
             WHERE i.tenant_id = tenant AND m.publication_authority = 'approved_first_party')
     OR EXISTS (SELECT FROM core.approved_module_migrations WHERE tenant_id = tenant)
     OR EXISTS (SELECT FROM core.approved_module_receipts WHERE tenant_id = tenant) THEN
    RAISE EXCEPTION 'cannot separate approved package objects in this tenant';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('module-control:executor', 0));
  SELECT oid INTO STRICT ns FROM pg_namespace WHERE nspname = target AND nspowner = old_owner;
  IF has_schema_privilege(executor, ns, 'CREATE') THEN
    RAISE EXCEPTION 'unexpected existing executor CREATE privilege';
  END IF;
  EXECUTE format('GRANT CREATE ON SCHEMA %I TO agentdb_migration_executor', target);

  FOR obj IN SELECT jsonb_array_elements_text(plan->'tables') LOOP
    PERFORM 1 FROM pg_class c
      WHERE c.relnamespace = ns AND c.relname::text = obj AND c.relkind = 'r'
        AND c.relowner IN (old_owner, executor) AND c.relrowsecurity AND c.relforcerowsecurity
        AND NOT EXISTS (SELECT FROM pg_inherits WHERE inhparent = c.oid OR inhrelid = c.oid)
        AND NOT EXISTS (SELECT FROM pg_depend WHERE classid = 'pg_class'::regclass
                         AND objid = c.oid AND deptype = 'e');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'missing or ineligible tenant table: %', obj;
    END IF;
    -- PostgreSQL transfers dependent indexes and owned serial/identity sequences with the table.
    EXECUTE format('ALTER TABLE ONLY %I.%I OWNER TO agentdb_migration_executor', target, obj);
  END LOOP;

  FOR obj IN SELECT jsonb_array_elements_text(plan->'functions') LOOP
    -- Resolve one unambiguous signature from the catalog, never from operator-supplied SQL.
    SELECT p.oid::regprocedure INTO STRICT fn FROM pg_proc p
      WHERE p.pronamespace = ns AND p.proname::text = obj;
    PERFORM 1 FROM pg_proc p WHERE p.oid = fn AND p.prokind = 'f' AND NOT p.prosecdef
      AND p.proowner IN (old_owner, executor) AND p.proname <> '__agentdb_apply_module_sql'
      AND NOT EXISTS (SELECT FROM pg_depend WHERE classid = 'pg_proc'::regclass
                      AND objid = p.oid AND deptype = 'e');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ineligible tenant function: %', obj;
    END IF;
    EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_migration_executor', fn);
  END LOOP;
  EXECUTE format('REVOKE CREATE ON SCHEMA %I FROM agentdb_migration_executor', target);
END
$repair$;
COMMIT;
