-- Tenant purge: delete every row of one tenant and leave a signed tombstone.
--
-- A platform administrator moves a suspended tenant to 'deleting' with
-- core.cmd_purge_tenant. From then on core.begin_request refuses any context for
-- the tenant (migration 291), and the coordinator purges it in four recorded
-- phases (core.tenant_purges.phase): 'queue' (pg-boss jobs, through pg-boss),
-- 'rows' (core.tenant_purge_rows), 'objects' (artifact bodies, outside the
-- database) and 'finishing' (signed receipt, core.tenant_purge_finish), then
-- 'done'. The tenants row stays as the 'deleted' tombstone; rows with a NULL
-- tenant_id (platform rows) are never deleted.
--
-- Authority. Immutable and append-only tables reject deletes in triggers, and
-- several forced row-security tables admit agentdb_owner only through a request
-- context. A delete is accepted for a purge only when all of these hold:
--   * current_user is agentdb_owner, i.e. the statement runs inside a SECURITY
--     DEFINER function owned by agentdb_owner (no runtime role can become it);
--   * the transaction-local setting agentdb.tenant_purge names the row's tenant;
--   * that tenant's lifecycle is 'deleting'.
-- core.tenant_purge_target() evaluates the three conditions once and returns the
-- tenant (or NULL). Only the coordinator functions below set the setting, for
-- their own transaction, and clear it before they return. A runtime role that
-- sets agentdb.tenant_purge gains nothing: every acceptance path requires
-- current_user = 'agentdb_owner'.

------------------------------------------------------------------------------
-- 1. Purge authority
------------------------------------------------------------------------------

-- The tenant being purged by this transaction, or NULL. Invoker rights on
-- purpose: current_user must be the caller's, not this function's owner.
CREATE FUNCTION core.tenant_purge_target()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_setting text := current_setting('agentdb.tenant_purge', true);
  v_tenant uuid;
BEGIN
  IF current_user <> 'agentdb_owner' OR v_setting IS NULL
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

