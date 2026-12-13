-- G6 follow-ups from the security review. (1) Purge authority is bound to the
-- coordinator login (below). (2) The tenant purge also removes the purged tenant's own domain
-- schema.
--
-- Every tenant with a domain module (cogit.invoice.v1, or a module package
-- installed through packages/deployment) has a schema tenant_t_<tenant id
-- without dashes>, registered in core.tenant_domain_schemas and owned by
-- agentdb_owner. Its tables carry foreign keys into the tenant's core rows
-- (core.objects, core.artifacts, core.agent_installations, ...). Migration 310
-- purged only schema core, so for such a tenant the rows phase stopped on a
-- foreign key violation and the module data would have survived.
--
-- Now the rows phase first counts the rows of every table in that schema and
-- drops the schema with everything in it, in the same transaction as the counts
-- (core.tenant_purges.row_counts, keys '<schema>.<table>'). The schema name is
-- derived from the tenant id, never read from caller input; only the schema of
-- the tenant being purged is touched. The drop fails closed (conflict) if any
-- object outside the schema depends on an object inside it, so CASCADE never
-- removes anything outside the tenant's schema. core.tenant_purge_remaining
-- reports the schema while it exists, so no receipt is signed before it is gone.

-- Purge authority is also bound to the coordinator's login. Migration 310 said
-- a runtime role that sets agentdb.tenant_purge gains nothing because every
-- acceptance path requires current_user = 'agentdb_owner'. That holds for direct
-- statements, but any SECURITY DEFINER function owned by agentdb_owner runs with
-- current_user = 'agentdb_owner' whoever calls it, so a runtime role could set
-- the setting and reach owner code. Now the purge target also requires
-- session_user = 'agentdb_coordinator' (the same binding as the projection
-- rebuild exemption, migration 84); every function that sets the setting is
-- granted to the coordinator only.
CREATE OR REPLACE FUNCTION core.tenant_purge_target()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_setting text := current_setting('agentdb.tenant_purge', true);
  v_tenant uuid;
BEGIN
  IF current_user <> 'agentdb_owner' OR session_user <> 'agentdb_coordinator'
     OR v_setting IS NULL
     OR v_setting !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  SELECT t.tenant_id INTO v_tenant
    FROM core.tenants t
   WHERE t.tenant_id = v_setting::uuid
     AND t.lifecycle = 'deleting';
  RETURN v_tenant;
END;
$$;
ALTER FUNCTION core.tenant_purge_target() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_target() FROM PUBLIC;

