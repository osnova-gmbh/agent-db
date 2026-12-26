-- Keep the existing lifecycle trigger, owner and grants. Let PostgreSQL reject
-- external dependencies, rolling back all DDL and the lifecycle change together.
CREATE OR REPLACE FUNCTION core.purge_tenant_module_schema() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target text := core.tenant_schema_name(OLD.tenant_id);
  ns oid; objects text;
BEGIN
  IF target IS DISTINCT FROM 'tenant_t_' || replace(OLD.tenant_id::text, '-', '') THEN
    RAISE EXCEPTION 'invalid tenant schema';
  END IF;
  SELECT oid INTO ns FROM pg_namespace WHERE nspname = target;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT string_agg(oid::regprocedure::text, ', ' ORDER BY oid) INTO objects
    FROM pg_proc WHERE pronamespace = ns AND prokind = 'f';
  IF objects IS NOT NULL THEN EXECUTE 'DROP FUNCTION ' || objects || ' RESTRICT'; END IF;

  -- Drop ordinary tables together so internal foreign keys are allowed. Leave
  -- partition trees and unsupported objects to block the final schema drop.
  SELECT string_agg(format('%I.%I', target, relname), ', ' ORDER BY oid) INTO objects
    FROM pg_class WHERE relnamespace = ns AND relkind = 'r' AND NOT relispartition;
  IF objects IS NOT NULL THEN
    -- Extended statistics are automatic dependencies even under RESTRICT.
    EXECUTE 'LOCK TABLE ' || objects || ' IN ACCESS EXCLUSIVE MODE';
    IF EXISTS (SELECT FROM pg_statistic_ext s JOIN pg_class c ON c.oid = s.stxrelid
               WHERE c.relnamespace = ns AND s.stxnamespace <> ns) THEN
      RAISE EXCEPTION 'external statistics depend on tenant tables' USING ERRCODE = '2BP01';
    END IF;
    EXECUTE 'DROP TABLE ' || objects || ' RESTRICT';
  END IF;
  EXECUTE format('DROP SCHEMA %I RESTRICT', target);
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname = target) THEN
    RAISE EXCEPTION 'tenant schema still present';
  END IF;
  RETURN NULL;
END $$;