CREATE FUNCTION core.tenant_purge_allows(p_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT p_tenant IS NOT NULL AND p_tenant IS NOT DISTINCT FROM core.tenant_purge_target();
$$;
ALTER FUNCTION core.tenant_purge_allows(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_allows(uuid) FROM PUBLIC;

------------------------------------------------------------------------------
-- 2. Delete guards accept a purge delete (DELETE only; UPDATE and INSERT are
--    rejected exactly as before). The outer IF keeps core.tenant_purge_allows
--    away from runtime roles, which may not execute it.
------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION core.reject_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'agentdb_owner' THEN
    -- Some guarded tables (agent_versions, module_versions, ...) have no
    -- tenant_id; their key is NULL here and the delete is rejected.
    IF core.tenant_purge_allows((to_jsonb(OLD) ->> 'tenant_id')::uuid) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'invalid_transition'
    USING ERRCODE = '55000',
          DETAIL = 'immutable history cannot be rewritten';
END;
$$;

CREATE OR REPLACE FUNCTION core.reject_processing_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'agentdb_owner' THEN
    IF core.tenant_purge_allows(OLD.tenant_id) THEN
      RETURN OLD;
    END IF;
  END IF;
  PERFORM core.fail_closed('invalid_transition','processing receipt links are immutable');
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION core.guard_message_binding_retention() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expired boolean:=false;
BEGIN
 IF TG_OP='DELETE' AND current_user='agentdb_owner' THEN
  IF core.tenant_purge_allows(OLD.tenant_id) THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME='message_bindings' THEN
   SELECT r.lifecycle IN('succeeded','failed','cancelled')
    AND r.updated_at+(OLD.retain_until-OLD.created_at)<clock_timestamp()
    AND OLD.retain_until<clock_timestamp() INTO expired
    FROM core.runs r WHERE r.tenant_id=OLD.tenant_id AND r.run_id=OLD.run_id;
  ELSE
   SELECT d.outcome<>'pending' AND d.retain_until<clock_timestamp()
    AND d.updated_at+(d.retain_until-d.created_at)<clock_timestamp() INTO expired
    FROM core.message_outbound d WHERE d.tenant_id=OLD.tenant_id
     AND d.principal_id=OLD.principal_id AND d.delivery_id=OLD.delivery_id;
  END IF;
 END IF;
 IF expired IS NOT TRUE THEN PERFORM core.fail_closed('invalid_transition','message identity retained'); END IF;
 RETURN OLD;
END; $$;

------------------------------------------------------------------------------
-- 3. Row security: the purge may read and delete the purged tenant's rows.
--
-- Every core table with a tenant_id column and row security enabled (except
-- core.tenants, which is never deleted and which core.tenant_purge_target reads)
-- gets two permissive policies for agentdb_owner. The policy compares tenant_id
-- with core.tenant_purge_target() in an uncorrelated subquery, so it is
-- evaluated once per statement (the same initplan shape as migration 250), not
-- once per row; it is the same predicate as core.tenant_purge_allows(tenant_id).
-- Policy names are <table>_tenant_purge_read/_delete; a table name too long for
-- that is shortened deterministically with an md5 suffix.
------------------------------------------------------------------------------

CREATE FUNCTION core.tenant_purge_policy_name(p_table text, p_action text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN octet_length(p_table || '_tenant_purge_' || p_action) <= 63
      THEN p_table || '_tenant_purge_' || p_action
    ELSE left(p_table, 63 - octet_length('_tenant_purge_' || p_action) - 9)
         || '_' || left(md5(p_table), 8) || '_tenant_purge_' || p_action
  END;
$$;
ALTER FUNCTION core.tenant_purge_policy_name(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_policy_name(text, text) FROM PUBLIC;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS rel, c.relname::text AS name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'core'
       AND c.relkind IN ('r', 'p')
       AND NOT c.relispartition
       AND c.relrowsecurity
       AND c.relname <> 'tenants'
       AND EXISTS (
         SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped
       )
     ORDER BY c.relname
  LOOP
    -- A restrictive policy would still hide or protect the tenant's rows.
    IF EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = r.rel AND NOT p.polpermissive) THEN
      RAISE EXCEPTION 'restrictive policy on % would block the tenant purge', r.rel;
    END IF;
    EXECUTE format(
      'CREATE POLICY %I ON %s AS PERMISSIVE FOR SELECT TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(r.name, 'read'), r.rel);
    EXECUTE format(
      'CREATE POLICY %I ON %s AS PERMISSIVE FOR DELETE TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(r.name, 'delete'), r.rel);
  END LOOP;
END $$;

-- Deleting a pending core.message_outbound row runs core.count_message_backlog,
-- which records the release in core.message_caller_released (INSERT ... ON
-- CONFLICT DO UPDATE) and compares it with core.message_caller_backlog. Those
-- rows are visible to agentdb_owner only through a message request context, so
-- the purge may also write the purged tenant's release counters. The purge
-- deletes message_outbound before both counter tables.
CREATE POLICY message_caller_released_tenant_purge_insert ON core.message_caller_released
  AS PERMISSIVE FOR INSERT TO agentdb_owner
  WITH CHECK (tenant_id = (SELECT core.tenant_purge_target()));
CREATE POLICY message_caller_released_tenant_purge_update ON core.message_caller_released
  AS PERMISSIVE FOR UPDATE TO agentdb_owner
  USING (tenant_id = (SELECT core.tenant_purge_target()))
  WITH CHECK (tenant_id = (SELECT core.tenant_purge_target()));

------------------------------------------------------------------------------
-- 4. Purge record (platform row: no tenant_id, so a purge never deletes it)
------------------------------------------------------------------------------

CREATE TABLE core.tenant_purges (
  purged_tenant_id uuid PRIMARY KEY,
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  phase text NOT NULL DEFAULT 'queue',
  row_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  job_count bigint NOT NULL DEFAULT 0,
  object_count bigint NOT NULL DEFAULT 0,
  completed_at timestamptz,
  receipt jsonb,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT tenant_purges_phase_check
    CHECK (phase IN ('queue', 'rows', 'objects', 'finishing', 'done')),
  CONSTRAINT tenant_purges_row_counts_check CHECK (jsonb_typeof(row_counts) = 'object'),
  CONSTRAINT tenant_purges_job_count_check CHECK (job_count >= 0),
  CONSTRAINT tenant_purges_object_count_check CHECK (object_count >= 0),
  CONSTRAINT tenant_purges_done_check
    CHECK ((phase = 'done') = (receipt IS NOT NULL AND finished_at IS NOT NULL AND completed_at IS NOT NULL))
);
ALTER TABLE core.tenant_purges OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenant_purges FROM PUBLIC;

CREATE FUNCTION core.tenant_purge_phase_rank(p_phase text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT array_position(ARRAY['queue', 'rows', 'objects', 'finishing', 'done']::text[], p_phase);
$$;
ALTER FUNCTION core.tenant_purge_phase_rank(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_phase_rank(text) FROM PUBLIC;

-- Receipt timestamps are UTC with microseconds, independent of the session's
-- TimeZone, so the signed body is reproducible.
CREATE FUNCTION core.tenant_purge_time(p_at timestamptz)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
$$;
ALTER FUNCTION core.tenant_purge_time(timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_time(timestamptz) FROM PUBLIC;

------------------------------------------------------------------------------
-- 5. Platform audit stream and event types
--
-- Events of this stream have tenant_id NULL. They are written by SECURITY
-- DEFINER code (agentdb_owner is admitted by every event policy). Through
-- core.tenant_visible a tenant-scoped request never sees a NULL-tenant event;
-- platform-scoped requests do.
------------------------------------------------------------------------------

CREATE UNIQUE INDEX event_streams_platform_audit_uidx
  ON core.event_streams (stream_key)
  WHERE tenant_id IS NULL AND stream_key = 'platform-audit';

INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
SELECT NULL, gen_random_uuid(), 'platform-audit', 0, decode(repeat('00', 32), 'hex')
 WHERE NOT EXISTS (
   SELECT 1 FROM core.event_streams WHERE tenant_id IS NULL AND stream_key = 'platform-audit'
 );

INSERT INTO core.event_types (type_key, display_name)
SELECT v.type_key, v.display_name
  FROM (VALUES
    ('tenant.purge_requested', 'Tenant purge requested'),
    ('tenant.deleted', 'Tenant deleted')
  ) AS v(type_key, display_name)
 WHERE NOT EXISTS (SELECT 1 FROM core.event_types t WHERE t.type_key = v.type_key);

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types
 WHERE type_key IN ('tenant.purge_requested', 'tenant.deleted')
   AND type_key NOT IN (SELECT type_key FROM core.event_type_versions);

CREATE FUNCTION core.platform_audit_stream()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_stream uuid;
BEGIN
  SELECT stream_id INTO v_stream
    FROM core.event_streams
   WHERE tenant_id IS NULL AND stream_key = 'platform-audit';
  IF v_stream IS NULL THEN
    PERFORM core.fail_closed('not_found', 'platform audit stream');
  END IF;
  RETURN v_stream;
END;
$$;
ALTER FUNCTION core.platform_audit_stream() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.platform_audit_stream() FROM PUBLIC;

------------------------------------------------------------------------------
-- 6. Request a purge (platform administrator)
------------------------------------------------------------------------------

-- Read by cmd_purge_tenant and by the coordinator runner (purge_status), which
-- holds no table privileges, hence SECURITY DEFINER.
CREATE FUNCTION core.tenant_purge_status(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'tenantId', t.tenant_id,
    'lifecycle', t.lifecycle,
    'version', t.version,
    'purge', jsonb_build_object(
      'phase', p.phase,
      'requestedAt', core.tenant_purge_time(p.requested_at)
    )
  )
    FROM core.tenants t
    JOIN core.tenant_purges p ON p.purged_tenant_id = t.tenant_id
   WHERE t.tenant_id = p_tenant_id;
$$;
ALTER FUNCTION core.tenant_purge_status(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_status(uuid) TO agentdb_coordinator;

CREATE FUNCTION core.cmd_purge_tenant(
  p_tenant_id uuid,
  p_expected_version bigint,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_version bigint;
  v_lifecycle text;
  v_requested timestamptz := clock_timestamp();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  -- Platform-scoped idempotency (tenant NULL, as cmd_create_tenant): the record
  -- must outlive the purge, which deletes every record of the tenant itself.
  v_replay := core.claim_idempotency(
    NULL, v_actor, 'admin.tenants.purge', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT version, lifecycle INTO v_version, v_lifecycle
    FROM core.tenants
   WHERE tenant_id = p_tenant_id
   FOR UPDATE;
  IF v_version IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;
  IF v_lifecycle IN ('deleting', 'deleted') THEN
    -- Already requested: report the current status. Resuming is the
    -- coordinator's job.
    v_result := core.tenant_purge_status(p_tenant_id);
    IF v_result IS NULL THEN
      PERFORM core.fail_closed('invalid_transition', v_lifecycle);
    END IF;
    PERFORM core.finish_idempotency(
      NULL, v_actor, 'admin.tenants.purge', p_idempotency_key, 200, v_result, 'tenant', p_tenant_id
    );
    RETURN v_result;
  END IF;
  IF p_expected_version IS DISTINCT FROM v_version THEN
    PERFORM core.fail_closed('version_conflict', 'tenant version');
  END IF;
  IF v_lifecycle <> 'suspended' THEN
    PERFORM core.fail_closed('invalid_transition', v_lifecycle);
  END IF;
  UPDATE core.tenants
     SET lifecycle = 'deleting',
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id;
  INSERT INTO core.tenant_purges (purged_tenant_id, requested_by, requested_at, phase)
  VALUES (p_tenant_id, v_actor, v_requested, 'queue');
  PERFORM core.append_event(
    NULL, gen_random_uuid(), 'tenant.purge_requested',
    jsonb_build_object('tenantId', p_tenant_id, 'version', v_version + 1),
    p_tenant_id, 'subject', core.platform_audit_stream(),
    'tenant.purge_requested:' || p_tenant_id::text, NULL, NULL
  );
  v_result := jsonb_build_object(
    'tenantId', p_tenant_id,
    'lifecycle', 'deleting',
    'version', v_version + 1,
    'purge', jsonb_build_object(
      'phase', 'queue',
      'requestedAt', core.tenant_purge_time(v_requested)
    )
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.tenants.purge', p_idempotency_key, 202, v_result, 'tenant', p_tenant_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_purge_tenant(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_purge_tenant(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_purge_tenant(uuid, bigint, text, bytea) TO agentdb_api;

-- Purge progress for GET /v1/admin/tenants/{tenantId}/purge (platform scope).
CREATE FUNCTION core.read_tenant_purge(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  SELECT jsonb_build_object(
    'tenantId', t.tenant_id,
    'lifecycle', t.lifecycle,
    'version', t.version,
    'purge', jsonb_build_object(
      'phase', p.phase,
      'requestedAt', core.tenant_purge_time(p.requested_at),
      'requestedBy', p.requested_by,
      'rowCounts', p.row_counts,
      'jobCount', p.job_count,
      'objectCount', p.object_count,
      'finishedAt', CASE WHEN p.finished_at IS NULL THEN NULL
                         ELSE core.tenant_purge_time(p.finished_at) END,
      'receipt', p.receipt
    )
  ) INTO v_result
    FROM core.tenants t
    JOIN core.tenant_purges p ON p.purged_tenant_id = t.tenant_id
   WHERE t.tenant_id = p_tenant_id;
  IF v_result IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant purge');
  END IF;
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.read_tenant_purge(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.read_tenant_purge(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.read_tenant_purge(uuid) TO agentdb_api;

------------------------------------------------------------------------------
-- 7. Internal helpers of the coordinator functions (owner only)
------------------------------------------------------------------------------

-- Locks the purge record of a tenant in 'deleting' and checks its phase.
CREATE FUNCTION core.tenant_purge_lock(p_tenant uuid, p_phases text[])
RETURNS core.tenant_purges
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_lifecycle text;
  v_row core.tenant_purges%ROWTYPE;
BEGIN
  SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = p_tenant;
  IF v_lifecycle IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant');
  END IF;
  IF v_lifecycle <> 'deleting' THEN
    PERFORM core.fail_closed('invalid_transition', v_lifecycle);
  END IF;
  SELECT * INTO v_row FROM core.tenant_purges WHERE purged_tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'tenant purge');
  END IF;
  IF p_phases IS NOT NULL AND NOT (v_row.phase = ANY (p_phases)) THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant purge phase ' || v_row.phase);
  END IF;
  RETURN v_row;
END;
$$;
ALTER FUNCTION core.tenant_purge_lock(uuid, text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_lock(uuid, text[]) FROM PUBLIC;

-- Every core table with a tenant_id column except core.tenants, read from the
-- catalog so that later tables are covered. Fails closed when a table with row
-- security lacks the purge policies (a table created after this migration must
-- add them) or carries a restrictive policy: the purge would otherwise see no
-- rows there and report the tenant empty.
CREATE FUNCTION core.tenant_purge_tables()
RETURNS SETOF regclass
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS rel, c.relname::text AS name, c.relrowsecurity AS rls
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'core'
       AND c.relkind IN ('r', 'p')
       AND NOT c.relispartition
       AND c.relname <> 'tenants'
       AND EXISTS (
         SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped
       )
     ORDER BY c.relname
  LOOP
    IF r.rls THEN
      IF (SELECT count(*) FROM pg_policy p
           WHERE p.polrelid = r.rel
             AND p.polname IN (core.tenant_purge_policy_name(r.name, 'read'),
                               core.tenant_purge_policy_name(r.name, 'delete'))) <> 2 THEN
        PERFORM core.fail_closed('invalid_transition', 'tenant purge policies missing on ' || r.rel::text);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = r.rel AND NOT p.polpermissive) THEN
        PERFORM core.fail_closed('invalid_transition', 'restrictive policy on ' || r.rel::text);
      END IF;
    END IF;
    RETURN NEXT r.rel;
  END LOOP;
END;
$$;
ALTER FUNCTION core.tenant_purge_tables() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_tables() FROM PUBLIC;

-- Tables that still hold rows of the tenant. The caller has set
-- agentdb.tenant_purge, so row security shows every row of the tenant.
CREATE FUNCTION core.tenant_purge_remaining(p_tenant uuid)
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
  RETURN v_out;
END;
$$;
ALTER FUNCTION core.tenant_purge_remaining(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_remaining(uuid) FROM PUBLIC;

-- Delete-order edges among tenant tables: child must lose its rows before (or
-- in the same statement as) parent. Foreign keys from pg_constraint, plus the
-- trigger-induced order message_outbound before the two message counter tables
-- (core.count_message_backlog). Self references are not edges.
CREATE FUNCTION core.tenant_purge_edges()
RETURNS TABLE (child regclass, parent regclass)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT DISTINCT c.conrelid::regclass, c.confrelid::regclass
    FROM pg_constraint c
   WHERE c.contype = 'f' AND c.conrelid <> c.confrelid
  UNION
  SELECT 'core.message_outbound'::regclass, x.parent
    FROM (VALUES ('core.message_caller_backlog'::regclass),
                 ('core.message_caller_released'::regclass)) AS x(parent);
$$;
ALTER FUNCTION core.tenant_purge_edges() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_edges() FROM PUBLIC;

-- pg-boss jobs whose id appears in a uuid column named job_id or pgboss_job_id
-- of a tenant table (queue_dispatches, work_attempts, action_attempts,
-- action_queue_jobs, timers, mailbox_attachment_jobs, message_outbound today).
CREATE FUNCTION core.tenant_purge_jobs(p_tenant uuid, p_limit integer)
RETURNS TABLE (queue_name text, job_id uuid)
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_ids text;
BEGIN
  SELECT string_agg(
           format('SELECT %I AS id FROM %s WHERE tenant_id = $1 AND %I IS NOT NULL',
                  a.attname, t.rel, a.attname),
           ' UNION ' ORDER BY t.rel::text, a.attname)
    INTO v_ids
    FROM core.tenant_purge_tables() AS t(rel)
    JOIN pg_attribute a ON a.attrelid = t.rel
   WHERE a.attname IN ('job_id', 'pgboss_job_id')
     AND a.atttypid = 'uuid'::regtype
     AND a.attnum > 0 AND NOT a.attisdropped;
  IF v_ids IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY EXECUTE format(
    'SELECT j.name::text, j.id FROM pgboss.job j WHERE j.id IN (%s) ORDER BY j.name, j.id LIMIT $2',
    v_ids) USING p_tenant, p_limit;
END;
$$;
ALTER FUNCTION core.tenant_purge_jobs(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_jobs(uuid, integer) FROM PUBLIC;

------------------------------------------------------------------------------
-- 8. Coordinator functions (EXECUTE for agentdb_coordinator only). They need no
--    request context and act only on a tenant in 'deleting'.
------------------------------------------------------------------------------

CREATE FUNCTION core.tenant_purge_pending(p_limit integer)
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
    PERFORM core.fail_closed('validation_failed', 'purge limit');
  END IF;
  RETURN QUERY
  SELECT p.purged_tenant_id
    FROM core.tenant_purges p
    JOIN core.tenants t ON t.tenant_id = p.purged_tenant_id
   WHERE t.lifecycle = 'deleting' AND p.phase <> 'done'
   ORDER BY p.requested_at, p.purged_tenant_id
   LIMIT p_limit;
END;
$$;
ALTER FUNCTION core.tenant_purge_pending(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_pending(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_pending(integer) TO agentdb_coordinator;

-- Read-only: the next live pg-boss jobs of the tenant (any state; a row that is
-- still in pgboss.job still carries the tenant's payload).
CREATE FUNCTION core.tenant_purge_job_batch(p_tenant uuid, p_limit integer)
RETURNS TABLE (queue_name text, job_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN
    PERFORM core.fail_closed('validation_failed', 'purge limit');
  END IF;
  PERFORM core.tenant_purge_lock(p_tenant, NULL);
  PERFORM set_config('agentdb.tenant_purge', p_tenant::text, true);
  RETURN QUERY SELECT j.queue_name, j.job_id FROM core.tenant_purge_jobs(p_tenant, p_limit) j;
  PERFORM set_config('agentdb.tenant_purge', '', true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('agentdb.tenant_purge', '', true);
  RAISE;
END;
$$;
ALTER FUNCTION core.tenant_purge_job_batch(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_job_batch(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_job_batch(uuid, integer) TO agentdb_coordinator;

CREATE FUNCTION core.tenant_purge_record_jobs(p_tenant uuid, p_deleted integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_deleted IS NULL OR p_deleted < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'deleted job count');
  END IF;
  PERFORM core.tenant_purge_lock(p_tenant, ARRAY['queue']);
  UPDATE core.tenant_purges
     SET job_count = job_count + p_deleted, updated_at = clock_timestamp()
   WHERE purged_tenant_id = p_tenant;
END;
$$;
ALTER FUNCTION core.tenant_purge_record_jobs(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_record_jobs(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_record_jobs(uuid, integer) TO agentdb_coordinator;

-- Moves the purge forward only: queue -> rows -> objects -> finishing. 'done'
-- is set only by core.tenant_purge_finish. Repeating the current phase is a
-- no-op. Leaving 'queue' requires that no pg-boss job of the tenant is left;
-- leaving 'rows' requires that no row of the tenant is left.
CREATE FUNCTION core.tenant_purge_advance(p_tenant uuid, p_phase text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
  v_from integer;
  v_to integer := core.tenant_purge_phase_rank(p_phase);
BEGIN
  IF v_to IS NULL OR p_phase = 'done' THEN
    PERFORM core.fail_closed('validation_failed', 'purge phase');
  END IF;
  v_row := core.tenant_purge_lock(p_tenant, NULL);
  v_from := core.tenant_purge_phase_rank(v_row.phase);
  IF v_to < v_from THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant purge phase ' || v_row.phase);
  END IF;
  IF v_to = v_from THEN
    RETURN;
  END IF;
  PERFORM set_config('agentdb.tenant_purge', p_tenant::text, true);
  IF v_from <= core.tenant_purge_phase_rank('queue') AND v_to > core.tenant_purge_phase_rank('queue')
     AND EXISTS (SELECT 1 FROM core.tenant_purge_jobs(p_tenant, 1)) THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant queue jobs remain');
  END IF;
  IF v_from <= core.tenant_purge_phase_rank('rows') AND v_to > core.tenant_purge_phase_rank('rows')
     AND cardinality(core.tenant_purge_remaining(p_tenant)) > 0 THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant rows remain');
  END IF;
  UPDATE core.tenant_purges
     SET phase = p_phase, updated_at = clock_timestamp()
   WHERE purged_tenant_id = p_tenant;
  PERFORM set_config('agentdb.tenant_purge', '', true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('agentdb.tenant_purge', '', true);
  RAISE;
END;
$$;
ALTER FUNCTION core.tenant_purge_advance(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_advance(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_advance(uuid, text) TO agentdb_coordinator;

-- One bounded purge step; the caller commits after each call, and a rerun after
-- a crash continues where the last committed step ended.
--
-- Order, derived from pg_constraint on every call:
--   0. Platform rows that carry ids of the tenant's rows and have no foreign key
--      (queue_claim_receipts, queue_mutation_receipts, dispatch_job_observations,
--      outbox_delivery_evidence) go first: once their parents are gone they could
--      no longer be found. Up to p_limit of each; a step that removed any of them
--      ends there.
--   1. Among the tables that still hold rows of the tenant, pick the first (by
--      name) that no other such table references. Delete up to p_limit of its
--      rows; a self-referencing table loses all of the tenant's rows in one
--      statement, since its own rows may reference each other.
--   2. If every remaining table is referenced by another remaining one, there is
--      a cycle (actions <-> action_attempts, case_intakes -> case_resolution_*).
--      Strip tables that reference no other remaining table (they can wait) until
--      only the cycles and the paths between them are left, and delete all of the
--      tenant's rows of that set in one statement of data-modifying CTEs:
--      NO ACTION foreign keys are checked at the end of the statement, deferred
--      ones at commit.
-- Counts go to core.tenant_purges.row_counts in the same transaction.
CREATE FUNCTION core.tenant_purge_rows(p_tenant uuid, p_limit integer)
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

CREATE FUNCTION core.tenant_purge_record_objects(p_tenant uuid, p_deleted bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_deleted IS NULL OR p_deleted < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'deleted object count');
  END IF;
  PERFORM core.tenant_purge_lock(p_tenant, ARRAY['objects']);
  UPDATE core.tenant_purges
     SET object_count = object_count + p_deleted, updated_at = clock_timestamp()
   WHERE purged_tenant_id = p_tenant;
END;
$$;
ALTER FUNCTION core.tenant_purge_record_objects(uuid, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_record_objects(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_record_objects(uuid, bigint) TO agentdb_coordinator;

-- The unsigned receipt body. completedAt is fixed on the first call, so reruns
-- return the same body to sign.
CREATE FUNCTION core.tenant_purge_receipt_fields(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
BEGIN
  v_row := core.tenant_purge_lock(p_tenant, ARRAY['finishing']);
  PERFORM set_config('agentdb.tenant_purge', p_tenant::text, true);
  IF cardinality(core.tenant_purge_remaining(p_tenant)) > 0 THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant rows remain');
  END IF;
  IF v_row.completed_at IS NULL THEN
    UPDATE core.tenant_purges
       SET completed_at = clock_timestamp(), updated_at = clock_timestamp()
     WHERE purged_tenant_id = p_tenant
    RETURNING * INTO v_row;
  END IF;
  PERFORM set_config('agentdb.tenant_purge', '', true);
  RETURN jsonb_build_object(
    'type', 'agentdb.tenant-deletion-receipt',
    'version', 1,
    'tenantId', v_row.purged_tenant_id,
    'requestedAt', core.tenant_purge_time(v_row.requested_at),
    'requestedBy', v_row.requested_by,
    'completedAt', core.tenant_purge_time(v_row.completed_at),
    'rowCounts', v_row.row_counts,
    'jobCount', v_row.job_count,
    'objectCount', v_row.object_count
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('agentdb.tenant_purge', '', true);
  RAISE;
END;
$$;
ALTER FUNCTION core.tenant_purge_receipt_fields(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_receipt_fields(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_receipt_fields(uuid) TO agentdb_coordinator;

-- Stores the signed receipt, marks the tenant 'deleted' (the tenants row stays
-- as the tombstone) and appends 'tenant.deleted' with the receipt to the
-- platform audit stream. A second call returns the stored receipt.
--
-- The event's actor is the administrator who requested the purge. The
-- coordinator has no request context, and core.append_event takes its actor
-- from the request context of the current transaction. Rather than adopt a
-- system principal (core.adopt_system_context's bootstrap administrator) or
-- duplicate the hashing in core.append_event, this function opens a platform
-- context for tenant_purges.requested_by in core.request_contexts, keyed by
-- this backend and transaction, appends the one event, and deletes the context
-- row again before anything else runs. The row is reachable only from this
-- transaction and only while this SECURITY DEFINER function runs; the principal
-- was a platform administrator when it requested the purge. A context already
-- open in the transaction is used only if it is that same platform principal.
CREATE FUNCTION core.tenant_purge_finish(p_tenant uuid, p_receipt jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
  v_fields jsonb;
  v_scope text;
  v_principal uuid;
  v_own_context boolean := false;
BEGIN
  SELECT * INTO v_row FROM core.tenant_purges WHERE purged_tenant_id = p_tenant FOR UPDATE;
  IF FOUND AND v_row.phase = 'done' THEN
    RETURN v_row.receipt;
  END IF;
  v_row := core.tenant_purge_lock(p_tenant, ARRAY['finishing']);
  IF p_receipt IS NULL OR jsonb_typeof(p_receipt) <> 'object'
     OR jsonb_typeof(p_receipt -> 'kid') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_receipt -> 'alg') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_receipt -> 'signature') IS DISTINCT FROM 'string'
     OR btrim(p_receipt ->> 'kid') = '' OR btrim(p_receipt ->> 'alg') = ''
     OR btrim(p_receipt ->> 'signature') = '' THEN
    PERFORM core.fail_closed('validation_failed', 'signed receipt');
  END IF;
  v_fields := core.tenant_purge_receipt_fields(p_tenant);
  IF (p_receipt - 'kid' - 'alg' - 'signature') IS DISTINCT FROM v_fields THEN
    PERFORM core.fail_closed('validation_failed', 'receipt fields');
  END IF;
  UPDATE core.tenant_purges
     SET receipt = p_receipt,
         phase = 'done',
         finished_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE purged_tenant_id = p_tenant;
  UPDATE core.tenants
     SET lifecycle = 'deleted',
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant;

  SELECT scope, principal_id INTO v_scope, v_principal
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  IF FOUND THEN
    IF v_scope IS DISTINCT FROM 'platform' OR v_principal IS DISTINCT FROM v_row.requested_by THEN
      PERFORM core.fail_closed('conflict', 'request context already open');
    END IF;
  ELSE
    INSERT INTO core.request_contexts (
      backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id
    ) VALUES (
      pg_backend_pid(), pg_current_xact_id(), 'platform', NULL, v_row.requested_by,
      gen_random_uuid(), gen_random_uuid()
    );
    v_own_context := true;
  END IF;
  PERFORM core.append_event(
    NULL, gen_random_uuid(), 'tenant.deleted',
    jsonb_build_object('tenantId', p_tenant, 'receipt', p_receipt),
    p_tenant, 'subject', core.platform_audit_stream(),
    'tenant.deleted:' || p_tenant::text, NULL, NULL
  );
  IF v_own_context THEN
    DELETE FROM core.request_contexts
     WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  END IF;
  RETURN p_receipt;
END;
$$;
ALTER FUNCTION core.tenant_purge_finish(uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_finish(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_finish(uuid, jsonb) TO agentdb_coordinator;

-- The purge routes (POST and GET /v1/admin/tenants/{tenantId}/purge) join the OpenAPI
-- document; publish its new digest. The SDK surface version is unchanged.
UPDATE core.component_versions
  SET version='e99c6fbf397ca05c321dc6eb14c733916c734a42472db1903a5c4e3eda9328a0',
      recorded_at=clock_timestamp() WHERE component='openapi';
