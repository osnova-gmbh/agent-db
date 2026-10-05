-- Concrete module-owned typed storage; generic core processing remains authority.
INSERT INTO core.object_types(type_key,display_name) VALUES('invoice_document','Invoice document');
INSERT INTO core.object_type_versions(type_key,type_version,contract) VALUES('invoice_document',1,
 '{"moduleKey":"cogit.invoice.v1","schemaVersion":1,"storage":"tenant_domain.invoice_documents"}'::jsonb);
CREATE UNIQUE INDEX objects_typed_domain_uidx ON core.objects(tenant_id,object_id,type_key,type_version);
INSERT INTO core.domain_module_versions(module_key,module_version,contract,content_sha256,publication_authority)
 SELECT 'cogit.invoice.v1',1,c,sha256(convert_to(c::text,'UTF8')),'platform_migration' FROM (SELECT
 '{"schemaVersion":1,"objectType":"invoice_document","tables":["invoice_documents","invoice_observations","invoice_matches"],"money":"numeric(18,4)","extensions":"registered scalar fields only","bookingAuthority":"canonical succeeded assignment with applied provider evidence"}'::jsonb AS c) s;
CREATE FUNCTION core.install_invoice_v1_domain(p_tenant uuid,p_schema name)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t text;
BEGIN
 IF p_schema::text<>('tenant_t_'||replace(p_tenant::text,'-','')) OR NOT EXISTS(
   SELECT 1 FROM core.tenant_domain_schemas WHERE tenant_id=p_tenant AND schema_name=p_schema) THEN
   PERFORM core.fail_closed('validation_failed','registered tenant domain'); END IF;
 EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION agentdb_owner',p_schema);
 EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator',p_schema);
 EXECUTE format($ddl$CREATE TABLE IF NOT EXISTS %I.invoice_documents (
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
 )$ddl$,p_schema);
 EXECUTE format($ddl$CREATE TABLE IF NOT EXISTS %I.invoice_observations (
   tenant_id uuid NOT NULL, invoice_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
   specialization_version_id uuid NOT NULL, result_artifact_id uuid NOT NULL,
   result_sha256 bytea NOT NULL CHECK(octet_length(result_sha256)=32),
   fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='object' AND octet_length(fields::text)<=32768),
   actor_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
   attempt_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   PRIMARY KEY(tenant_id,invoice_id,revision),
   FOREIGN KEY(tenant_id,invoice_id) REFERENCES %I.invoice_documents(tenant_id,invoice_id),
   FOREIGN KEY(tenant_id,specialization_version_id) REFERENCES core.agent_specialization_versions(tenant_id,specialization_version_id),
   FOREIGN KEY(tenant_id,result_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id),
   FOREIGN KEY(tenant_id,attempt_id) REFERENCES core.work_attempts(tenant_id,attempt_id)
 )$ddl$,p_schema,p_schema);
 EXECUTE format($ddl$CREATE TABLE IF NOT EXISTS %I.invoice_matches (
   tenant_id uuid NOT NULL, installation_id uuid NOT NULL, invoice_id uuid NOT NULL,
   action_id uuid NOT NULL, provider_attempt_id uuid NOT NULL, evidence_artifact_id uuid NOT NULL,
   evidence_sha256 bytea NOT NULL CHECK(octet_length(evidence_sha256)=32),
   provider text NOT NULL CHECK(provider='lexware'), organization_id text NOT NULL CHECK(length(organization_id) BETWEEN 1 AND 128),
   account_id text NOT NULL CHECK(length(account_id) BETWEEN 1 AND 128), transaction_id text NOT NULL CHECK(length(transaction_id) BETWEEN 1 AND 128),
   voucher_id text NOT NULL CHECK(length(voucher_id) BETWEEN 1 AND 128), amount numeric(18,4) NOT NULL CHECK(amount>0),
   currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   PRIMARY KEY(tenant_id,invoice_id), UNIQUE(tenant_id,provider,organization_id,account_id,transaction_id),
   UNIQUE(tenant_id,action_id),
   FOREIGN KEY(tenant_id,installation_id,invoice_id) REFERENCES %I.invoice_documents(tenant_id,installation_id,invoice_id),
   FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions(tenant_id,action_id),
   FOREIGN KEY(tenant_id,provider_attempt_id) REFERENCES core.action_attempts(tenant_id,attempt_id),
   FOREIGN KEY(tenant_id,evidence_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id)
 )$ddl$,p_schema,p_schema);
 FOREACH t IN ARRAY ARRAY['invoice_documents','invoice_observations','invoice_matches'] LOOP
   EXECUTE format('ALTER TABLE %I.%I OWNER TO agentdb_owner',p_schema,t);
   EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator',p_schema,t);
   EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',p_schema,t);
   EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',p_schema,t);
   IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname=p_schema::text AND tablename=t) THEN
     EXECUTE format('CREATE POLICY domain_isolation ON %I.%I USING(current_user=''agentdb_owner'') WITH CHECK(current_user=''agentdb_owner'')',p_schema,t);
   END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger tr JOIN pg_catalog.pg_class c ON c.oid=tr.tgrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=p_schema::text AND tr.tgname='invoice_observations_immutable') THEN
   EXECUTE format('CREATE TRIGGER invoice_observations_immutable BEFORE UPDATE OR DELETE ON %I.invoice_observations FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()',p_schema);
   EXECUTE format('CREATE TRIGGER invoice_matches_immutable BEFORE UPDATE OR DELETE ON %I.invoice_matches FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()',p_schema);
 END IF;
 INSERT INTO core.domain_schema_catalog(tenant_id,module_key,schema_name,table_name,purpose,mutability,columns)
 SELECT p_tenant,'cogit.invoice.v1',p_schema,defs.table_name::name,defs.purpose,'module_managed',
   (SELECT jsonb_object_agg(a.attname,jsonb_build_object('sqlType',pg_catalog.format_type(a.atttypid,a.atttypmod),'nullable',NOT a.attnotnull,
     'meaning',coalesce(defs.meanings->>a.attname,'Typed invoice module field; governed by v1 command validation')) ORDER BY a.attnum)
    FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace ns ON ns.oid=c.relnamespace
    WHERE ns.nspname=p_schema::text AND c.relname=defs.table_name AND a.attnum>0 AND NOT a.attisdropped)
 FROM (VALUES
   ('invoice_documents','Current typed invoice business projection; core retains execution authority','{"invoice_id":"event-addressable core object UUID","installation_id":"owning agent installation","gross_amount":"positive invoice amount, currency separate","result_artifact_id":"exact immutable extraction/result evidence","extensions":"only fields registered in pinned specialization contract"}'::jsonb),
   ('invoice_observations','Immutable revisions with exact source evidence','{"revision":"optimistic business revision","fields":"bounded historical snapshot","attempt_id":"fenced producer"}'::jsonb),
   ('invoice_matches','Canonical verified provider booking proof, one invoice per transaction','{"action_id":"successful canonical assignment","evidence_artifact_id":"applied provider receipt","amount":"positive amount in assignment currency","transaction_id":"unique full payment transaction per tenant/provider/account"}'::jsonb)
 ) defs(table_name,purpose,meanings)
 ON CONFLICT DO NOTHING;
END; $$;
ALTER FUNCTION core.install_invoice_v1_domain(uuid,name) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.install_invoice_v1_domain(uuid,name) FROM PUBLIC,agentdb_api,agentdb_coordinator;
