-- Save the inventory before crossing the transaction boundary into the queue
-- or artifact store. A suspended tenant cannot accept new writes. Publish the
-- counts only when the phase completes, including totals from older runners.
ALTER TABLE core.tenant_purges
  ADD COLUMN job_inventory bigint,
  ADD COLUMN object_inventory bigint;

CREATE FUNCTION core.tenant_purge_inventory(p_tenant uuid, p_objects bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
  v_jobs bigint;
BEGIN
  IF p_objects IS NULL THEN
    v_row := core.tenant_purge_lock(p_tenant, ARRAY['queue']);
    IF v_row.job_inventory IS NULL THEN
      PERFORM set_config('agentdb.tenant_purge', p_tenant::text, true);
      SELECT count(*) INTO v_jobs FROM core.tenant_purge_jobs(p_tenant, NULL);
      PERFORM set_config('agentdb.tenant_purge', '', true);
      UPDATE core.tenant_purges SET job_inventory = job_count + v_jobs
       WHERE purged_tenant_id = p_tenant;
    END IF;
  ELSE
    IF p_objects < 0 THEN
      PERFORM core.fail_closed('validation_failed', 'negative object inventory');
    END IF;
    v_row := core.tenant_purge_lock(p_tenant, ARRAY['objects']);
    IF v_row.object_inventory IS NULL THEN
      UPDATE core.tenant_purges SET object_inventory = object_count + p_objects
       WHERE purged_tenant_id = p_tenant;
    END IF;
  END IF;
END;
$$;
ALTER FUNCTION core.tenant_purge_inventory(uuid, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_inventory(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_inventory(uuid, bigint) TO agentdb_coordinator;

-- Commit the same totals used by the receipt and return them for telemetry.
CREATE FUNCTION core.tenant_purge_complete_phase(p_tenant uuid, p_next text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
  v_count bigint;
BEGIN
  v_row := core.tenant_purge_lock(p_tenant, NULL);
  IF v_row.phase = 'queue' AND p_next = 'rows' AND v_row.job_inventory IS NOT NULL THEN
    v_count := v_row.job_inventory;
    UPDATE core.tenant_purges SET job_count = v_count WHERE purged_tenant_id = p_tenant;
  ELSIF v_row.phase = 'rows' AND p_next = 'objects' THEN
    SELECT COALESCE(sum(value::bigint), 0) INTO v_count FROM jsonb_each_text(v_row.row_counts);
  ELSIF v_row.phase = 'objects' AND p_next = 'finishing' AND v_row.object_inventory IS NOT NULL THEN
    v_count := v_row.object_inventory;
    UPDATE core.tenant_purges SET object_count = v_count WHERE purged_tenant_id = p_tenant;
  ELSE
    PERFORM core.fail_closed('invalid_transition', 'tenant purge phase or missing inventory');
  END IF;
  PERFORM core.tenant_purge_advance(p_tenant, p_next);
  RETURN v_count;
END;
$$;
ALTER FUNCTION core.tenant_purge_complete_phase(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_complete_phase(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_complete_phase(uuid, text) TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.tenant_purge_drop_domain_schema(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_name name := core.tenant_purge_domain_schema_name(p_tenant);
  v_schema oid;
  v_outside text;
  v_table record;
  v_tables text;
  v_n bigint;
  v_counts jsonb := '{}'::jsonb;
BEGIN
  IF core.tenant_purge_allows(p_tenant) IS NOT TRUE THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant domain schema purge');
  END IF;
  SELECT n.oid INTO v_schema FROM pg_namespace n WHERE n.nspname = v_name::text;
  IF v_schema IS NULL THEN
    RETURN v_counts;
  END IF;
  SELECT string_agg(d, '; ') INTO v_outside
    FROM (SELECT d FROM core.tenant_purge_domain_schema_dependents(v_schema) AS d LIMIT 5) s;
  IF v_outside IS NOT NULL THEN
    PERFORM core.fail_closed('conflict', format('tenant domain schema still referenced (%s)', v_outside));
  END IF;
  FOR v_table IN
    SELECT c.oid::regclass AS rel, c.relname::text AS name
      FROM pg_class c
     WHERE c.relnamespace = v_schema AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     ORDER BY c.relname
  LOOP
    v_tables := concat_ws(', ', v_tables, v_table.rel::text);
    EXECUTE format('SELECT count(*) FROM %s', v_table.rel) INTO v_n;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object(v_name::text || '.' || v_table.name, v_n);
    END IF;
  END LOOP;
  -- Drop mutually referencing tables together. PostgreSQL checks indirect
  -- dependencies under DDL locks, including dependencies on composite types.
  IF v_tables IS NOT NULL THEN
    EXECUTE format('DROP TABLE %s RESTRICT', v_tables);
  END IF;
  EXECUTE format('DROP SCHEMA %I RESTRICT', v_name);
  RETURN v_counts;
EXCEPTION WHEN dependent_objects_still_exist THEN
  PERFORM core.fail_closed('conflict', 'tenant domain schema still referenced or nonempty');
  RETURN NULL;
END;
$$;
