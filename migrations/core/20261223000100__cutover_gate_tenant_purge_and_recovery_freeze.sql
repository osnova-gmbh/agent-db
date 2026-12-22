-- Coordinator start gate, tenant purge and recovery freeze on the PostgreSQL 17 baseline.
--
-- The timestamp baseline dropped these functions while the release still calls them: every
-- production coordinator start (core.queue_cutover_readiness), the tenant purge routes and
-- coordinator runner (core.cmd_purge_tenant, core.read_tenant_purge, core.tenant_purge_*),
-- POST /v1/admin/recovery/unfreeze (core.cmd_recovery_unfreeze) and recoveryMode=freeze
-- startup (core.enter_recovery_freeze). They are restored from their last numbered
-- definitions (queue cutover 000120/000140, tenant purge 000310/000350/000351, recovery
-- 000062/000063), adapted to the baseline:
--   * the request context lives in transaction-local GUCs. Owner code that must read
--     core.tenants without a request context opens a platform scope for that statement only
--     (the baseline idiom of core.resolve_worker_credential) and restores the prior scope;
--   * idempotency records are tenant-scoped, so platform commands record no replay entry
--     (core.claim_idempotency still rejects a missing key); a repeated purge request reports
--     the current purge status, a repeated unfreeze sets the same mode again;
--   * core.events rows always carry a tenant (no NULL-tenant platform stream, no event type
--     registry): purge events go to the purged tenant's own ledger, the recovery unfreeze
--     keeps its record in core.recovery_state only;
--   * every runnable delivery is bound to pg-boss when it is admitted. The baseline has no
--     legacy dispatch, outbox publication, timer or recovery lease tables, so nothing of the
--     legacy cutover or recovery predicates is left to count;
--   * the only queue binding column of a tenant table is core.work_items.job_id.

------------------------------------------------------------------------------
-- 1. Coordinator start gate
------------------------------------------------------------------------------

-- Production starts the pg-boss coordinator only when this flag is set. A baseline database
-- is installed fresh (the runner never upgrades a numbered schema), so it has no pre-queue
-- work to drain: the flag starts enabled. An operator who must keep coordinators from
-- starting, for example while restoring a backup, clears it.
CREATE TABLE core.queue_cutover_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
ALTER TABLE core.queue_cutover_state OWNER TO agentdb_owner;
REVOKE ALL ON core.queue_cutover_state FROM PUBLIC;
INSERT INTO core.queue_cutover_state (singleton, enabled) VALUES (true, true);

-- Same document as before. Every legacy counter is zero: its source table does not exist
-- in the baseline (see the header).
CREATE FUNCTION core.queue_cutover_readiness()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_enabled boolean;
BEGIN
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  RETURN jsonb_build_object(
    'ready', COALESCE(v_enabled, false),
    'cutoverEnabled', COALESCE(v_enabled, false),
    'unboundRunnableDispatches', 0,
    'unboundActiveAttempts', 0,
    'unboundActiveActionAttempts', 0,
    'unboundRunnableActions', 0,
    'pendingLegacyPublications', 0,
    'unboundScheduledTimers', 0
  );
END;
$$;
ALTER FUNCTION core.queue_cutover_readiness() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_cutover_readiness() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_cutover_readiness() TO agentdb_coordinator;

------------------------------------------------------------------------------
-- 2. Recovery freeze
------------------------------------------------------------------------------

-- recoveryMode=freeze startup of the API and the coordinator.
CREATE FUNCTION core.enter_recovery_freeze()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  UPDATE core.recovery_state
     SET mode = 'freeze', updated_at = core.now_utc()
   WHERE state_key = 'singleton';
  RETURN jsonb_build_object('mode', 'freeze');
END;
$$;
ALTER FUNCTION core.enter_recovery_freeze() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.enter_recovery_freeze() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.enter_recovery_freeze() TO agentdb_api, agentdb_coordinator;