-- The tenant's domain schema name (it need not exist).
CREATE FUNCTION core.tenant_purge_domain_schema_name(p_tenant uuid)
RETURNS name
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT ('tenant_t_' || replace(p_tenant::text, '-', ''))::name;
$$;
ALTER FUNCTION core.tenant_purge_domain_schema_name(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_domain_schema_name(uuid) FROM PUBLIC;

-- Objects outside the tenant's domain schema that depend on an object inside
-- it (a foreign key, view, trigger, default, policy, type or function). Objects
-- attached to a table (trigger, policy, default, rewrite rule) belong to that
-- table's schema; a dependent object of any other catalog is reported as
-- outside, so the check fails closed on what it cannot place.
CREATE FUNCTION core.tenant_purge_domain_schema_dependents(p_schema oid)
RETURNS SETOF text
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  WITH members AS (
    SELECT d.classid, d.objid
      FROM pg_depend d
     WHERE d.refclassid = 'pg_namespace'::regclass AND d.refobjid = p_schema
  ), dependents AS (
    SELECT DISTINCT d.classid, d.objid, d.objsubid
      FROM pg_depend d
      JOIN members m ON m.classid = d.refclassid AND m.objid = d.refobjid
     WHERE d.deptype <> 'i' -- internal parts (toast table, row type) go with their owner
  ), placed AS (
    SELECT x.classid, x.objid, x.objsubid,
           CASE x.classid
             WHEN 'pg_class'::regclass THEN (SELECT c.relnamespace FROM pg_class c WHERE c.oid = x.objid)
             WHEN 'pg_constraint'::regclass THEN (SELECT c.connamespace FROM pg_constraint c WHERE c.oid = x.objid)
             WHEN 'pg_proc'::regclass THEN (SELECT p.pronamespace FROM pg_proc p WHERE p.oid = x.objid)
             WHEN 'pg_type'::regclass THEN (SELECT t.typnamespace FROM pg_type t WHERE t.oid = x.objid)
             WHEN 'pg_trigger'::regclass THEN (SELECT c.relnamespace FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE t.oid = x.objid)
             WHEN 'pg_policy'::regclass THEN (SELECT c.relnamespace FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid WHERE p.oid = x.objid)
             WHEN 'pg_attrdef'::regclass THEN (SELECT c.relnamespace FROM pg_attrdef a JOIN pg_class c ON c.oid = a.adrelid WHERE a.oid = x.objid)
             WHEN 'pg_rewrite'::regclass THEN (SELECT c.relnamespace FROM pg_rewrite r JOIN pg_class c ON c.oid = r.ev_class WHERE r.oid = x.objid)
           END AS nsp
      FROM dependents x
  )
  SELECT pg_describe_object(p.classid, p.objid, p.objsubid)
    FROM placed p
   WHERE p.nsp IS DISTINCT FROM p_schema
   ORDER BY 1;
$$;
ALTER FUNCTION core.tenant_purge_domain_schema_dependents(oid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_domain_schema_dependents(oid) FROM PUBLIC;

-- Counts the rows of every table in the tenant's domain schema and drops the
-- schema. Returns {'<schema>.<table>': rows} for tables that held rows ({} when
-- there is no schema). Called by core.tenant_purge_rows (agentdb_owner, purge
-- setting set); the tables' row security admits agentdb_owner.
CREATE FUNCTION core.tenant_purge_drop_domain_schema(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_name name := core.tenant_purge_domain_schema_name(p_tenant);
  v_schema oid;
  v_outside text;
  v_table record;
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
    EXECUTE format('SELECT count(*) FROM %s', v_table.rel) INTO v_n;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object(v_name::text || '.' || v_table.name, v_n);
    END IF;
  END LOOP;
  EXECUTE format('DROP SCHEMA %I CASCADE', v_name);
  RETURN v_counts;
END;
$$;
ALTER FUNCTION core.tenant_purge_drop_domain_schema(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_drop_domain_schema(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.tenant_purge_remaining(p_tenant uuid)
RETURNS regclass[]
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_table regclass;
  v_any boolean;
  v_out regclass[] := ARRAY[]::regclass[];
BEGIN
  FOR v_table IN SELECT * FROM core.tenant_purge_tables() LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE tenant_id = $1)', v_table)
      INTO v_any USING p_tenant;
    IF v_any THEN
      v_out := v_out || v_table;
    END IF;
  END LOOP;
  -- The tenant's own domain schema counts as remaining while it exists, with
  -- every table in it, so the receipt is refused until the schema is gone.
  v_out := v_out || ARRAY(
    SELECT c.oid::regclass
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = core.tenant_purge_domain_schema_name(p_tenant)::text
       AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     ORDER BY c.relname);
  IF cardinality(v_out) = 0 AND EXISTS (
    SELECT 1 FROM pg_namespace n WHERE n.nspname = core.tenant_purge_domain_schema_name(p_tenant)::text
  ) THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant domain schema remains');
  END IF;
  RETURN v_out;
END;
$$;
ALTER FUNCTION core.tenant_purge_remaining(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_remaining(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.tenant_purge_rows(p_tenant uuid, p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_deleted jsonb := '{}'::jsonb;
  v_n bigint;
  v_present regclass[];
  v_stuck regclass[];
  v_strip regclass[];
  v_pick regclass;
  v_self boolean;
  v_sql text;
  v_remaining boolean;
  v_constraint text;
  v_table text;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN
    PERFORM core.fail_closed('validation_failed', 'purge limit');
  END IF;
  PERFORM core.tenant_purge_lock(p_tenant, ARRAY['rows']);
  PERFORM set_config('agentdb.tenant_purge', p_tenant::text, true);

  -- -1. The tenant's own domain schema (tenant_t_<tenant>): its module tables
  --     reference the tenant's core rows, so they go first, all at once.
  v_deleted := core.tenant_purge_drop_domain_schema(p_tenant);

  -- 0. Platform rows holding ids of the tenant's rows.
  DELETE FROM core.queue_claim_receipts r
   WHERE r.ctid = ANY (ARRAY(
     SELECT q.ctid FROM core.queue_claim_receipts q
      WHERE q.dispatch_id IN (SELECT d.dispatch_id FROM core.queue_dispatches d WHERE d.tenant_id = p_tenant)
         OR q.attempt_id IN (SELECT a.attempt_id FROM core.work_attempts a WHERE a.tenant_id = p_tenant)
      LIMIT p_limit));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_deleted := v_deleted || jsonb_build_object('core.queue_claim_receipts', v_n); END IF;
  DELETE FROM core.queue_mutation_receipts r
   WHERE r.ctid = ANY (ARRAY(
     SELECT q.ctid FROM core.queue_mutation_receipts q
      WHERE q.attempt_id IN (SELECT a.attempt_id FROM core.work_attempts a WHERE a.tenant_id = p_tenant)
      LIMIT p_limit));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_deleted := v_deleted || jsonb_build_object('core.queue_mutation_receipts', v_n); END IF;
  DELETE FROM core.dispatch_job_observations r
   WHERE r.ctid = ANY (ARRAY(
     SELECT o.ctid FROM core.dispatch_job_observations o
      WHERE o.dispatch_id IN (SELECT d.dispatch_id FROM core.queue_dispatches d WHERE d.tenant_id = p_tenant)
      LIMIT p_limit));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_deleted := v_deleted || jsonb_build_object('core.dispatch_job_observations', v_n); END IF;
  DELETE FROM core.outbox_delivery_evidence r
   WHERE r.ctid = ANY (ARRAY(
     SELECT e.ctid FROM core.outbox_delivery_evidence e
      WHERE e.outbox_id IN (SELECT m.outbox_id FROM core.outbox_messages m WHERE m.tenant_id = p_tenant)
      LIMIT p_limit));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_deleted := v_deleted || jsonb_build_object('core.outbox_delivery_evidence', v_n); END IF;

  IF v_deleted <> '{}'::jsonb THEN
    v_remaining := true;
  ELSE
    v_present := core.tenant_purge_remaining(p_tenant);
    IF cardinality(v_present) = 0 THEN
      v_remaining := false;
    ELSE
      -- 1. A table no other remaining table references.
      SELECT t INTO v_pick
        FROM unnest(v_present) AS t
       WHERE NOT EXISTS (
         SELECT 1 FROM core.tenant_purge_edges() e
          WHERE e.parent = t AND e.child = ANY (v_present)
       )
       ORDER BY t::text
       LIMIT 1;
      IF v_pick IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM pg_constraint c
           WHERE c.contype = 'f' AND c.conrelid = v_pick AND c.confrelid = v_pick
        ) INTO v_self;
        IF v_self THEN
          EXECUTE format('DELETE FROM %s WHERE tenant_id = $1', v_pick) USING p_tenant;
          GET DIAGNOSTICS v_n = ROW_COUNT;
          v_remaining := cardinality(v_present) > 1;
        ELSE
          EXECUTE format(
            'DELETE FROM %1$s WHERE tenant_id = $1 AND ctid = ANY (ARRAY('
            'SELECT ctid FROM %1$s WHERE tenant_id = $1 LIMIT $2))', v_pick)
            USING p_tenant, p_limit;
          GET DIAGNOSTICS v_n = ROW_COUNT;
          IF cardinality(v_present) > 1 THEN
            v_remaining := true;
          ELSE
            EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE tenant_id = $1)', v_pick)
              INTO v_remaining USING p_tenant;
          END IF;
        END IF;
        IF v_n > 0 THEN v_deleted := v_deleted || jsonb_build_object(v_pick::text, v_n); END IF;
      ELSE
        -- 2. Cycles: strip tables that reference no other table of the set.
        v_stuck := v_present;
        LOOP
          SELECT array_agg(t) INTO v_strip
            FROM unnest(v_stuck) AS t
           WHERE NOT EXISTS (
             SELECT 1 FROM core.tenant_purge_edges() e
              WHERE e.child = t AND e.parent = ANY (v_stuck)
           );
          EXIT WHEN v_strip IS NULL;
          v_stuck := ARRAY(SELECT t FROM unnest(v_stuck) AS t WHERE t <> ALL (v_strip));
        END LOOP;
        IF cardinality(v_stuck) = 0 THEN
          PERFORM core.fail_closed('invalid_transition', 'tenant purge order');
        END IF;
        SELECT 'WITH '
               || string_agg(format('d%s AS (DELETE FROM %s WHERE tenant_id = $1 RETURNING 1)', i, t), ', ' ORDER BY i)
               || ' SELECT jsonb_build_object('
               || string_agg(format('%L, (SELECT count(*) FROM d%s)', t::text, i), ', ' ORDER BY i)
               || ')'
          INTO v_sql
          FROM unnest(v_stuck) WITH ORDINALITY AS s(t, i);
        EXECUTE v_sql INTO v_deleted USING p_tenant;
        SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_deleted
          FROM jsonb_each(v_deleted) WHERE (value #>> '{}')::bigint > 0;
        v_remaining := cardinality(v_present) > cardinality(v_stuck);
      END IF;
    END IF;
  END IF;

  IF v_deleted <> '{}'::jsonb THEN
    UPDATE core.tenant_purges p
       SET row_counts = (
             SELECT jsonb_object_agg(k,
                      COALESCE((p.row_counts ->> k)::bigint, 0) + COALESCE((v_deleted ->> k)::bigint, 0))
               FROM (SELECT jsonb_object_keys(p.row_counts) UNION SELECT jsonb_object_keys(v_deleted)) AS x(k)
           ),
           updated_at = clock_timestamp()
     WHERE p.purged_tenant_id = p_tenant;
  END IF;
  PERFORM set_config('agentdb.tenant_purge', '', true);
  RETURN jsonb_build_object('deleted', v_deleted, 'remaining', v_remaining);
EXCEPTION
  WHEN foreign_key_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME, v_table = TABLE_NAME;
    PERFORM set_config('agentdb.tenant_purge', '', true);
    -- For example a platform core.agent_versions row naming a tenant artifact.
    PERFORM core.fail_closed('conflict',
      format('tenant rows still referenced (%s on %s)', v_constraint, v_table));
    RETURN NULL;
  WHEN OTHERS THEN
    PERFORM set_config('agentdb.tenant_purge', '', true);
    RAISE;
END;
$$;
ALTER FUNCTION core.tenant_purge_rows(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_rows(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_rows(uuid, integer) TO agentdb_coordinator;

-- The purge status schema now matches what core.read_tenant_purge returns
-- (requestedBy, finishedAt and receipt, the last two null until done; no
-- completedAt); publish the new OpenAPI digest. The SDK surface version is
-- unchanged.
UPDATE core.component_versions
  SET version='c3e2a000876225237669cd2a45d4937ee8a83d55d3ff1079f08f300c2ad1707e',
      recorded_at=clock_timestamp() WHERE component='openapi';

-- The tombstone keeps only the tenant id. When a purged tenant becomes
-- 'deleted' (core.tenant_purge_finish), its slug and display name, which name
-- the customer, are replaced in the same update. The slug stays valid for the
-- tenants_slug_check; the live slug index skips deleted tenants anyway.
-- Tenants already purged before this migration are scrubbed once below.
CREATE FUNCTION core.tenant_purge_scrub_tombstone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.lifecycle = 'deleted' AND OLD.lifecycle IS DISTINCT FROM 'deleted'
     AND EXISTS (SELECT 1 FROM core.tenant_purges p WHERE p.purged_tenant_id = NEW.tenant_id) THEN
    NEW.slug := 'deleted-' || replace(NEW.tenant_id::text, '-', '');
    NEW.display_name := 'deleted tenant';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION core.tenant_purge_scrub_tombstone() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_scrub_tombstone() FROM PUBLIC;
CREATE TRIGGER tenants_purge_scrub_tombstone
  BEFORE UPDATE OF lifecycle ON core.tenants
  FOR EACH ROW EXECUTE FUNCTION core.tenant_purge_scrub_tombstone();

UPDATE core.tenants t
   SET slug = 'deleted-' || replace(t.tenant_id::text, '-', ''),
       display_name = 'deleted tenant'
  FROM core.tenant_purges p
 WHERE p.purged_tenant_id = t.tenant_id AND p.phase = 'done' AND t.lifecycle = 'deleted';
