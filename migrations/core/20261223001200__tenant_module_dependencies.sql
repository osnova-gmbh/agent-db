-- Installation and removal use the same schema inventory. PostgreSQL formats
-- qualified identities, including overload signatures, and only fixed DROP
-- keywords can reach dynamic SQL. Attached objects follow their owning tables.
CREATE FUNCTION core.tenant_module_objects(ns oid)
RETURNS TABLE(objid oid, kind text, ident text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.objid, CASE WHEN o.schema = n.nspname AND o.type IN
    ('table', 'view', 'materialized view', 'foreign table', 'function', 'procedure', 'type', 'sequence')
    THEN o.type WHEN o.schema = n.nspname AND o.type = 'statistics object' THEN 'statistics' END, o.identity
  FROM pg_depend d JOIN pg_namespace n ON n.oid = d.refobjid
  CROSS JOIN LATERAL pg_identify_object(d.classid, d.objid, d.objsubid) o
  WHERE d.refclassid = 'pg_namespace'::regclass AND d.refobjid = ns AND d.deptype = 'n'
$$;
ALTER FUNCTION core.tenant_module_objects(oid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_module_objects(oid) FROM PUBLIC;

CREATE FUNCTION core.check_tenant_module_objects() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT FROM core.tenant_module_objects(to_regnamespace(core.tenant_schema_name(NEW.tenant_id)))
             WHERE kind IS NULL) THEN
    RAISE EXCEPTION 'unsupported tenant module object' USING ERRCODE = '0A000';
  END IF;
  RETURN NULL;
END $$;
ALTER FUNCTION core.check_tenant_module_objects() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.check_tenant_module_objects() FROM PUBLIC;
CREATE TRIGGER check_tenant_module_objects AFTER INSERT OR UPDATE OF module_version, artifact_sha256
  ON core.tenant_module_installations FOR EACH ROW EXECUTE FUNCTION core.check_tenant_module_objects();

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
      SELECT kind, string_agg(ident, ', ' ORDER BY objid) AS names
        FROM core.tenant_module_objects(ns) WHERE kind IS NOT NULL
       GROUP BY GROUPING SETS ((kind), (kind, objid))
       ORDER BY grouping(objid) DESC, count(*) DESC, kind
    LOOP
      BEGIN
        EXECUTE format('DROP %s %s RESTRICT', batch.kind, batch.names);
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
