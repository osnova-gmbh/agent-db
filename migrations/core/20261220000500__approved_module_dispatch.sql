-- Approved first-party modules for the timestamp/GUC baseline. Tenant-supplied
-- SQL remains on the separate module-control path; this ABI is operator approved.
CREATE TABLE core.module_platform_contracts (
  major integer NOT NULL CHECK (major > 0), minor integer NOT NULL CHECK (minor >= 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (major, minor)
);
ALTER TABLE core.module_platform_contracts OWNER TO agentdb_owner;
REVOKE ALL ON core.module_platform_contracts FROM PUBLIC;
GRANT SELECT ON core.module_platform_contracts TO agentdb_api, agentdb_coordinator;
CREATE TRIGGER module_platform_contracts_immutable BEFORE UPDATE OR DELETE
  ON core.module_platform_contracts FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE TABLE core.approved_module_migrations (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  module_key text NOT NULL REFERENCES core.modules(module_key),
  migration_id text NOT NULL, sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (tenant_id, module_key, migration_id)
);
ALTER TABLE core.approved_module_migrations OWNER TO agentdb_owner;
REVOKE ALL ON core.approved_module_migrations FROM PUBLIC;
SELECT core.apply_forced_rls('core.approved_module_migrations');
CREATE POLICY approved_module_migrations_isolation ON core.approved_module_migrations
  USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id));
CREATE TRIGGER approved_module_migrations_immutable BEFORE UPDATE OR DELETE
  ON core.approved_module_migrations FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
ALTER TABLE core.agent_installation_modules ADD COLUMN approved_exports jsonb
  CHECK (approved_exports IS NULL OR jsonb_typeof(approved_exports)='array');

-- The context is issued only by module_dispatch, never supplied by an HTTP caller.
-- Approved exports receive no EXECUTE grant to API roles: all entry uses dispatch.
CREATE FUNCTION core.require_module_context(ctx jsonb, module_key text, capability text, callers text[])
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ctx IS NULL OR ctx IS DISTINCT FROM nullif(current_setting('agentdb.module_context',true),'')::jsonb
    OR ctx->>'moduleKey' IS DISTINCT FROM module_key
    OR NOT coalesce(ctx->'capabilities' ? capability,false)
    OR NOT coalesce(ctx->>'callerKind'=ANY(callers),false)
    OR (ctx->>'tenantId')::uuid IS DISTINCT FROM core.current_tenant_id() THEN
    PERFORM core.fail_closed('permission_denied','module context');
  END IF;
