-- Follow-up 7: security pass 1, tenant offboarding and module exports.
-- M3: core.cmd_delete_tenant no longer switches guard triggers off (ALTER TABLE ... DISABLE
-- TRIGGER USER took a table lock and opened every tenant's rows to the purge). The guards ask
-- core.tenant_purge_allows instead: true only for agentdb_owner, inside the command, for the one
-- tenant named by the transaction-local agentdb.tenant_purge setting and in lifecycle 'deleting'.
-- Sealed Merkle batches are kept, so tombstoned events stay verifiable. The business-rule
-- version guard of 20261218020000 already calls core.tenant_purge_allows; this file defines it.
-- The deletion now runs in bounded steps (one transaction per call) and revokes the principals
-- whose only tenant is the deleted one; see core.cmd_delete_tenant below.
-- M5: the dead-letter list is tenant scope only and lists the caller's tenant only.
-- M7: module dispatch calls only an export that is SECURITY DEFINER, owned by agentdb_owner and
-- has the exact (jsonb, jsonb) signature. Owners, definer rights and grants of the replaced
-- functions stay as released; only the functions changed here get search_path pg_catalog, pg_temp.
-- Released files stay unchanged (append-only).
SET LOCAL check_function_bodies = off;
CREATE FUNCTION core.tenant_purge_allows(p_tenant_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_tenant_id IS NULL OR current_user <> 'agentdb_owner'
     OR NULLIF(current_setting('agentdb.tenant_purge', true), '') IS DISTINCT FROM p_tenant_id::text THEN
    RETURN false;
  END IF;
  RETURN EXISTS (SELECT FROM core.tenants t WHERE t.tenant_id = p_tenant_id AND t.lifecycle = 'deleting');
END $$;
ALTER FUNCTION core.tenant_purge_allows(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_allows(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_purge_allows(uuid) TO agentdb_api, agentdb_coordinator;
CREATE OR REPLACE FUNCTION core.reject_immutable_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Tenant offboarding (core.cmd_delete_tenant) deletes the rows of the tenant being deleted.
  IF TG_OP = 'DELETE' AND current_user = 'agentdb_owner'
     AND core.tenant_purge_allows(NULLIF(to_jsonb(OLD) ->> 'tenant_id', '')::uuid) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'immutable_record' USING ERRCODE = '55000',
          DETAIL = format('%I.%I rows are immutable', TG_TABLE_SCHEMA, TG_TABLE_NAME);
END $$;
CREATE OR REPLACE FUNCTION core.guard_message_binding_retention() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog, pg_temp AS $$
DECLARE expired boolean:=false;
BEGIN
 -- Tenant offboarding (core.cmd_delete_tenant) deletes the bindings of the tenant being deleted.
 IF TG_OP='DELETE' AND current_user='agentdb_owner' AND core.tenant_purge_allows(OLD.tenant_id) THEN
  RETURN OLD;
 END IF;
 IF TG_OP='DELETE' AND current_user='agentdb_owner' THEN
  SELECT r.lifecycle IN('succeeded','failed','cancelled')
   AND r.updated_at+(OLD.retain_until-OLD.created_at)<clock_timestamp()
   AND OLD.retain_until<clock_timestamp() INTO expired
   FROM core.runs r WHERE r.tenant_id=OLD.tenant_id AND r.run_id=OLD.run_id;
 END IF;
 IF expired IS NOT TRUE THEN PERFORM core.fail_closed('invalid_transition','message identity retained'); END IF;
 RETURN OLD;
END; $$;
CREATE OR REPLACE FUNCTION core.guard_events_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Tenant offboarding (core.cmd_delete_tenant) tombstones the tenant's events: only payload,
  -- config_fingerprint, source_identity and request_id are cleared; payload_sha256, the Merkle
  -- batch link and every other column stay.
  IF TG_OP = 'UPDATE' AND current_user = 'agentdb_owner' AND core.tenant_purge_allows(OLD.tenant_id)
     AND NEW.payload = '{}'::jsonb AND NEW.config_fingerprint = '{}'::jsonb
     AND NEW.source_identity IS NULL AND NEW.request_id IS NULL
     AND to_jsonb(NEW) - ARRAY['payload', 'config_fingerprint', 'source_identity', 'request_id']
         = to_jsonb(OLD) - ARRAY['payload', 'config_fingerprint', 'source_identity', 'request_id'] THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'core.events is append-only' USING ERRCODE = '55000'; END IF;
  IF OLD.merkle_batch_id IS NOT NULL OR NEW.merkle_batch_id IS NULL OR NEW.seq <> OLD.seq
     OR NEW.tenant_id <> OLD.tenant_id OR NEW.event_id <> OLD.event_id OR NEW.event_type <> OLD.event_type
     OR NEW.payload IS DISTINCT FROM OLD.payload OR NEW.payload_sha256 <> OLD.payload_sha256
     OR NEW.config_fingerprint IS DISTINCT FROM OLD.config_fingerprint THEN
    RAISE EXCEPTION 'core.events rows are immutable except initial merkle_batch_id sealing' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END; $$;
-- Tenant offboarding runs in bounded steps. Each call deletes at most p_batch_rows rows
-- (default 10000, at most 100000) in its own transaction and returns lifecycle 'deleting'
-- with complete = false until nothing is left; the caller repeats the call. The first call
-- moves the suspended tenant to 'deleting' (no request context opens for it from then on) and
-- revokes the principals whose only tenant this is: status 'revoked', display name replaced,
-- identities (issuer, subject, public key) deleted. The principal row stays because kept
-- event tombstones reference it. Artifact bodies live in the object store under
-- objectPrefix; the final result names that prefix for the store's tenant prefix deletion.
DROP FUNCTION core.cmd_delete_tenant(uuid);
CREATE FUNCTION core.cmd_delete_tenant(p_tenant_id uuid, p_batch_rows integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_budget bigint := LEAST(GREATEST(coalesce(p_batch_rows, 10000), 1), 100000);
  v_lifecycle text; v_version bigint; v_all regclass[]; v_left regclass[] := '{}';
  v_next regclass[]; v_t regclass; v_n bigint; v_rows bigint := 0; v_events bigint := 0;
  v_people bigint := 0; v_broken oid[] := '{}'; v_fk record; v_has boolean;
BEGIN
  PERFORM core.require_scope('platform');
  IF NOT EXISTS (SELECT FROM core.principals WHERE principal_id = core.current_principal_id()
      AND kind = 'platform_admin' AND status = 'active') THEN
    PERFORM core.fail_closed('permission_denied', 'platform administrator required');
  END IF;
  SELECT lifecycle, version INTO v_lifecycle, v_version FROM core.tenants
   WHERE tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'tenant must be suspended'); END IF;
  IF v_lifecycle NOT IN ('suspended', 'deleting') THEN
    PERFORM core.fail_closed('invalid_transition', 'tenant must be suspended');
  END IF;
  IF v_lifecycle = 'suspended' THEN
    WITH member AS (
      SELECT principal_id, tenant_id FROM core.memberships
      UNION ALL SELECT principal_id, tenant_id FROM core.agent_group_members
      UNION ALL SELECT principal_id, tenant_id FROM core.capability_grants
      UNION ALL SELECT principal_id, tenant_id FROM core.pool_workers),
    alone AS (
      SELECT DISTINCT m.principal_id FROM member m JOIN core.principals x ON x.principal_id = m.principal_id
       WHERE m.tenant_id = p_tenant_id AND x.kind <> 'platform_admin'
         AND NOT EXISTS (SELECT FROM core.operator_bootstrap b WHERE b.principal_id = m.principal_id)
         AND NOT EXISTS (SELECT FROM member o JOIN core.tenants t ON t.tenant_id = o.tenant_id
              WHERE o.principal_id = m.principal_id AND o.tenant_id <> p_tenant_id
                AND t.lifecycle NOT IN ('deleting', 'deleted'))),
    gone AS (DELETE FROM core.principal_identities i USING alone a WHERE i.principal_id = a.principal_id)
    UPDATE core.principals x SET status = 'revoked', display_name = 'deleted principal',
           version = x.version + 1, updated_at = clock_timestamp()
      FROM alone a WHERE x.principal_id = a.principal_id;
    GET DIAGNOSTICS v_people = ROW_COUNT;
    UPDATE core.tenants SET lifecycle = 'deleting', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant_id;
    v_version := v_version + 1;
  END IF;
  PERFORM set_config('agentdb.tenant_purge', p_tenant_id::text, true);
  SELECT array_agg(c.oid::regclass) INTO v_all
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
   WHERE n.nspname = 'core' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     AND c.oid NOT IN ('core.tenants'::regclass, 'core.events'::regclass,
                       'core.event_merkle_batches'::regclass);
  FOREACH v_t IN ARRAY coalesce(v_all, '{}') LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE tenant_id = $1)', v_t) INTO v_has USING p_tenant_id;
    IF v_has THEN v_left := v_left || v_t; END IF;
  END LOOP;
  <<purge>>
  WHILE cardinality(v_left) > 0 LOOP
    SELECT array_agg(t) INTO v_next FROM unnest(v_left) t WHERE NOT EXISTS (
      SELECT FROM pg_catalog.pg_constraint k WHERE k.contype = 'f' AND k.confrelid = t
        AND k.conrelid <> t AND k.conrelid = ANY (v_left) AND k.conparentid = 0
        AND k.oid <> ALL (v_broken));
    IF v_next IS NULL THEN
      FOR v_fk IN SELECT k.oid, k.conrelid::regclass AS tbl,
               string_agg(format('%I = NULL', a.attname), ', ') AS sets FROM pg_catalog.pg_constraint k
          JOIN pg_catalog.pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
         WHERE k.contype = 'f' AND k.conrelid = ANY (v_left) AND k.confrelid = ANY (v_left)
           AND k.conrelid <> k.confrelid AND k.conparentid = 0 AND k.oid <> ALL (v_broken)
           AND a.attname <> 'tenant_id' GROUP BY k.oid, k.conrelid
        HAVING bool_and(NOT a.attnotnull) LOOP
        EXECUTE format('UPDATE %s SET %s WHERE tenant_id = $1', v_fk.tbl, v_fk.sets) USING p_tenant_id;
        v_broken := v_broken || v_fk.oid;
      END LOOP;
      IF NOT FOUND THEN
        PERFORM core.fail_closed('internal_error', 'tenant tables form a foreign key cycle');
      END IF;
      CONTINUE;
    END IF;
    FOREACH v_t IN ARRAY v_next LOOP
      EXECUTE format('DELETE FROM %1$s WHERE (tableoid, ctid) IN (SELECT tableoid, ctid FROM %1$s
        WHERE tenant_id = $1 LIMIT $2)', v_t) USING p_tenant_id, v_budget - v_rows;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_rows := v_rows + v_n;
      EXIT purge WHEN v_rows >= v_budget;
    END LOOP;
    v_left := ARRAY(SELECT t FROM unnest(v_left) t WHERE t <> ALL (v_next));
  END LOOP;
  IF v_rows < v_budget THEN
    UPDATE core.events SET payload = '{}'::jsonb, config_fingerprint = '{}'::jsonb,
           source_identity = NULL, request_id = NULL
     WHERE (tableoid, ctid) IN (SELECT tableoid, ctid FROM core.events WHERE tenant_id = p_tenant_id
       AND (payload <> '{}'::jsonb OR config_fingerprint <> '{}'::jsonb
         OR source_identity IS NOT NULL OR request_id IS NOT NULL) LIMIT v_budget - v_rows);
    GET DIAGNOSTICS v_events = ROW_COUNT;
  END IF;
  IF v_rows + v_events >= v_budget THEN
    PERFORM set_config('agentdb.tenant_purge', '', true);
    RETURN jsonb_build_object('tenantId', p_tenant_id, 'lifecycle', 'deleting', 'complete', false,
      'version', v_version, 'deletedRows', v_rows, 'tombstonedEvents', v_events,
      'revokedPrincipals', v_people);
  END IF;
  PERFORM set_config('agentdb.tenant_purge', '', true);
  UPDATE core.tenants SET lifecycle = 'deleted', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant_id;
  PERFORM core.record_tenant_event(p_tenant_id, 'tenant.deleted', '{}'::jsonb);
  RETURN jsonb_build_object('tenantId', p_tenant_id, 'lifecycle', 'deleted', 'complete', true,
    'version', v_version + 1, 'deletedRows', v_rows, 'tombstonedEvents', v_events,
    'revokedPrincipals', v_people, 'objectPrefix', 't/' || p_tenant_id::text || '/');
END $$;
CREATE OR REPLACE FUNCTION core.cmd_list_dead_queue_items(p_definition uuid DEFAULT NULL, p_limit integer DEFAULT NULL,
  p_after text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid;
  lim integer := LEAST(GREATEST(coalesce(p_limit, 100), 1), 1000); items jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  t := core.require_queue_admin();
  IF t IS NULL THEN PERFORM core.fail_closed('permission_denied', 'scope'); END IF;
  IF p_after IS NOT NULL AND p_after !~ '^[0-9a-f-]{36}$' THEN
    PERFORM core.fail_closed('validation_failed', 'queue cursor');
  END IF;
  SELECT coalesce(jsonb_agg(core.queue_item_json(q) ORDER BY q.item_id DESC), '[]'::jsonb) INTO items
    FROM (SELECT * FROM core.queue v
      WHERE v.tenant_id = t AND v.state = 'dead' AND v.discarded_at IS NULL
        AND (p_definition IS NULL OR v.definition_id = p_definition)
        AND (p_after IS NULL OR v.item_id < p_after::uuid)
      ORDER BY v.item_id DESC LIMIT lim) q;
  RETURN jsonb_strip_nulls(jsonb_build_object('items', items,
    'after', CASE WHEN jsonb_array_length(items) = lim THEN items->(lim - 1)->>'itemId' END));
END $$;
CREATE OR REPLACE FUNCTION core.module_dispatch(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid; export_fn regprocedure; actor uuid := core.current_principal_id(); inst uuid; caller text;
  e core.executions; installed core.tenant_module_installations; manifest jsonb; ex jsonb;
  ctx jsonb; result jsonb; replay jsonb; prior text := current_setting('agentdb.module_context',true);
  operation text := 'module:' || (p->>'moduleKey') || ':' || (p->>'exportKey');
BEGIN
  IF core.current_scope()='worker' THEN PERFORM core.bind_worker_attempt((p->>'attemptId')::uuid,p->>'attemptToken');
    e := core.live_worker_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
    IF e.attempt_id IS DISTINCT FROM (p->>'attemptId')::uuid THEN
      PERFORM core.fail_closed('stale_attempt','module execution'); END IF;
    SELECT installation_id INTO inst FROM core.runs WHERE tenant_id=e.tenant_id AND run_id=e.run_id;
    SELECT principal_id INTO actor FROM core.agent_installations
      WHERE tenant_id=e.tenant_id AND installation_id=inst AND lifecycle IN ('active','draining','retained');
    caller := 'fenced_worker';
  ELSE
    PERFORM core.require_scope('tenant'); caller := 'tenant_client'; END IF;
  t := core.current_tenant_id(); PERFORM core.require_active_tenant(t);
  IF actor IS NULL OR NOT EXISTS (SELECT FROM core.principals WHERE principal_id=actor AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','module principal'); END IF;
  SELECT * INTO installed FROM core.tenant_module_installations
    WHERE tenant_id=t AND module_key=p->>'moduleKey' AND status='active';
  SELECT v.manifest INTO manifest FROM core.module_versions v JOIN core.modules m USING(module_key)
    WHERE v.module_key=installed.module_key AND v.version=installed.module_version
      AND v.artifact_sha256=installed.artifact_sha256 AND m.publication_authority='approved_first_party'
      AND v.manifest#>>'{platform,contract,major}'='2';
  IF manifest IS NULL THEN PERFORM core.fail_closed('capability_not_installed','approved module'); END IF;
  SELECT value INTO ex FROM jsonb_array_elements(manifest->'exports')
    WHERE value->>'key'=p->>'exportKey' AND value->>'kind'=p->>'kind';
  IF ex IS NULL OR NOT coalesce(ex->'callerKinds' ? caller,false)
    OR jsonb_array_length(coalesce(ex->'requiredPolicies','[]'))<>0 THEN
    PERFORM core.fail_closed('permission_denied','module export'); END IF;
  IF caller='fenced_worker' AND NOT EXISTS (
    SELECT FROM core.agent_installation_modules b
    WHERE b.tenant_id=t AND b.installation_id=inst AND b.module_key=installed.module_key
      AND b.approved_exports @> jsonb_build_array(jsonb_build_object('key',ex->>'key',
        'kind',ex->>'kind','exportVersion',ex->>'version','contractId',ex->>'contractId'))) THEN
    PERFORM core.fail_closed('capability_not_installed','module binding'); END IF;
  IF (caller='fenced_worker' OR p ? 'moduleVersion') AND p->>'moduleVersion' IS DISTINCT FROM installed.module_version
    OR (caller='fenced_worker' OR p ? 'artifactSha256') AND p->>'artifactSha256' IS DISTINCT FROM installed.artifact_sha256
    OR (caller='fenced_worker' OR p ? 'exportVersion') AND p->>'exportVersion' IS DISTINCT FROM ex->>'version'
    OR (caller='fenced_worker' OR p ? 'contractId') AND p->>'contractId' IS DISTINCT FROM ex->>'contractId' THEN
    PERFORM core.fail_closed('version_conflict','module pins'); END IF;
  IF caller='fenced_worker' THEN PERFORM 1 FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=actor
      AND g.revoked_at IS NULL AND g.scope=jsonb_build_object('moduleKey',installed.module_key)
      AND g.capability=ex->>'capability';
    IF NOT FOUND THEN
      IF p->>'kind'='command' THEN PERFORM core.fail_closed('not_found','module export'); END IF;
      PERFORM core.fail_closed('permission_denied','module capability'); END IF;
  ELSIF NOT core.tenant_export_allowed(t,actor,installed.module_key,ex->>'capability') THEN
    PERFORM core.fail_closed('permission_denied','module capability'); END IF;
  -- This function runs as agentdb_owner: a SECURITY INVOKER export would run with core
  -- authority. Only the install-verified shape is called: SECURITY DEFINER, owned by
  -- agentdb_owner, exactly (jsonb, jsonb). Anything else fails closed.
  export_fn := to_regprocedure(format('%I.%I(jsonb,jsonb)',installed.schema_name,ex->>'functionName'));
  IF export_fn IS NULL OR NOT EXISTS (SELECT FROM pg_catalog.pg_proc f WHERE f.oid=export_fn AND f.prosecdef
      AND f.proowner=(SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname='agentdb_owner')) THEN
    PERFORM core.fail_closed('validation_failed','module export must be security definer'); END IF;
  PERFORM core.assert_module_value(ex->'inputSchema',p->'input');
  IF p->>'kind'='command' THEN
    IF p_key IS NULL OR p_hash IS NULL THEN PERFORM core.fail_closed('validation_failed','module idempotency'); END IF;
    replay := core.claim_idempotency(t,actor,operation,p_key,p_hash);
    IF replay IS NOT NULL THEN RETURN replay; END IF;
  END IF;
  ctx := jsonb_build_object('tenantId',t,'moduleKey',installed.module_key,'installationId',inst,
    'callerKind',caller,'capabilities',jsonb_build_array(ex->>'capability'));
  PERFORM set_config('agentdb.module_context',ctx::text,true);
  EXECUTE format('SELECT %I.%I($1,$2)',installed.schema_name,ex->>'functionName') INTO result USING ctx,p->'input';
  PERFORM set_config('agentdb.module_context',coalesce(prior,''),true);
  PERFORM core.assert_module_value(ex->'outputSchema',result);
  IF p->>'kind'='command' THEN PERFORM core.finish_idempotency(t,actor,operation,p_key,200,result,NULL,NULL);
  END IF;
  RETURN result;
END $$;
DO $own$ DECLARE f regprocedure; BEGIN FOREACH f IN ARRAY ARRAY[
  'core.reject_immutable_mutation()', 'core.guard_message_binding_retention()',
  'core.guard_events_append_only()', 'core.cmd_delete_tenant(uuid,integer)',
  'core.cmd_list_dead_queue_items(uuid,integer,text)',
  'core.module_dispatch(jsonb,text,bytea)']::regprocedure[] LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner', f);
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f); END LOOP; END $own$;
GRANT EXECUTE ON FUNCTION core.cmd_delete_tenant(uuid,integer), core.cmd_list_dead_queue_items(uuid,integer,text),
  core.module_dispatch(jsonb,text,bytea) TO agentdb_api;
