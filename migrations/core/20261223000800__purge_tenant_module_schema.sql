-- Run with the purge command's privileges before core rows disappear and again on completion
-- (including tenants already mid-purge at upgrade). Never trust installation metadata.
CREATE FUNCTION core.purge_tenant_module_schema() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target text := core.tenant_schema_name(OLD.tenant_id);
BEGIN
  IF target IS DISTINCT FROM 'tenant_t_' || replace(OLD.tenant_id::text, '-', '') THEN
    RAISE EXCEPTION 'invalid tenant schema';
  END IF;
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname = target) THEN
    EXECUTE format('DROP SCHEMA %I CASCADE', target);
    IF EXISTS (SELECT FROM pg_namespace WHERE nspname = target) THEN
      RAISE EXCEPTION 'tenant schema still present';
    END IF;
  END IF;
  RETURN NULL;
END $$;
ALTER FUNCTION core.purge_tenant_module_schema() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.purge_tenant_module_schema() FROM PUBLIC;
CREATE TRIGGER purge_tenant_module_schema AFTER UPDATE OF lifecycle ON core.tenants
  FOR EACH ROW WHEN (OLD.lifecycle IS DISTINCT FROM NEW.lifecycle AND NEW.lifecycle IN ('deleting', 'deleted'))
  EXECUTE FUNCTION core.purge_tenant_module_schema();
