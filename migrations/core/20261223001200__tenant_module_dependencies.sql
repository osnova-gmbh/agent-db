-- Used by the lifecycle trigger and by operators cleaning up old tombstones.
-- Keep RESTRICT at the actual DDL boundary, including for concurrent dependencies.
CREATE FUNCTION core.drop_tenant_module_schema(id uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target text := core.tenant_schema_name(id);
  ns oid; tables text; batch record; progress boolean;
BEGIN
  IF id IS NULL OR target IS DISTINCT FROM 'tenant_t_' || replace(id::text, '-', '') THEN
    RAISE EXCEPTION 'invalid tenant schema';
  END IF;
  PERFORM FROM core.tenants WHERE tenant_id = id AND lifecycle IN ('deleting', 'deleted') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'tenant is not being deleted'; END IF;
  SELECT oid INTO ns FROM pg_namespace WHERE nspname = target;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT string_agg(format('ONLY %I.%I', target, relname), ', ' ORDER BY oid) INTO tables
    FROM pg_class WHERE relnamespace = ns AND relkind IN ('r', 'p');
  IF tables IS NOT NULL THEN
    EXECUTE 'LOCK TABLE ' || tables || ' IN ACCESS EXCLUSIVE MODE';
    -- Partitions and extended statistics can follow their parent even under RESTRICT.
    IF EXISTS (SELECT FROM pg_statistic_ext s JOIN pg_class c ON c.oid = s.stxrelid
               WHERE c.relnamespace = ns AND s.stxnamespace <> ns)
       OR EXISTS (SELECT FROM pg_inherits i JOIN pg_class p ON p.oid = i.inhparent
                  JOIN pg_class c ON c.oid = i.inhrelid
                  WHERE (p.relnamespace = ns) <> (c.relnamespace = ns)) THEN
      RAISE EXCEPTION 'external dependency on tenant tables' USING ERRCODE = '2BP01';
    END IF;
  END IF;

  -- Try groups first (including mutually referencing tables), then individual
  -- objects to unblock mixed dependency chains. Re-discover after every success
  -- because dropping a table also removes its triggers, indexes and owned sequences.
  LOOP
    progress := false;
    FOR batch IN
      SELECT o.type, string_agg(o.identity, ', ' ORDER BY d.objid) AS names
        FROM pg_depend d CROSS JOIN LATERAL pg_identify_object(d.classid, d.objid, d.objsubid) o
       WHERE d.refclassid = 'pg_namespace'::regclass AND d.refobjid = ns AND d.deptype = 'n'
         AND o.schema = target AND o.type IN ('table', 'view', 'materialized view', 'foreign table',
             'function', 'procedure', 'type', 'sequence', 'collation')
       GROUP BY GROUPING SETS ((o.type), (o.type, d.objid))
       HAVING grouping(d.objid) = 1 OR o.type IN ('table', 'function', 'type', 'view')
       ORDER BY grouping(d.objid) DESC, count(*) DESC, o.type
    LOOP
      BEGIN
        EXECUTE format('DROP %s %s RESTRICT', batch.type, batch.names);
        progress := true;
        EXIT;
      EXCEPTION WHEN dependent_objects_still_exist THEN
        NULL;
      END;
    END LOOP;
    EXIT WHEN NOT progress;
  END LOOP;
  -- Any unresolved dependency or unrecognized object aborts the whole transaction.
  EXECUTE format('DROP SCHEMA %I RESTRICT', target);
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname = target) THEN
    RAISE EXCEPTION 'tenant schema still present';
  END IF;
END $$;
ALTER FUNCTION core.drop_tenant_module_schema(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.drop_tenant_module_schema(uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION core.purge_tenant_module_schema() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM core.drop_tenant_module_schema(OLD.tenant_id);
  RETURN NULL;
END $$;
