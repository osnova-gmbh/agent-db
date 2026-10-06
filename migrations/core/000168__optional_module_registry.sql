-- Append-only adoption. Historical migration bytes and specialization identities remain intact.
CREATE TABLE core.application_bindings (
 application_key text PRIMARY KEY CHECK(application_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
 binding_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES core.tenants,
 workspace_id uuid NOT NULL, operator_principal_id uuid NOT NULL REFERENCES core.principals,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,workspace_id) REFERENCES core.workspaces);
CREATE TABLE core.modules(module_key text PRIMARY KEY CHECK(module_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
 publication_authority text NOT NULL CHECK(publication_authority='approved_first_party'),created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE core.module_versions(module_key text NOT NULL REFERENCES core.modules,version text NOT NULL,
 artifact_sha256 text NOT NULL CHECK(artifact_sha256 ~ '^[0-9a-f]{64}$'),manifest jsonb NOT NULL CHECK(octet_length(manifest::text)<=262144),
 approved_by uuid NOT NULL REFERENCES core.principals,contract_bundle jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(octet_length(contract_bundle::text)<=2097152),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(module_key,version),UNIQUE(module_key,version,artifact_sha256));
CREATE TABLE core.tenant_modules(tenant_id uuid NOT NULL REFERENCES core.tenants,module_key text NOT NULL,
 version text NOT NULL,artifact_sha256 text NOT NULL,revision bigint NOT NULL CHECK(revision>0),status text NOT NULL CHECK(status IN('installed','disabled')),
 admission_hold uuid,PRIMARY KEY(tenant_id,module_key),FOREIGN KEY(module_key,version,artifact_sha256) REFERENCES core.module_versions(module_key,version,artifact_sha256));
CREATE TABLE core.agent_installation_modules(tenant_id uuid NOT NULL,installation_id uuid NOT NULL,module_key text NOT NULL,version text NOT NULL,
 artifact_sha256 text NOT NULL,exports jsonb NOT NULL CHECK(jsonb_typeof(exports)='array'),PRIMARY KEY(tenant_id,installation_id,module_key),
 FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations,FOREIGN KEY(module_key,version,artifact_sha256) REFERENCES core.module_versions(module_key,version,artifact_sha256));
CREATE TABLE core.module_installation_runs(tenant_id uuid NOT NULL REFERENCES core.tenants,attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
 module_key text NOT NULL,target_version text NOT NULL,artifact_sha256 text NOT NULL,base_version text,base_revision bigint NOT NULL,
 status text NOT NULL CHECK(status IN('pending','applying','installed','failed')),error_code text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),finished_at timestamptz,PRIMARY KEY(tenant_id,attempt_id));
ALTER TABLE core.tenant_modules ADD CONSTRAINT tenant_modules_hold_fk FOREIGN KEY(tenant_id,admission_hold) REFERENCES core.module_installation_runs(tenant_id,attempt_id);
CREATE TABLE core.module_migrations(tenant_id uuid NOT NULL,module_key text NOT NULL,migration_id text NOT NULL,
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),attempt_id uuid NOT NULL,applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,module_key,migration_id),FOREIGN KEY(tenant_id,attempt_id) REFERENCES core.module_installation_runs);
CREATE TABLE core.module_exports(module_key text NOT NULL,version text NOT NULL,export_key text NOT NULL,kind text NOT NULL,
 export_version text NOT NULL,contract_id text NOT NULL,registration jsonb NOT NULL,PRIMARY KEY(module_key,version,export_key),
 FOREIGN KEY(module_key,version) REFERENCES core.module_versions);
CREATE TABLE core.module_resources(module_key text NOT NULL,version text NOT NULL,resource_key text NOT NULL,registration jsonb NOT NULL,
 PRIMARY KEY(module_key,version,resource_key),FOREIGN KEY(module_key,version) REFERENCES core.module_versions);
CREATE TABLE core.module_command_invocations(tenant_id uuid NOT NULL,invocation_id uuid NOT NULL DEFAULT gen_random_uuid(),
 principal_id uuid NOT NULL REFERENCES core.principals,module_key text NOT NULL,module_version text NOT NULL,artifact_sha256 text NOT NULL,
 export_key text NOT NULL,export_version text NOT NULL,contract_id text NOT NULL,idempotency_key text NOT NULL,request_sha256 bytea NOT NULL CHECK(octet_length(request_sha256)=32),
 context jsonb NOT NULL,outcome text NOT NULL CHECK(outcome IN('allowed','denied')),result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,invocation_id),
 UNIQUE(tenant_id,principal_id,module_key,export_key,idempotency_key),FOREIGN KEY(module_key,module_version,artifact_sha256) REFERENCES core.module_versions(module_key,version,artifact_sha256));
