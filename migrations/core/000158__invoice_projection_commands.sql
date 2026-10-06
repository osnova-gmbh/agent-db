INSERT INTO core.event_types(type_key,display_name) VALUES
 ('agent.specialization_activated','Agent specialization activated'),
 ('invoice.document_observed','Invoice document observed'),('invoice.booking_verified','Invoice booking verified');
INSERT INTO core.event_type_versions(type_key,type_version,contract)
 SELECT type_key,1,jsonb_build_object('version',1,'typeKey',type_key,'payload','bounded ids, revisions and evidence commitments only')
 FROM core.event_types WHERE type_key IN ('agent.specialization_activated','invoice.document_observed','invoice.booking_verified');
CREATE FUNCTION core.invoice_domain_attempt(p jsonb)
RETURNS core.processing_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a core.work_attempts; v core.processing_items;
BEGIN
 IF p->>'attemptId' IS NULL OR p->>'generation' IS NULL THEN PERFORM core.fail_closed('stale_attempt','invoice producer'); END IF;
 a:=core.require_current_attempt((p->>'attemptId')::uuid,(p->>'generation')::integer);
 IF NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND attempt_id=a.attempt_id) THEN
   PERFORM core.fail_closed('stale_attempt','invoice attempt context'); END IF;
 SELECT * INTO v FROM core.processing_items WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id
   AND (NOT p ? 'processingId' OR processing_id=(p->>'processingId')::uuid);
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice processing'); END IF;
 RETURN v;