END $$;
ALTER FUNCTION core.require_module_context(jsonb,text,text,text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_module_context(jsonb,text,text,text[]) FROM PUBLIC;

-- The bounded module assertion dialect, also checked by module-kit on publication.
CREATE FUNCTION core.assert_module_value(s jsonb, v jsonb, depth integer DEFAULT 0)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE typ text := jsonb_typeof(v); k text; child jsonb; declared jsonb := s->'type';
BEGIN
  IF depth>12 OR v IS NULL OR (typ IN ('object','array') AND octet_length(v::text)>262144) OR NOT (
    declared=to_jsonb(typ) OR (typ='number' AND (declared='"integer"'::jsonb OR declared ? 'integer') AND abs((v::text)::numeric)<=9007199254740991 AND (v::text)::numeric=trunc((v::text)::numeric))
    OR (jsonb_typeof(declared)='array' AND declared ? typ)) THEN
    PERFORM core.fail_closed('validation_failed','module value type');
  END IF;
  IF s ? 'enum' AND NOT s->'enum' @> jsonb_build_array(v) THEN
    PERFORM core.fail_closed('validation_failed','module enum'); END IF;
  IF typ='object' THEN
    FOR k IN SELECT jsonb_array_elements_text(coalesce(s->'required','[]')) LOOP
      IF NOT v ? k THEN PERFORM core.fail_closed('validation_failed','module required field'); END IF;
    END LOOP;
    FOR k,child IN SELECT * FROM jsonb_each(v) LOOP
      IF NOT coalesce(s->'properties','{}') ? k THEN
        PERFORM core.fail_closed('validation_failed','module unknown field'); END IF;
      PERFORM core.assert_module_value(s->'properties'->k,child,depth+1);
    END LOOP;
  ELSIF typ='array' THEN
    IF jsonb_array_length(v)<coalesce((s->>'minItems')::integer,0)
       OR jsonb_array_length(v)>coalesce((s->>'maxItems')::integer,0) THEN
      PERFORM core.fail_closed('validation_failed','module array bounds'); END IF;
    FOR child IN SELECT jsonb_array_elements(v) LOOP
      PERFORM core.assert_module_value(s->'items',child,depth+1); END LOOP;
  ELSIF typ='string' THEN
    IF length(v#>>'{}')<coalesce((s->>'minLength')::integer,0)
       OR length(v#>>'{}')>coalesce((s->>'maxLength')::integer,65536) THEN
      PERFORM core.fail_closed('validation_failed','module string bounds'); END IF;
  ELSIF typ='number' THEN
    IF abs((v::text)::numeric)>1.7976931348623157e308 THEN
      PERFORM core.fail_closed('validation_failed','module finite number'); END IF;
    IF (s ? 'minimum' AND (v::text)::numeric<(s->>'minimum')::numeric)
       OR (s ? 'maximum' AND (v::text)::numeric>(s->>'maximum')::numeric) THEN
      PERFORM core.fail_closed('validation_failed','module number bounds'); END IF;
  END IF;
END $$;
ALTER FUNCTION core.assert_module_value(jsonb,jsonb,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_module_value(jsonb,jsonb,integer) FROM PUBLIC;

CREATE FUNCTION core.module_dispatch(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid; actor uuid := core.current_principal_id(); inst uuid; caller text;
  e core.executions; installed core.tenant_module_installations; manifest jsonb; ex jsonb;
  ctx jsonb; result jsonb; replay jsonb; prior text := current_setting('agentdb.module_context',true);
  operation text := 'module:' || (p->>'moduleKey') || ':' || (p->>'exportKey');
BEGIN
  IF core.current_scope()='worker' THEN
    PERFORM core.bind_worker_attempt((p->>'attemptId')::uuid,p->>'attemptToken');
    e := core.live_worker_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
    IF e.attempt_id IS DISTINCT FROM (p->>'attemptId')::uuid THEN
      PERFORM core.fail_closed('stale_attempt','module execution'); END IF;
    SELECT installation_id INTO inst FROM core.runs WHERE tenant_id=e.tenant_id AND run_id=e.run_id;
    SELECT principal_id INTO actor FROM core.agent_installations
      WHERE tenant_id=e.tenant_id AND installation_id=inst AND lifecycle IN ('active','draining','retained');
    caller := 'fenced_worker';
  ELSE
    PERFORM core.require_scope('tenant'); caller := 'tenant_client';
  END IF;
  t := core.current_tenant_id();
  PERFORM core.require_active_tenant(t);
  IF actor IS NULL OR NOT EXISTS (SELECT FROM core.principals WHERE principal_id=actor AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','module principal'); END IF;
  IF p->>'kind'='command' THEN
    SELECT * INTO installed FROM core.tenant_module_installations
      WHERE tenant_id=t AND module_key=p->>'moduleKey' AND status='active' FOR SHARE;
  ELSE
    SELECT * INTO installed FROM core.tenant_module_installations
      WHERE tenant_id=t AND module_key=p->>'moduleKey' AND status='active';
  END IF;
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
  IF NOT EXISTS (SELECT FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=actor
      AND g.revoked_at IS NULL AND g.scope='{}'::jsonb
      AND g.capability IN (ex->>'capability',installed.module_key||'.*','admin.*')) THEN
    PERFORM core.fail_closed('permission_denied','module capability'); END IF;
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
  IF p->>'kind'='command' THEN
    PERFORM core.finish_idempotency(t,actor,operation,p_key,200,result,NULL,NULL);
  END IF;
  RETURN result;
END $$;
ALTER FUNCTION core.module_dispatch(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_dispatch(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.module_dispatch(jsonb,text,bytea) TO agentdb_api;

CREATE FUNCTION core.module_resource_dispatch(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE installed record; resource jsonb; found_resource jsonb; found_module text; export_key text; payload jsonb := coalesce(p->'input','{}'); kind text; selected jsonb; result jsonb; projected jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  FOR installed IN SELECT i.module_key,v.manifest FROM core.tenant_module_installations i
    JOIN core.module_versions v ON v.module_key=i.module_key AND v.version=i.module_version AND v.artifact_sha256=i.artifact_sha256
    JOIN core.modules m ON m.module_key=i.module_key
    WHERE i.tenant_id=core.current_tenant_id() AND i.status='active' AND m.publication_authority='approved_first_party'
      AND v.manifest#>>'{platform,contract,major}'='2'
  LOOP
    SELECT value INTO resource FROM jsonb_array_elements(installed.manifest->'resources') WHERE value->>'key'=p->>'resourceKey';
    IF resource IS NOT NULL THEN
      IF found_module IS NOT NULL THEN PERFORM core.fail_closed('version_conflict','resource collision'); END IF;
      found_module := installed.module_key; found_resource := resource;
      export_key := CASE p->>'operation' WHEN 'list' THEN resource->>'list' WHEN 'get' THEN resource->>'get'
        WHEN 'create' THEN resource->>'create' WHEN 'action' THEN resource->'actions'->>(p->>'actionKey') ELSE NULL END;
    END IF;
  END LOOP;
  IF found_module IS NULL OR export_key IS NULL THEN PERFORM core.fail_closed('not_found','module resource'); END IF;
  kind := CASE WHEN p->>'operation' IN ('get','list') THEN 'query' ELSE 'command' END;
  IF p->>'operation'='list' THEN
    selected := payload->'select'; payload := payload-'select';
    IF selected IS NOT NULL THEN
      IF jsonb_typeof(selected)<>'array' THEN PERFORM core.fail_closed('validation_failed','module field selection'); END IF;
      IF jsonb_array_length(selected) NOT BETWEEN 1 AND 64
        OR EXISTS(SELECT FROM jsonb_array_elements(selected) f WHERE jsonb_typeof(f)<>'string' OR NOT found_resource->'fields' ? (f#>>'{}')) THEN
        PERFORM core.fail_closed('validation_failed','module field selection'); END IF;
    END IF;
    payload := jsonb_build_object('limit',25,'after','') || payload;
  END IF;
  IF p ? 'objectId' THEN payload := payload || jsonb_build_object('objectId',p->>'objectId'); END IF;
  result := core.module_dispatch(jsonb_build_object('moduleKey',found_module,'exportKey',export_key,'kind',kind,'input',payload),p_key,p_hash);
  IF selected IS NOT NULL THEN
    SELECT coalesce(jsonb_agg((SELECT jsonb_object_agg(key,value) FROM jsonb_each(item) WHERE key='objectId' OR selected ? key) ORDER BY position),'[]')
      INTO projected FROM jsonb_array_elements(result->'items') WITH ORDINALITY AS items(item,position);
    result := jsonb_set(result,'{items}',projected);
  END IF;
  RETURN result;
END $$;
ALTER FUNCTION core.module_resource_dispatch(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_resource_dispatch(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.module_resource_dispatch(jsonb,text,bytea) TO agentdb_api;

INSERT INTO core.module_platform_contracts (major, minor, sha256) VALUES (2, 0, 'c38663060dde2ccc0616da009d2c9695f99161ae252984d8fd67acd314b673a4');

CREATE FUNCTION core.module_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE resources jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT coalesce(jsonb_agg(r.value || jsonb_build_object('moduleKey',i.module_key,
    'moduleVersion',i.module_version,'artifactSha256',i.artifact_sha256) ORDER BY i.module_key,r.value->>'key'),'[]')
    INTO resources
    FROM core.tenant_module_installations i JOIN core.module_versions v
      ON v.module_key=i.module_key AND v.version=i.module_version AND v.artifact_sha256=i.artifact_sha256
    JOIN core.modules m ON m.module_key=i.module_key
    CROSS JOIN LATERAL jsonb_array_elements(v.manifest->'resources') r(value)
    WHERE i.tenant_id=core.current_tenant_id() AND i.status='active'
      AND m.publication_authority='approved_first_party' AND v.manifest#>>'{platform,contract,major}'='2'
      AND EXISTS(SELECT FROM jsonb_array_elements(v.manifest->'exports') e(value)
        JOIN core.capability_grants g ON g.tenant_id=i.tenant_id AND g.principal_id=core.current_principal_id()
          AND g.revoked_at IS NULL AND g.scope='{}' AND g.capability IN(e.value->>'capability',i.module_key||'.*','admin.*')
        WHERE e.value->>'key'=r.value->>'list' AND e.value->'callerKinds' ? 'tenant_client');
  RETURN jsonb_build_object('formatVersion',1,'resources',resources,'packageContracts','[]'::jsonb);
END $$;
ALTER FUNCTION core.module_catalog() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.module_catalog() TO agentdb_api;

CREATE TRIGGER approved_module_versions_immutable BEFORE UPDATE OR DELETE
  ON core.module_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Runtime requires the exact declared export identities, including during
-- readiness. Package pins cannot change while an admitted run is live.
CREATE OR REPLACE FUNCTION core.installation_packages(p_tenant uuid, p_inst uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',m.module_key,
    'version',m.module_version,'artifactSha256',m.artifact_sha256,
    'exports',coalesce(b.approved_exports,'[]'::jsonb)) ORDER BY m.module_key),'[]')
    FROM core.agent_installation_modules b JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    WHERE b.tenant_id=p_tenant AND b.installation_id=p_inst AND m.status='active');
END $$;

CREATE FUNCTION core.lock_approved_module_admission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  -- Same tenant gate as the installer, including first installation: checking
  -- only existing bindings would race a concurrent first binding.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text,168));
  RETURN NEW;
END $$;
ALTER FUNCTION core.lock_approved_module_admission() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_approved_module_admission() FROM PUBLIC;
CREATE TRIGGER runs_approved_module_admission BEFORE INSERT ON core.runs
  FOR EACH ROW EXECUTE FUNCTION core.lock_approved_module_admission();

-- Durable success receipts back the install result's attemptId and inspection.
CREATE TABLE core.approved_module_receipts (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  attempt_id uuid NOT NULL,
  module_key text NOT NULL,
  module_version text NOT NULL,
  artifact_sha256 text NOT NULL CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  revision bigint NOT NULL CHECK (revision > 0),
  installation_id uuid,
  exports jsonb NOT NULL CHECK (jsonb_typeof(exports)='array'),
  reused boolean NOT NULL,
  database_principal text NOT NULL DEFAULT session_user,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,attempt_id),
  FOREIGN KEY (module_key,module_version) REFERENCES core.module_versions(module_key,version),
  FOREIGN KEY (tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id)
);
ALTER TABLE core.approved_module_receipts OWNER TO agentdb_owner;
REVOKE ALL ON core.approved_module_receipts FROM PUBLIC;
SELECT core.apply_forced_rls('core.approved_module_receipts');
CREATE POLICY approved_module_receipts_isolation ON core.approved_module_receipts
  USING(core.tenant_visible(tenant_id)) WITH CHECK(core.tenant_visible(tenant_id));
CREATE TRIGGER approved_module_receipts_immutable BEFORE UPDATE OR DELETE
  ON core.approved_module_receipts FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