-- POST /v1/admin/recovery/unfreeze (platform administrator). The numbered schema refused it
-- while core.recovery_predicates_ok() found expired outbox publication or recovery leases,
-- duplicate live dispatch jobs, published outbox rows without delivery evidence or
-- uncertain actions without a reconciliation disposition. None of those tables exists in
-- the baseline, so no predicate remains.
CREATE FUNCTION core.cmd_recovery_unfreeze(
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
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(
    NULL, v_actor, 'admin.recovery.unfreeze', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  UPDATE core.recovery_state
     SET mode = 'active', updated_at = core.now_utc()
   WHERE state_key = 'singleton';
  v_result := jsonb_build_object('mode', 'active');
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.recovery.unfreeze', p_idempotency_key, 200, v_result, 'recovery', NULL
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_recovery_unfreeze(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_recovery_unfreeze(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_recovery_unfreeze(text, bytea)
  TO agentdb_api, agentdb_coordinator;

------------------------------------------------------------------------------
-- 3. Tenant purge: authority
--
-- A platform administrator moves a suspended tenant to 'deleting' with core.cmd_purge_tenant.
-- core.begin_request then refuses every tenant context for it, and the coordinator purges it
-- in the recorded phases 'queue' (pg-boss jobs), 'rows' (core rows and the tenant's domain
-- schema), 'objects' (artifact bodies, outside the database) and 'finishing' (signed
-- receipt), then 'done'. The tenants row stays as the 'deleted' tombstone; rows with a NULL
-- tenant_id (platform rows) are never deleted.
--
-- A delete of an immutable or append-only row is accepted for a purge only when
--   * current_user is agentdb_owner (a SECURITY DEFINER function owned by agentdb_owner),
--   * session_user is agentdb_coordinator (the coordinator's login),
--   * the transaction-local setting agentdb.tenant_purge names the row's tenant, and
--   * that tenant's lifecycle is 'deleting'.
-- Only the coordinator functions below set the setting, for their own transaction, and
-- clear it before they return.
------------------------------------------------------------------------------

-- The purge target may read its own tenant row. The policy names the tenant through the
-- setting directly: a policy calling core.tenant_purge_target() on core.tenants would recurse.
CREATE POLICY tenants_tenant_purge_read ON core.tenants
  AS PERMISSIVE FOR SELECT TO agentdb_owner
  USING (
    session_user = 'agentdb_coordinator'
    AND tenant_id::text = current_setting('agentdb.tenant_purge', true)
  );

-- The tenant being purged by this transaction, or NULL. Invoker rights on purpose:
-- current_user must be the caller's, not this function's owner.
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

-- Delete guards accept a purge delete (DELETE only; UPDATE is rejected exactly as before).
-- The outer IF keeps core.tenant_purge_allows away from runtime roles, which may not
-- execute it. Tables without tenant_id (module_versions, model_price_versions, ...) yield
-- a NULL key here and the delete is rejected.
CREATE OR REPLACE FUNCTION core.reject_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'agentdb_owner' THEN
    IF core.tenant_purge_allows((to_jsonb(OLD) ->> 'tenant_id')::uuid) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'immutable_record'
    USING ERRCODE = '55000',
          DETAIL = format('%I.%I rows are immutable', TG_TABLE_SCHEMA, TG_TABLE_NAME);
END;
$$;

CREATE OR REPLACE FUNCTION core.guard_events_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'agentdb_owner' AND core.tenant_purge_allows(OLD.tenant_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'core.events is append-only' USING ERRCODE = '55000';
  END IF;
  IF OLD.merkle_batch_id IS NOT NULL
     OR NEW.merkle_batch_id IS NULL
     OR NEW.seq <> OLD.seq
     OR NEW.tenant_id <> OLD.tenant_id
     OR NEW.event_id <> OLD.event_id
     OR NEW.event_type <> OLD.event_type
     OR NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.payload_sha256 <> OLD.payload_sha256
     OR NEW.config_fingerprint IS DISTINCT FROM OLD.config_fingerprint THEN
    RAISE EXCEPTION 'core.events rows are immutable except initial merkle_batch_id sealing'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION core.guard_business_rule_version_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'agentdb_owner' AND core.tenant_purge_allows(OLD.tenant_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'business rule versions are immutable' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.version_id, NEW.set_id, NEW.tenant_id, NEW.version, NEW.facts_schema, NEW.rule_ast,
         NEW.effect, NEW.is_wall, NEW.rationale, NEW.etag, NEW.content_sha256)
     IS DISTINCT FROM
     ROW(OLD.version_id, OLD.set_id, OLD.tenant_id, OLD.version, OLD.facts_schema, OLD.rule_ast,
         OLD.effect, OLD.is_wall, OLD.rationale, OLD.etag, OLD.content_sha256) THEN
    RAISE EXCEPTION 'business rule version content is immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.is_wall AND NEW.status = 'retired' THEN
    RAISE EXCEPTION 'business rule wall versions cannot retire' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

------------------------------------------------------------------------------
-- 4. Row security: the purge may read and delete the purged tenant's rows.
--
-- Every core table with a tenant_id column and row security enabled (except core.tenants)
-- gets two permissive policies for agentdb_owner. The policy compares tenant_id with
-- core.tenant_purge_target() in an uncorrelated subquery, evaluated once per statement.
-- Policy names are <table>_tenant_purge_read/_delete; a name too long for that is shortened
-- deterministically with an md5 suffix.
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

------------------------------------------------------------------------------
-- 5. Purge record (platform row: no tenant_id, so a purge never deletes it)
------------------------------------------------------------------------------

CREATE TABLE core.tenant_purges (
  purged_tenant_id uuid PRIMARY KEY,
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  phase text NOT NULL DEFAULT 'queue',
  row_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  job_count bigint NOT NULL DEFAULT 0,
  object_count bigint NOT NULL DEFAULT 0,
  job_inventory bigint,
  object_inventory bigint,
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

-- Receipt timestamps are UTC with microseconds, independent of the session's TimeZone, so
-- the signed body is reproducible.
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

-- Lifecycle and version of a tenant for owner code without a request context: a platform
-- scope for this one read, then the prior scope again.
CREATE FUNCTION core.tenant_purge_tenant_state(p_tenant uuid, OUT lifecycle text, OUT version bigint)
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_prior text := core.current_scope();
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  SELECT t.lifecycle, t.version INTO lifecycle, version
    FROM core.tenants t WHERE t.tenant_id = p_tenant;
  PERFORM set_config('agentdb.scope', COALESCE(v_prior, ''), true);
END;
$$;
ALTER FUNCTION core.tenant_purge_tenant_state(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_tenant_state(uuid) FROM PUBLIC;

------------------------------------------------------------------------------
-- 6. Request and read a purge (platform administrator)
------------------------------------------------------------------------------

-- Read by cmd_purge_tenant and by the coordinator runner (purge_status), which holds no
-- table privileges, hence SECURITY DEFINER.
CREATE FUNCTION core.tenant_purge_status(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_state record;
  v_result jsonb;
BEGIN
  v_state := core.tenant_purge_tenant_state(p_tenant_id);
  IF v_state.lifecycle IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT jsonb_build_object(
    'tenantId', p.purged_tenant_id,
    'lifecycle', v_state.lifecycle,
    'version', v_state.version,
    'purge', jsonb_build_object(
      'phase', p.phase,
      'requestedAt', core.tenant_purge_time(p.requested_at)
    )
  ) INTO v_result
    FROM core.tenant_purges p
   WHERE p.purged_tenant_id = p_tenant_id;
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.tenant_purge_status(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_status(uuid) TO agentdb_coordinator;

-- POST /v1/admin/tenants/{tenantId}/purge: suspended -> deleting.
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
  -- Platform-scoped idempotency (tenant NULL): the baseline keeps no platform replay record,
  -- and a record of the tenant itself would not outlive the purge. A repeated request reports
  -- the current purge status below.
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
    -- Already requested: report the current status. Resuming is the coordinator's job.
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
  PERFORM core.record_tenant_event(
    p_tenant_id, 'tenant.purge_requested',
    jsonb_build_object('tenantId', p_tenant_id, 'version', v_version + 1)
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

-- GET /v1/admin/tenants/{tenantId}/purge (platform scope).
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
  v_lifecycle text := (core.tenant_purge_tenant_state(p_tenant)).lifecycle;
  v_row core.tenant_purges%ROWTYPE;
BEGIN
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

-- Every core table with a tenant_id column except core.tenants, read from the catalog so
-- that later tables are covered. Fails closed when a table with row security lacks the purge
-- policies (a later migration that creates such a table must add them) or carries a
-- restrictive policy: the purge would otherwise see no rows there and report the tenant empty.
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

-- Objects outside the tenant's domain schema that depend on an object inside it (a foreign
-- key, view, trigger, default, policy, type or function). Objects attached to a table
-- (trigger, policy, default, rewrite rule) belong to that table's schema; a dependent object
-- of any other catalog is reported as outside, so the check fails closed on what it cannot
-- place.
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

-- Counts the rows of every table in the tenant's domain schema and drops the schema.
-- Returns {'<schema>.<table>': rows} for tables that held rows ({} when there is no schema).
-- Mutually referencing tables are dropped together with RESTRICT; anything outside the
-- schema that still depends on it fails closed.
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
ALTER FUNCTION core.tenant_purge_drop_domain_schema(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_drop_domain_schema(uuid) FROM PUBLIC;

-- Tables that still hold rows of the tenant. The caller has set agentdb.tenant_purge, so row
-- security shows every row of the tenant. The tenant's own domain schema counts as remaining
-- while it exists, with every table in it, so no receipt is signed before it is gone.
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

-- Delete-order edges among tenant tables: a child must lose its rows before (or in the same
-- statement as) its parent. Foreign keys from pg_constraint; self references are not edges.
-- No baseline trigger writes another table on delete, so no trigger-induced edge is added.
CREATE FUNCTION core.tenant_purge_edges()
RETURNS TABLE (child regclass, parent regclass)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT DISTINCT c.conrelid::regclass, c.confrelid::regclass
    FROM pg_constraint c
   WHERE c.contype = 'f' AND c.conrelid <> c.confrelid;
$$;
ALTER FUNCTION core.tenant_purge_edges() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_edges() FROM PUBLIC;

-- pg-boss jobs whose id appears in a uuid column named job_id or pgboss_job_id of a tenant
-- table (core.work_items.job_id on the baseline).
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

-- Moves the purge forward only: queue -> rows -> objects -> finishing. 'done' is set only by
-- core.tenant_purge_finish. Repeating the current phase is a no-op. Leaving 'queue' requires
-- that no pg-boss job of the tenant is left; leaving 'rows' requires that no row of the
-- tenant is left. Called by core.tenant_purge_complete_phase.
CREATE FUNCTION core.tenant_purge_advance(p_tenant uuid, p_phase text)
RETURNS void
LANGUAGE plpgsql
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

------------------------------------------------------------------------------
-- 8. Coordinator functions (EXECUTE for agentdb_coordinator only). They need no request
--    context and act only on a tenant in 'deleting'.
------------------------------------------------------------------------------

CREATE FUNCTION core.tenant_purge_pending(p_limit integer)
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_prior text := core.current_scope();
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
    PERFORM core.fail_closed('validation_failed', 'purge limit');
  END IF;
  PERFORM set_config('agentdb.scope', 'platform', true);
  RETURN QUERY
  SELECT p.purged_tenant_id
    FROM core.tenant_purges p
    JOIN core.tenants t ON t.tenant_id = p.purged_tenant_id
   WHERE t.lifecycle = 'deleting' AND p.phase <> 'done'
   ORDER BY p.requested_at, p.purged_tenant_id
   LIMIT p_limit;
  PERFORM set_config('agentdb.scope', COALESCE(v_prior, ''), true);
END;
$$;
ALTER FUNCTION core.tenant_purge_pending(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_pending(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_pending(integer) TO agentdb_coordinator;

-- Read-only: the next live pg-boss jobs of the tenant (any state; a row that is still in
-- pgboss.job still carries the tenant's payload).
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

-- Saves the inventory before the runner crosses the transaction boundary into the queue
-- (p_objects NULL, phase 'queue') or the artifact store (phase 'objects'). The first saved
-- inventory is kept on every retry.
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

-- Commits the same totals used by the receipt and returns them for telemetry.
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

-- One bounded purge step; the caller commits after each call, and a rerun after a crash
-- continues where the last committed step ended.
--
-- Order, derived from pg_constraint on every call:
--   0. The tenant's own domain schema (tenant_t_<tenant>): its module tables reference the
--      tenant's core rows, so they go first, all at once. (The numbered schema also removed
--      platform receipt and evidence rows of the legacy dispatch tables here; the baseline
--      has no platform table that carries ids of tenant rows.)
--   1. Among the tables that still hold rows of the tenant, pick the first (by name) that no
--      other such table references. Delete up to p_limit of its rows; a self-referencing
--      table loses all of the tenant's rows in one statement.
--   2. If every remaining table is referenced by another remaining one, there is a cycle.
--      Strip tables that reference no other remaining table until only the cycles and the
--      paths between them are left, and delete all of the tenant's rows of that set in one
--      statement of data-modifying CTEs.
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

  v_deleted := core.tenant_purge_drop_domain_schema(p_tenant);

  IF v_deleted <> '{}'::jsonb THEN
    v_remaining := true;
  ELSE
    v_present := core.tenant_purge_remaining(p_tenant);
    IF cardinality(v_present) = 0 THEN
      v_remaining := false;
    ELSE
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

-- The unsigned receipt body. completedAt is fixed on the first call, so reruns return the
-- same body to sign.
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

-- Stores the signed receipt, marks the tenant 'deleted' (the tenants row stays as the
-- tombstone) and appends 'tenant.deleted' with the receipt. A second call returns the stored
-- receipt.
--
-- The event's actor is the administrator who requested the purge. The coordinator has no
-- request context, and core.record_tenant_event takes its actor from the request GUCs. This
-- function opens a platform context for tenant_purges.requested_by for the tombstone update
-- and the one event, and clears it again before it returns. A context already open in the
-- transaction is used only if it is that same platform principal. The event is the only row
-- the tombstone tenant keeps: it names no customer data, only the signed receipt.
CREATE FUNCTION core.tenant_purge_finish(p_tenant uuid, p_receipt jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.tenant_purges%ROWTYPE;
  v_fields jsonb;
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

  IF core.current_scope() IS NOT NULL THEN
    IF core.current_scope() IS DISTINCT FROM 'platform'
       OR core.current_principal_id() IS DISTINCT FROM v_row.requested_by THEN
      PERFORM core.fail_closed('conflict', 'request context already open');
    END IF;
  ELSE
    PERFORM set_config('agentdb.scope', 'platform', true);
    PERFORM set_config('agentdb.tenant_id', '', true);
    PERFORM set_config('agentdb.principal_id', v_row.requested_by::text, true);
    PERFORM set_config('agentdb.request_id', gen_random_uuid()::text, true);
    PERFORM set_config('agentdb.correlation_id', gen_random_uuid()::text, true);
    v_own_context := true;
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
  PERFORM core.record_tenant_event(
    p_tenant, 'tenant.deleted', jsonb_build_object('tenantId', p_tenant, 'receipt', p_receipt)
  );
  IF v_own_context THEN
    PERFORM set_config('agentdb.scope', '', true);
    PERFORM set_config('agentdb.principal_id', '', true);
    PERFORM set_config('agentdb.request_id', '', true);
    PERFORM set_config('agentdb.correlation_id', '', true);
  END IF;
  RETURN p_receipt;
END;
$$;
ALTER FUNCTION core.tenant_purge_finish(uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_finish(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_finish(uuid, jsonb) TO agentdb_coordinator;

-- The tombstone keeps only the tenant id. When a purged tenant becomes 'deleted', its slug
-- and display name, which name the customer, are replaced in the same update. The slug stays
-- valid for tenants_slug_check; the live slug index skips deleted tenants anyway.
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
