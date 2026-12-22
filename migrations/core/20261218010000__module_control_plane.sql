SET LOCAL check_function_bodies = off;

-- Module/schema control plane (slice 2A): module catalog, tenant installations,
-- agent-installation bindings and tenant provisioner grants. Tenant-scoped tables
-- carry tenant_id-first primary keys and forced GUC RLS via core.tenant_visible(tenant_id).

CREATE TABLE core.modules (
  module_key text PRIMARY KEY,
  publication_authority text NOT NULL DEFAULT 'approved_first_party',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT modules_key_check
    CHECK (module_key = lower(btrim(module_key)) AND module_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
  CONSTRAINT modules_authority_check
    CHECK (publication_authority IN ('approved_first_party', 'tenant_provisioner'))
);
ALTER TABLE core.modules OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.modules FROM PUBLIC;
GRANT SELECT ON TABLE core.modules TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.module_versions (
  module_key text NOT NULL REFERENCES core.modules (module_key),
  version text NOT NULL,
  artifact_sha256 text NOT NULL,
  manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  contract_bundle jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (module_key, version),
  CONSTRAINT module_versions_version_check
    CHECK (char_length(version) BETWEEN 1 AND 64 AND version = btrim(version)),
  CONSTRAINT module_versions_sha_check CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT module_versions_manifest_check CHECK (jsonb_typeof(manifest) = 'object'),
  CONSTRAINT module_versions_bundle_check CHECK (jsonb_typeof(contract_bundle) = 'object')
);
ALTER TABLE core.module_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.module_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.module_versions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.module_exports (
  module_key text NOT NULL,
  version text NOT NULL,
  export_key text NOT NULL,
  export_kind text NOT NULL,
  signature text,
  PRIMARY KEY (module_key, version, export_key),
  FOREIGN KEY (module_key, version) REFERENCES core.module_versions (module_key, version),
  CONSTRAINT module_exports_kind_check CHECK (export_kind IN ('function', 'view', 'table', 'type'))
);
ALTER TABLE core.module_exports OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.module_exports FROM PUBLIC;
GRANT SELECT ON TABLE core.module_exports TO agentdb_api, agentdb_coordinator;

-- Deterministic per-tenant schema name: tenant_t_<32 hex chars>.
CREATE FUNCTION core.tenant_schema_name(p_tenant_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 'tenant_t_' || replace(p_tenant_id::text, '-', '');
$$;
ALTER FUNCTION core.tenant_schema_name(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_schema_name(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_schema_name(uuid) TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.tenant_module_installations (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  module_key text NOT NULL,
  module_version text NOT NULL,
  schema_name text NOT NULL,
  artifact_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  max_schema text NOT NULL DEFAULT 'closed',
  revision bigint NOT NULL DEFAULT 1,
  applied_by uuid REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, module_key),
  CONSTRAINT tenant_module_installations_key_check
    CHECK (module_key = lower(btrim(module_key)) AND module_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
  CONSTRAINT tenant_module_installations_schema_check
    CHECK (schema_name = core.tenant_schema_name(tenant_id)),
  CONSTRAINT tenant_module_installations_sha_check CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT tenant_module_installations_status_check
    CHECK (status IN ('active', 'suspended', 'retired')),
  CONSTRAINT tenant_module_installations_max_schema_check
    CHECK (max_schema IN ('closed', 'open')),
  CONSTRAINT tenant_module_installations_revision_check CHECK (revision >= 1)
);
ALTER TABLE core.tenant_module_installations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenant_module_installations FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.tenant_module_installations
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.tenant_module_installations');
CREATE POLICY tenant_module_installations_isolation ON core.tenant_module_installations
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.agent_installation_modules (
  tenant_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  module_key text NOT NULL,
  approved_exports jsonb
    CHECK (approved_exports IS NULL OR jsonb_typeof(approved_exports) = 'array'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, installation_id, module_key),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, module_key)
    REFERENCES core.tenant_module_installations (tenant_id, module_key)
);
ALTER TABLE core.agent_installation_modules OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_installation_modules FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON TABLE core.agent_installation_modules
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_installation_modules');
CREATE POLICY agent_installation_modules_isolation ON core.agent_installation_modules
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Tenant provisioner authority: which principal may apply which module keys, and
-- whether Day-2 CREATE OR REPLACE FUNCTION / open maxSchema updates are permitted.
CREATE TABLE core.tenant_provisioner_grants (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  grant_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  module_key_pattern text NOT NULL,
  allow_replace_function boolean NOT NULL DEFAULT false,
  allow_open_schema boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, grant_id),
  CONSTRAINT tenant_provisioner_grants_pattern_check
    CHECK (module_key_pattern ~ '^([a-z][a-z0-9._-]{1,95}|\*)$')
);
CREATE INDEX tenant_provisioner_grants_principal_idx
  ON core.tenant_provisioner_grants (tenant_id, principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.tenant_provisioner_grants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenant_provisioner_grants FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.tenant_provisioner_grants
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.tenant_provisioner_grants');
CREATE POLICY tenant_provisioner_grants_isolation ON core.tenant_provisioner_grants
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Approved first-party modules. Tenant-supplied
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

-- Resolve only bound worker exports against the installed artifact. A missing
-- exact grant is a readiness failure, never an invitation to use core authority.
CREATE FUNCTION core.worker_module_grants(t uuid, inst uuid)
RETURNS TABLE(module_key text, capability text, allowed boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT DISTINCT b.module_key, ex->>'capability', EXISTS (
    SELECT FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=i.principal_id
      AND g.revoked_at IS NULL AND g.scope=jsonb_build_object('moduleKey',b.module_key)
      AND g.capability=ex->>'capability')
  FROM core.agent_installations i JOIN core.agent_installation_modules b USING(tenant_id,installation_id)
    JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    JOIN core.module_versions v ON v.module_key=b.module_key AND v.version=m.module_version
      AND v.artifact_sha256=m.artifact_sha256
    CROSS JOIN LATERAL jsonb_array_elements(v.manifest->'exports') ex
  WHERE i.tenant_id=t AND i.installation_id=inst AND m.status='active'
    AND ex->'callerKinds' ? 'fenced_worker'
    AND b.approved_exports @> jsonb_build_array(jsonb_build_object('key',ex->>'key',
      'kind',ex->>'kind','exportVersion',ex->>'version','contractId',ex->>'contractId'))
$$;
ALTER FUNCTION core.worker_module_grants(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_module_grants(uuid,uuid) FROM PUBLIC;

-- A bound agent using the tenant resource facade must present the same
-- exact module scope. Preserve the existing tenant policy only for non-agents.
CREATE FUNCTION core.tenant_export_allowed(t uuid, actor uuid, module text, required_cap text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.capability_grants g
    WHERE g.tenant_id=t AND g.principal_id=actor AND g.revoked_at IS NULL
      AND CASE WHEN EXISTS (SELECT FROM core.agent_installations i
        WHERE i.tenant_id=t AND i.principal_id=actor)
      THEN g.scope=jsonb_build_object('moduleKey',module) AND g.capability=required_cap
      ELSE g.scope='{}' AND g.capability IN(required_cap,module||'.*','admin.*') END)
$$;
ALTER FUNCTION core.tenant_export_allowed(uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_export_allowed(uuid,uuid,text,text) FROM PUBLIC;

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
  -- No row lock (no FOR SHARE): the lookup writes no WAL; a status change takes
  -- effect at the next dispatch.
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
  IF caller='fenced_worker' THEN
    PERFORM 1 FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=actor
      AND g.revoked_at IS NULL AND g.scope=jsonb_build_object('moduleKey',installed.module_key)
      AND g.capability=ex->>'capability';
    IF NOT FOUND THEN
      IF p->>'kind'='command' THEN PERFORM core.fail_closed('not_found','module export'); END IF;
      PERFORM core.fail_closed('permission_denied','module capability');
    END IF;
  ELSIF NOT core.tenant_export_allowed(t,actor,installed.module_key,ex->>'capability') THEN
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
        WHERE e.value->>'key'=r.value->>'list' AND e.value->'callerKinds' ? 'tenant_client'
          AND core.tenant_export_allowed(i.tenant_id,core.current_principal_id(),i.module_key,e.value->>'capability'));
  RETURN jsonb_build_object('formatVersion',1,'resources',resources,'packageContracts','[]'::jsonb);
END $$;
ALTER FUNCTION core.module_catalog() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.module_catalog() TO agentdb_api;

CREATE TRIGGER approved_module_versions_immutable BEFORE UPDATE OR DELETE
  ON core.module_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Runtime requires the exact declared export identities, including during
-- readiness. Package pins cannot change while an admitted run is live.
CREATE FUNCTION core.installation_packages(p_tenant uuid, p_inst uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',m.module_key,
    'version',m.module_version,'artifactSha256',m.artifact_sha256,
    'exports',coalesce(b.approved_exports,'[]'::jsonb)) ORDER BY m.module_key),'[]')
    FROM core.agent_installation_modules b JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    WHERE b.tenant_id=p_tenant AND b.installation_id=p_inst AND m.status='active');
END $$;
ALTER FUNCTION core.installation_packages(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.installation_packages(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.installation_packages(uuid, uuid) TO agentdb_api;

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

-- The contract reports a draining deployment as the retained cohort it serves.
CREATE FUNCTION core.get_module_readiness(p_inst uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  deployment record;
  failures jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT i.tenant_id,i.version_id,i.lifecycle,d.deployment_id,d.pool_id,d.lifecycle AS cohort INTO deployment
    FROM core.agent_installations i JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    JOIN core.deployment_pools p USING(tenant_id,pool_id)
    WHERE i.installation_id=p_inst AND p.lifecycle='active'
      AND core.deployment_accepts_work(d.tenant_id,d.deployment_id)
      AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
      AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id);
  -- 000186: an installation outside the worker's live cohort is not found.
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','agent installation'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',module_key,'code','module_inactive',
    'message','Required module is inactive') ORDER BY module_key),'[]') INTO failures
    FROM core.agent_installation_modules JOIN core.tenant_module_installations USING(tenant_id,module_key)
    WHERE tenant_id=deployment.tenant_id AND installation_id=p_inst AND status <> 'active';
  SELECT failures || coalesce(jsonb_agg(jsonb_build_object('moduleKey',module_key,
    'code','missing_grant','message','Required module capability is missing') ORDER BY module_key),'[]')
    INTO failures FROM (SELECT DISTINCT module_key FROM core.worker_module_grants(deployment.tenant_id,p_inst)
      WHERE NOT allowed) denied;
  RETURN jsonb_build_object('ready',failures='[]'::jsonb,'installationId',p_inst,
    'agentVersionId',deployment.version_id,'deploymentId',deployment.deployment_id,
    'poolId',deployment.pool_id,
    'cohortStatus',CASE deployment.cohort WHEN 'draining' THEN 'retained' ELSE 'active' END,
    'runtimeContinuationFormats',jsonb_build_array('cogit.runtime.continuation.v1','cogit.runtime.continuation.v2'),
    'databasePackages',core.installation_packages(deployment.tenant_id,p_inst),'failures',failures);
END;
$$;
ALTER FUNCTION core.get_module_readiness(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_readiness(uuid) TO agentdb_api;

CREATE FUNCTION core.get_module_dependencies(p_attempt uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT jsonb_build_object('agentVersionId',r.version_id,'runId',r.run_id,'installationId',r.installation_id,
    'databasePackages',core.installation_packages(r.tenant_id,r.installation_id)) INTO result
    FROM core.work_attempts a JOIN core.runs r USING(tenant_id,run_id)
    WHERE a.tenant_id=core.current_tenant_id() AND a.attempt_id=p_attempt;
  RETURN result;
END;
$$;
ALTER FUNCTION core.get_module_dependencies(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_dependencies(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_dependencies(uuid, text) TO agentdb_api;