CREATE TABLE core.run_module_dependencies(tenant_id uuid NOT NULL,run_id uuid NOT NULL,module_key text NOT NULL,version text NOT NULL,artifact_sha256 text NOT NULL,
 exports jsonb NOT NULL,settings jsonb NOT NULL,policies jsonb NOT NULL,PRIMARY KEY(tenant_id,run_id,module_key),
 FOREIGN KEY(tenant_id,run_id) REFERENCES core.runs,FOREIGN KEY(module_key,version,artifact_sha256) REFERENCES core.module_versions(module_key,version,artifact_sha256));
CREATE TABLE core.module_worker_receipts(tenant_id uuid NOT NULL,run_id uuid NOT NULL,module_key text NOT NULL,export_key text NOT NULL,worker_request_id text NOT NULL,
 request_sha256 bytea NOT NULL,execution_id uuid NOT NULL,result jsonb NOT NULL,PRIMARY KEY(tenant_id,run_id,module_key,export_key,worker_request_id),
 FOREIGN KEY(tenant_id,run_id) REFERENCES core.runs,FOREIGN KEY(tenant_id,execution_id) REFERENCES core.executions);
CREATE TABLE core.tenant_settings_versions(tenant_id uuid NOT NULL,module_key text NOT NULL,settings_version_id uuid NOT NULL DEFAULT gen_random_uuid(),
 revision bigint NOT NULL CHECK(revision>0),values jsonb NOT NULL,actor_principal_id uuid NOT NULL REFERENCES core.principals,
 PRIMARY KEY(tenant_id,settings_version_id),UNIQUE(tenant_id,module_key,revision));
CREATE TABLE core.tenant_settings(tenant_id uuid NOT NULL,module_key text NOT NULL,revision bigint NOT NULL,settings_version_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,module_key),FOREIGN KEY(tenant_id,settings_version_id) REFERENCES core.tenant_settings_versions);
CREATE TABLE core.module_object_keys(tenant_id uuid NOT NULL,object_type text NOT NULL,object_type_version integer NOT NULL,natural_key text NOT NULL,
 object_id uuid NOT NULL,PRIMARY KEY(tenant_id,object_type,natural_key),FOREIGN KEY(tenant_id,object_id) REFERENCES core.objects);
-- Fold the historical single-version registry into the immutable package registry.
INSERT INTO core.modules VALUES('cogit.invoice','approved_first_party',clock_timestamp());
INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by)
 SELECT 'cogit.invoice','0.0.0',encode(content_sha256,'hex'),jsonb_build_object('legacyModuleKey',module_key,'legacyContract',contract,'legacyVersion',module_version,
 'legacyActionReservations',jsonb_build_array(jsonb_build_object('provider','lexware','operations',jsonb_build_array('voucher_ingestion','voucher_assignment')))),
 '11111111-1111-1111-1111-111111111111'::uuid FROM core.domain_module_versions WHERE module_key='cogit.invoice.v1';
DO $$ DECLARE s record; BEGIN
 FOR s IN SELECT tenant_id,schema_name FROM core.tenant_domain_schemas LOOP
  IF to_regclass(format('%I.invoice_documents',s.schema_name)) IS NOT NULL THEN
   INSERT INTO core.tenant_modules SELECT s.tenant_id,module_key,version,artifact_sha256,1,'installed',NULL FROM core.module_versions WHERE module_key='cogit.invoice' AND version='0.0.0';
  END IF;
 END LOOP;
END $$;
ALTER TABLE core.agent_specialization_versions DROP CONSTRAINT agent_specialization_versions_module_key_fkey;
ALTER TABLE core.domain_schema_catalog DROP CONSTRAINT domain_schema_catalog_module_key_fkey;
DROP TABLE core.domain_module_versions;
CREATE VIEW core.domain_module_versions AS SELECT manifest->>'legacyModuleKey' AS module_key,(manifest->>'legacyVersion')::integer AS module_version,
 manifest->'legacyContract' AS contract,decode(artifact_sha256,'hex') AS content_sha256,'platform_migration'::text AS publication_authority,created_at
 FROM core.module_versions WHERE manifest ? 'legacyModuleKey';
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['application_bindings','modules','module_versions','module_exports','module_resources'] LOOP
  EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t); EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC,agentdb_api,agentdb_coordinator',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['tenant_modules','agent_installation_modules','module_installation_runs','module_migrations','module_command_invocations','module_worker_receipts','run_module_dependencies','tenant_settings_versions','tenant_settings','module_object_keys'] LOOP
  EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t);EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC,agentdb_api,agentdb_coordinator',t);
  PERFORM core.apply_forced_rls(('core.'||t)::regclass);
  EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['module_versions','module_exports','module_resources','module_migrations','module_command_invocations','module_worker_receipts','run_module_dependencies','tenant_settings_versions','module_object_keys'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()',t||'_immutable',t);
 END LOOP;
END $$;
ALTER VIEW core.domain_module_versions OWNER TO agentdb_owner;
REVOKE ALL ON core.domain_module_versions FROM PUBLIC,agentdb_api,agentdb_coordinator;
