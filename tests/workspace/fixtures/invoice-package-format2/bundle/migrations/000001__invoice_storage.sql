-- Invoice storage adopted additively; historical rows, IDs and proof tables remain.
CREATE TABLE IF NOT EXISTS {{tenantSchema}}.invoice_documents (
   tenant_id uuid NOT NULL, invoice_id uuid NOT NULL, installation_id uuid NOT NULL,
   type_key text NOT NULL DEFAULT 'invoice_document' CHECK(type_key='invoice_document'),
   type_version integer NOT NULL DEFAULT 1 CHECK(type_version=1),
   specialization_version_id uuid NOT NULL, processing_id uuid NOT NULL,
   source_artifact_id uuid NOT NULL, content_sha256 bytea NOT NULL CHECK(octet_length(content_sha256)=32),
   result_artifact_id uuid NOT NULL, result_sha256 bytea NOT NULL CHECK(octet_length(result_sha256)=32),
   supplier text NOT NULL CHECK(length(supplier) BETWEEN 1 AND 256),
   invoice_number text NOT NULL CHECK(length(invoice_number) BETWEEN 1 AND 128),
   invoice_date date NOT NULL, due_date date,
   gross_amount numeric(18,4) NOT NULL CHECK(gross_amount>0), net_amount numeric(18,4) CHECK(net_amount>=0),
   tax_amount numeric(18,4) CHECK(tax_amount>=0), currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
   vat_id text CHECK(length(vat_id) BETWEEN 1 AND 64), iban text CHECK(length(iban) BETWEEN 1 AND 64),
   purchase_order_reference text CHECK(length(purchase_order_reference) BETWEEN 1 AND 128),
   status text NOT NULL CHECK(status IN ('interpreted','matched','review_required','booked')),
   extensions jsonb NOT NULL CHECK(jsonb_typeof(extensions)='object' AND octet_length(extensions::text)<=16384),
   version integer NOT NULL CHECK(version>0), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   PRIMARY KEY(tenant_id,invoice_id), UNIQUE(tenant_id,installation_id,content_sha256),
   UNIQUE(tenant_id,installation_id,invoice_id),
   FOREIGN KEY(tenant_id,invoice_id,type_key,type_version) REFERENCES core.objects(tenant_id,object_id,type_key,type_version),
   FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id),
   FOREIGN KEY(tenant_id,installation_id,specialization_version_id) REFERENCES core.agent_specialization_versions(tenant_id,installation_id,specialization_version_id),
   FOREIGN KEY(tenant_id,processing_id) REFERENCES core.processing_items(tenant_id,processing_id),
   FOREIGN KEY(tenant_id,source_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id),
   FOREIGN KEY(tenant_id,result_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id)
 );
CREATE TABLE IF NOT EXISTS {{tenantSchema}}.invoice_observations (
   tenant_id uuid NOT NULL, invoice_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
   specialization_version_id uuid NOT NULL, result_artifact_id uuid NOT NULL,
   result_sha256 bytea NOT NULL CHECK(octet_length(result_sha256)=32),
   fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='object' AND octet_length(fields::text)<=32768),
   actor_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
   attempt_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   PRIMARY KEY(tenant_id,invoice_id,revision),
   FOREIGN KEY(tenant_id,invoice_id) REFERENCES {{tenantSchema}}.invoice_documents(tenant_id,invoice_id),
   FOREIGN KEY(tenant_id,specialization_version_id) REFERENCES core.agent_specialization_versions(tenant_id,specialization_version_id),
   FOREIGN KEY(tenant_id,result_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id),
   FOREIGN KEY(tenant_id,attempt_id) REFERENCES core.work_attempts(tenant_id,attempt_id)
 );
CREATE TABLE IF NOT EXISTS {{tenantSchema}}.invoice_matches (
   tenant_id uuid NOT NULL, installation_id uuid NOT NULL, invoice_id uuid NOT NULL,
   action_id uuid NOT NULL, provider_attempt_id uuid NOT NULL, evidence_artifact_id uuid NOT NULL,
   evidence_sha256 bytea NOT NULL CHECK(octet_length(evidence_sha256)=32),
   provider text NOT NULL CHECK(provider='lexware'), organization_id text NOT NULL CHECK(length(organization_id) BETWEEN 1 AND 128),
   account_id text NOT NULL CHECK(length(account_id) BETWEEN 1 AND 128), transaction_id text NOT NULL CHECK(length(transaction_id) BETWEEN 1 AND 128),
   voucher_id text NOT NULL CHECK(length(voucher_id) BETWEEN 1 AND 128), amount numeric(18,4) NOT NULL CHECK(amount>0),
   currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   PRIMARY KEY(tenant_id,invoice_id), UNIQUE(tenant_id,provider,organization_id,account_id,transaction_id),
   UNIQUE(tenant_id,action_id),
   FOREIGN KEY(tenant_id,installation_id,invoice_id) REFERENCES {{tenantSchema}}.invoice_documents(tenant_id,installation_id,invoice_id),
   FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions(tenant_id,action_id),
   FOREIGN KEY(tenant_id,provider_attempt_id) REFERENCES core.action_attempts(tenant_id,attempt_id),
   FOREIGN KEY(tenant_id,evidence_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id)
 );