END; $$;
ALTER FUNCTION core.invoice_domain_attempt(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_domain_attempt(jsonb) FROM PUBLIC;
CREATE FUNCTION core.validate_invoice_domain_fields(p jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text; v numeric; d date;
BEGIN
 PERFORM core.domain_assert_request(p,ARRAY['supplier','invoiceNumber','invoiceDate','grossAmount','currency'],ARRAY['supplier','invoiceNumber','invoiceDate','grossAmount','currency','dueDate','netAmount','taxAmount','vatId','iban','purchaseOrderReference']);
 FOREACH k IN ARRAY ARRAY['supplier','invoiceNumber','vatId','iban','purchaseOrderReference'] LOOP
   IF p ? k AND (jsonb_typeof(p->k)<>'string' OR length(p->>k) NOT BETWEEN 1 AND (CASE k WHEN 'supplier' THEN 256 WHEN 'invoiceNumber' THEN 128 WHEN 'purchaseOrderReference' THEN 128 ELSE 64 END) OR p->>k<>btrim(p->>k)) THEN
     PERFORM core.fail_closed('validation_failed','invoice text field'); END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['grossAmount','netAmount','taxAmount'] LOOP
   IF p ? k THEN
     IF jsonb_typeof(p->k)<>'string' OR p->>k !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$' THEN PERFORM core.fail_closed('validation_failed','invoice money field'); END IF;
     v:=(p->>k)::numeric;
     IF k='grossAmount' AND v<=0 THEN PERFORM core.fail_closed('validation_failed','positive invoice amount'); END IF;
   END IF;
 END LOOP;
 IF jsonb_typeof(p->'currency')<>'string' OR p->>'currency' !~ '^[A-Z]{3}$' THEN PERFORM core.fail_closed('validation_failed','invoice currency'); END IF;
 FOREACH k IN ARRAY ARRAY['invoiceDate','dueDate'] LOOP
   IF p ? k THEN
     IF jsonb_typeof(p->k)<>'string' OR p->>k !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN PERFORM core.fail_closed('validation_failed','invoice date'); END IF;
     BEGIN d:=(p->>k)::date; EXCEPTION WHEN others THEN PERFORM core.fail_closed('validation_failed','invoice date'); END;
     IF d<date '1900-01-01' OR d>date '2200-12-31' THEN PERFORM core.fail_closed('validation_failed','invoice date bounds'); END IF;
   END IF;
 END LOOP;
 IF (p->>'netAmount')::numeric>(p->>'grossAmount')::numeric OR (p->>'taxAmount')::numeric>(p->>'grossAmount')::numeric
   OR (p ?& ARRAY['netAmount','taxAmount'] AND abs((p->>'grossAmount')::numeric-(p->>'netAmount')::numeric-(p->>'taxAmount')::numeric)>0.01) THEN
   PERFORM core.fail_closed('validation_failed','invoice arithmetic'); END IF;
END; $$;
ALTER FUNCTION core.validate_invoice_domain_fields(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_invoice_domain_fields(jsonb) FROM PUBLIC;
CREATE FUNCTION core.validate_invoice_extensions(p jsonb,p_contract jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text; f jsonb; v jsonb;
BEGIN
 IF p IS NULL OR jsonb_typeof(p)<>'object' OR octet_length(p::text)>16384 OR (SELECT count(*) FROM jsonb_object_keys(p))>32 THEN PERFORM core.fail_closed('validation_failed','invoice extensions'); END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(p) LOOP
   SELECT value INTO f FROM jsonb_array_elements(p_contract->'extensionFields') WHERE value->>'name'=k;
   IF f IS NULL OR jsonb_typeof(v)<>(CASE f->>'type' WHEN 'integer' THEN 'number' ELSE f->>'type' END) THEN PERFORM core.fail_closed('validation_failed','unregistered invoice extension'); END IF;
   IF f->>'type'='string' AND length(v#>>'{}')>(f->>'maxLength')::integer THEN PERFORM core.fail_closed('validation_failed','invoice extension bound'); END IF;
   IF f->>'type'='integer' AND (v::text !~ '^-?(0|[1-9][0-9]{0,15})$' OR abs((v::text)::numeric)>9007199254740991) THEN PERFORM core.fail_closed('validation_failed','invoice extension integer'); END IF;
 END LOOP;
END; $$;
ALTER FUNCTION core.validate_invoice_extensions(jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_invoice_extensions(jsonb,jsonb) FROM PUBLIC;
CREATE FUNCTION core.invoice_document_json(p_schema name,p_tenant uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v jsonb; b jsonb;
BEGIN
 EXECUTE format($q$SELECT jsonb_strip_nulls(jsonb_build_object(
 'invoiceId',invoice_id,'installationId',installation_id,'specializationVersionId',specialization_version_id,
 'processingId',processing_id,'sourceArtifactId',source_artifact_id,'contentSha256',encode(content_sha256,'hex'),
 'resultArtifactId',result_artifact_id,'resultSha256',encode(result_sha256,'hex'),'status',status,'version',version,'extensions',extensions,
 'invoice',jsonb_strip_nulls(jsonb_build_object('supplier',supplier,'invoiceNumber',invoice_number,'invoiceDate',invoice_date::text,'dueDate',due_date::text,
 'grossAmount',gross_amount::text,'netAmount',net_amount::text,'taxAmount',tax_amount::text,'currency',currency,
 'vatId',vat_id,'iban',iban,'purchaseOrderReference',purchase_order_reference)))) FROM %I.invoice_documents WHERE tenant_id=$1 AND invoice_id=$2$q$,p_schema) INTO v USING p_tenant,p_invoice;
 EXECUTE format($q$SELECT jsonb_build_object('actionId',action_id,'providerAttemptId',provider_attempt_id,'evidenceArtifactId',evidence_artifact_id,
 'evidenceSha256',encode(evidence_sha256,'hex'),'provider',provider,'organizationId',organization_id,'accountId',account_id,
 'transactionId',transaction_id,'voucherId',voucher_id,'amount',amount::text,'currency',currency,'verifiedAt',verified_at)
 FROM %I.invoice_matches WHERE tenant_id=$1 AND invoice_id=$2$q$,p_schema) INTO b USING p_tenant,p_invoice;
 RETURN v||CASE WHEN b IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('booking',b) END;
END; $$;
ALTER FUNCTION core.invoice_document_json(name,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_document_json(name,uuid,uuid) FROM PUBLIC;
CREATE FUNCTION core.cmd_put_invoice_document(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; sv core.agent_specialization_versions; r core.runs;
 v_schema name; existing record; doc uuid; n integer; v_result jsonb; f jsonb;
BEGIN
 v:=core.invoice_domain_attempt(p);
 PERFORM core.domain_assert_request(p,ARRAY['attemptId','generation','processingId','specializationVersionId','expectedVersion','resultArtifactId','resultSha256','invoice','status','extensions'],ARRAY['attemptId','generation','processingId','specializationVersionId','expectedVersion','resultArtifactId','resultSha256','invoice','status','extensions']);
 v_result:=core.claim_idempotency(NULL,core.current_principal_id(),'invoice.documents.put',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 SELECT * INTO r FROM core.runs WHERE tenant_id=v.tenant_id AND run_id=v.run_id;
 SELECT * INTO sv FROM core.agent_specialization_versions WHERE tenant_id=v.tenant_id AND installation_id=r.installation_id AND specialization_version_id=(p->>'specializationVersionId')::uuid AND module_key='cogit.invoice.v1';
 IF sv.specialization_version_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice specialization'); END IF;
 SELECT schema_name INTO v_schema FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id;
 IF v_schema IS NULL THEN PERFORM core.fail_closed('capability_not_installed','invoice module'); END IF;
 IF jsonb_typeof(p->'expectedVersion')<>'number' OR p->>'expectedVersion' !~ '^(0|[1-9][0-9]{0,8})$' OR p->>'status' NOT IN ('interpreted','matched','review_required') THEN PERFORM core.fail_closed('validation_failed','invoice state'); END IF;
 PERFORM core.validate_invoice_domain_fields(p->'invoice'); PERFORM core.validate_invoice_extensions(p->'extensions',sv.contract);
 PERFORM core.lock_finalized_artifact(v.tenant_id,(p->>'resultArtifactId')::uuid,core.require_sha256(p->>'resultSha256'));
 IF NOT EXISTS(SELECT 1 FROM core.artifact_links l JOIN core.artifacts a USING(artifact_id) WHERE l.tenant_id=v.tenant_id AND l.object_id=v.run_id
   AND l.artifact_id=(p->>'resultArtifactId')::uuid AND l.rel='evidence' AND a.media_type='application/json') THEN PERFORM core.fail_closed('not_found','invoice result evidence'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v.tenant_id::text||r.installation_id::text||encode(v.content_sha256,'hex'),158));
 EXECUTE format('SELECT invoice_id,version,status,processing_id,specialization_version_id FROM %I.invoice_documents WHERE tenant_id=$1 AND installation_id=$2 AND content_sha256=$3 FOR UPDATE',v_schema) INTO existing USING v.tenant_id,r.installation_id,v.content_sha256;
 IF coalesce(existing.version,0)<>(p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','invoice'); END IF;
 IF existing.status='booked' THEN PERFORM core.fail_closed('invalid_transition','booked invoice is immutable'); END IF;
 IF existing.invoice_id IS NOT NULL AND (existing.processing_id<>v.processing_id OR existing.specialization_version_id<>sv.specialization_version_id) THEN PERFORM core.fail_closed('idempotency_conflict','invoice immutable origin'); END IF;
 doc:=coalesce(existing.invoice_id,gen_random_uuid()); n:=coalesce(existing.version,0)+1; f:=p->'invoice';
 IF existing.invoice_id IS NULL THEN
   INSERT INTO core.objects(tenant_id,object_id,type_key,type_version,workspace_id) VALUES(v.tenant_id,doc,'invoice_document',1,r.workspace_id);
 ELSE UPDATE core.objects SET version=version+1,updated_at=clock_timestamp() WHERE tenant_id=v.tenant_id AND object_id=doc; END IF;
 EXECUTE format($q$INSERT INTO %I.invoice_documents(tenant_id,invoice_id,installation_id,specialization_version_id,processing_id,source_artifact_id,content_sha256,result_artifact_id,result_sha256,
 supplier,invoice_number,invoice_date,due_date,gross_amount,net_amount,tax_amount,currency,vat_id,iban,purchase_order_reference,status,extensions,version)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10->>'supplier',$10->>'invoiceNumber',($10->>'invoiceDate')::date,($10->>'dueDate')::date,($10->>'grossAmount')::numeric,($10->>'netAmount')::numeric,($10->>'taxAmount')::numeric,$10->>'currency',$10->>'vatId',$10->>'iban',$10->>'purchaseOrderReference',$11,$12,$13)
 ON CONFLICT(tenant_id,invoice_id) DO UPDATE SET result_artifact_id=EXCLUDED.result_artifact_id,result_sha256=EXCLUDED.result_sha256,supplier=EXCLUDED.supplier,invoice_number=EXCLUDED.invoice_number,
 invoice_date=EXCLUDED.invoice_date,due_date=EXCLUDED.due_date,gross_amount=EXCLUDED.gross_amount,net_amount=EXCLUDED.net_amount,tax_amount=EXCLUDED.tax_amount,currency=EXCLUDED.currency,
 vat_id=EXCLUDED.vat_id,iban=EXCLUDED.iban,purchase_order_reference=EXCLUDED.purchase_order_reference,status=EXCLUDED.status,extensions=EXCLUDED.extensions,version=EXCLUDED.version,updated_at=clock_timestamp()$q$,v_schema)
 USING v.tenant_id,doc,r.installation_id,sv.specialization_version_id,v.processing_id,v.source_artifact_id,v.content_sha256,(p->>'resultArtifactId')::uuid,decode(p->>'resultSha256','hex'),f,p->>'status',p->'extensions',n;
 EXECUTE format('INSERT INTO %I.invoice_observations(tenant_id,invoice_id,revision,specialization_version_id,result_artifact_id,result_sha256,fields,actor_principal_id,attempt_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',v_schema)
 USING v.tenant_id,doc,n,sv.specialization_version_id,(p->>'resultArtifactId')::uuid,decode(p->>'resultSha256','hex'),jsonb_build_object('invoice',f,'extensions',p->'extensions','status',p->>'status'),core.current_principal_id(),(p->>'attemptId')::uuid;
 INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v.tenant_id,gen_random_uuid(),(p->>'resultArtifactId')::uuid,doc,'evidence') ON CONFLICT DO NOTHING;
 PERFORM core.append_event(v.tenant_id,gen_random_uuid(),'invoice.document_observed',jsonb_build_object('invoiceId',doc,'installationId',r.installation_id,'processingId',v.processing_id,'attemptId',p->>'attemptId','revision',n,'status',p->>'status','specializationVersionId',sv.specialization_version_id,'resultArtifactId',p->>'resultArtifactId','resultSha256',p->>'resultSha256'),doc,'subject',core.tenant_audit_stream_id(v.tenant_id),'invoice:observe:'||p_key,NULL,NULL);
 v_result:=core.invoice_document_json(v_schema,v.tenant_id,doc);
 PERFORM core.finish_idempotency(NULL,core.current_principal_id(),'invoice.documents.put',p_key,200,v_result,'invoice',doc);
 RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_put_invoice_document(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_put_invoice_document(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_invoice_document(jsonb,text,bytea) TO agentdb_api;