CREATE TABLE IF NOT EXISTS {{tenantSchema}}.invoice_document_keys (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id), content_sha256 bytea NOT NULL CHECK(octet_length(content_sha256)=32),
 invoice_id uuid NOT NULL, PRIMARY KEY(tenant_id,content_sha256),
 FOREIGN KEY(tenant_id,invoice_id) REFERENCES {{tenantSchema}}.invoice_documents(tenant_id,invoice_id));
CREATE TABLE IF NOT EXISTS {{tenantSchema}}.invoice_provenance (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),invoice_id uuid NOT NULL,installation_id uuid NOT NULL,
 processing_id uuid NOT NULL,source_artifact_id uuid NOT NULL,result_artifact_id uuid NOT NULL,result_sha256 bytea NOT NULL,
 attempt_id uuid NOT NULL,specialization_version_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,invoice_id,installation_id,processing_id,result_artifact_id),
 FOREIGN KEY(tenant_id,invoice_id) REFERENCES {{tenantSchema}}.invoice_documents(tenant_id,invoice_id),
 FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id),
 FOREIGN KEY(tenant_id,processing_id) REFERENCES core.processing_items(tenant_id,processing_id),
 FOREIGN KEY(tenant_id,source_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id),
 FOREIGN KEY(tenant_id,result_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id),
 FOREIGN KEY(tenant_id,attempt_id) REFERENCES core.work_attempts(tenant_id,attempt_id));
-- Existing duplicate source observations retain all IDs. The earliest document is the shared lookup identity;
-- aliases and all original history remain addressable by their retained IDs.
INSERT INTO {{tenantSchema}}.invoice_document_keys(tenant_id,content_sha256,invoice_id)
 SELECT DISTINCT ON(tenant_id,content_sha256) tenant_id,content_sha256,invoice_id
 FROM {{tenantSchema}}.invoice_documents ORDER BY tenant_id,content_sha256,created_at,invoice_id ON CONFLICT DO NOTHING;
INSERT INTO {{tenantSchema}}.invoice_provenance(tenant_id,invoice_id,installation_id,processing_id,source_artifact_id,result_artifact_id,result_sha256,attempt_id,specialization_version_id)
 SELECT d.tenant_id,d.invoice_id,d.installation_id,d.processing_id,d.source_artifact_id,o.result_artifact_id,o.result_sha256,o.attempt_id,o.specialization_version_id
 FROM {{tenantSchema}}.invoice_documents d JOIN {{tenantSchema}}.invoice_observations o USING(tenant_id,invoice_id) ON CONFLICT DO NOTHING;
DO $$ DECLARE s name; t text; BEGIN
 SELECT n.nspname INTO s FROM pg_catalog.pg_namespace n WHERE n.oid='{{tenantSchema}}'::regnamespace;
 FOREACH t IN ARRAY ARRAY['invoice_documents','invoice_observations','invoice_matches','invoice_document_keys','invoice_provenance'] LOOP
  EXECUTE format('ALTER TABLE %I.%I OWNER TO agentdb_owner',s,t);
  EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator',s,t);
  EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',s,t);
  EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',s,t);
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname=s AND tablename=t) THEN
   EXECUTE format('CREATE POLICY domain_isolation ON %I.%I USING(current_user=''agentdb_owner'') WITH CHECK(current_user=''agentdb_owner'')',s,t);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c WHERE c.conrelid=format('%I.%I',s,t)::regclass AND c.contype='f' AND c.confrelid='core.tenants'::regclass) THEN
   EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY(tenant_id) REFERENCES core.tenants(tenant_id)',s,t,t||'_tenant_module_fk');
  END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['invoice_observations','invoice_matches','invoice_provenance','invoice_document_keys'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid=format('%I.%I',s,t)::regclass AND tgname=t||'_immutable') THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()',t||'_immutable',s,t);
  END IF;
 END LOOP;
END $$;
