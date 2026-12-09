-- Trusted invoice semantics; callers never select a SQL target or fence.
CREATE FUNCTION {{tenantSchema}}.invoice_fields_private(p jsonb)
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
CREATE FUNCTION {{tenantSchema}}.invoice_extensions_private(p jsonb,p_contract jsonb)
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
CREATE FUNCTION {{tenantSchema}}.invoice_json_private(p_schema name,p_tenant uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v jsonb; b jsonb;
BEGIN
 EXECUTE format($q$SELECT jsonb_strip_nulls(jsonb_build_object(
 'invoiceId',invoice_id,'installationId',installation_id,'specializationVersionId',specialization_version_id,
 'processingId',processing_id,'sourceArtifactId',source_artifact_id,'contentSha256',encode(content_sha256,'hex'),
 'resultArtifactId',result_artifact_id,'resultSha256',encode(result_sha256,'hex'),'status',status,'version',version,'extensions',extensions::text,
 'invoice',jsonb_strip_nulls(jsonb_build_object('supplier',supplier,'invoiceNumber',invoice_number,'invoiceDate',invoice_date::text,'dueDate',due_date::text,
 'grossAmount',gross_amount::text,'netAmount',net_amount::text,'taxAmount',tax_amount::text,'currency',currency,
 'vatId',vat_id,'iban',iban,'purchaseOrderReference',purchase_order_reference)))) FROM %I.invoice_documents WHERE tenant_id=$1 AND invoice_id=$2$q$,p_schema) INTO v USING p_tenant,p_invoice;
 EXECUTE format($q$SELECT jsonb_build_object('actionId',action_id,'providerAttemptId',provider_attempt_id,'evidenceArtifactId',evidence_artifact_id,
 'evidenceSha256',encode(evidence_sha256,'hex'),'provider',provider,'organizationId',organization_id,'accountId',account_id,
 'transactionId',transaction_id,'voucherId',voucher_id,'amount',amount::text,'currency',currency,'verifiedAt',verified_at)
 FROM %I.invoice_matches WHERE tenant_id=$1 AND invoice_id=$2$q$,p_schema) INTO b USING p_tenant,p_invoice;
 RETURN v||jsonb_build_object('provenance',COALESCE((SELECT jsonb_agg(jsonb_build_object('installationId',installation_id,'processingId',processing_id,'sourceArtifactId',source_artifact_id,'resultArtifactId',result_artifact_id,'resultSha256',encode(result_sha256,'hex'),'attemptId',attempt_id,'specializationVersionId',specialization_version_id,'createdAt',created_at)) FROM (SELECT * FROM {{tenantSchema}}.invoice_provenance WHERE tenant_id=p_tenant AND invoice_id=p_invoice ORDER BY created_at,processing_id LIMIT 100) pr),'[]'))||CASE WHEN b IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('booking',b) END;
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_processing_private(ctx jsonb,p jsonb)
RETURNS core.processing_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; a core.work_attempts;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 a:=core.require_current_attempt((ctx->>'attemptId')::uuid,(ctx->>'generation')::integer);
 SELECT i.* INTO v FROM core.processing_items i JOIN core.runs r USING(tenant_id,run_id)
 WHERE i.tenant_id=(ctx->>'tenantId')::uuid AND i.work_item_id=a.work_item_id AND i.run_id=(ctx->>'runId')::uuid
 AND r.installation_id=(ctx->>'installationId')::uuid AND (NOT p ? 'processingId' OR i.processing_id=(p->>'processingId')::uuid);
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice processing'); END IF;
 RETURN v;
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_observe(ctx jsonb,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; sv core.agent_specialization_versions; r core.runs;
 v_schema name; existing record; doc uuid; n integer; v_result jsonb; f jsonb; extensions jsonb;
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,p);
 SELECT * INTO r FROM core.runs WHERE tenant_id=v.tenant_id AND run_id=v.run_id;
 SELECT * INTO sv FROM core.agent_specialization_versions WHERE tenant_id=v.tenant_id AND installation_id=r.installation_id AND specialization_version_id=(p->>'specializationVersionId')::uuid AND module_key='cogit.invoice.v1';
 IF sv.specialization_version_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice specialization'); END IF;
 SELECT schema_name INTO v_schema FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id;
 IF v_schema IS NULL THEN PERFORM core.fail_closed('capability_not_installed','invoice module'); END IF;
 IF jsonb_typeof(p->'expectedVersion')<>'number' OR p->>'expectedVersion' !~ '^(0|[1-9][0-9]{0,8})$' OR p->>'status' NOT IN ('interpreted','matched','review_required') THEN PERFORM core.fail_closed('validation_failed','invoice state'); END IF;
 IF jsonb_typeof(p->'extensions') IS DISTINCT FROM 'string' THEN PERFORM core.fail_closed('validation_failed','invoice extension encoding'); END IF;
 BEGIN extensions:=(p->>'extensions')::jsonb; EXCEPTION WHEN invalid_text_representation THEN PERFORM core.fail_closed('validation_failed','invoice extension encoding'); END;
 PERFORM {{tenantSchema}}.invoice_fields_private(p->'invoice'); PERFORM {{tenantSchema}}.invoice_extensions_private(extensions,sv.contract);
 PERFORM core.lock_finalized_artifact(v.tenant_id,(p->>'resultArtifactId')::uuid,core.require_sha256(p->>'resultSha256'));
 IF NOT EXISTS(SELECT 1 FROM core.artifact_links l JOIN core.artifacts a USING(artifact_id) WHERE l.tenant_id=v.tenant_id AND l.object_id=v.run_id
   AND l.artifact_id=(p->>'resultArtifactId')::uuid AND l.rel='evidence' AND a.media_type='application/json') THEN PERFORM core.fail_closed('not_found','invoice result evidence'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v.tenant_id::text||encode(v.content_sha256,'hex'),158));
 EXECUTE format('SELECT invoice_id,version,status,processing_id,specialization_version_id FROM %I.invoice_documents WHERE tenant_id=$1 AND invoice_id=(SELECT invoice_id FROM %I.invoice_document_keys WHERE tenant_id=$1 AND content_sha256=$2) FOR UPDATE',v_schema,v_schema) INTO existing USING v.tenant_id,v.content_sha256;
 IF coalesce(existing.version,0)<>(p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','invoice'); END IF;
 IF existing.status='booked' THEN
  INSERT INTO {{tenantSchema}}.invoice_provenance(tenant_id,invoice_id,installation_id,processing_id,source_artifact_id,result_artifact_id,result_sha256,attempt_id,specialization_version_id) VALUES(v.tenant_id,existing.invoice_id,r.installation_id,v.processing_id,v.source_artifact_id,(p->>'resultArtifactId')::uuid,decode(p->>'resultSha256','hex'),(ctx->>'attemptId')::uuid,sv.specialization_version_id) ON CONFLICT DO NOTHING;
  RETURN {{tenantSchema}}.invoice_json_private(v_schema,v.tenant_id,existing.invoice_id);
 END IF;
 doc:=coalesce(existing.invoice_id,core.module_object_create(ctx,'invoice_document',1,encode(v.content_sha256,'hex')));
 IF existing.invoice_id IS NOT NULL THEN PERFORM core.module_object_touch(ctx,doc,existing.version); END IF; n:=coalesce(existing.version,0)+1; f:=p->'invoice';
 EXECUTE format($q$INSERT INTO %I.invoice_documents(tenant_id,invoice_id,installation_id,specialization_version_id,processing_id,source_artifact_id,content_sha256,result_artifact_id,result_sha256,
 supplier,invoice_number,invoice_date,due_date,gross_amount,net_amount,tax_amount,currency,vat_id,iban,purchase_order_reference,status,extensions,version)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10->>'supplier',$10->>'invoiceNumber',($10->>'invoiceDate')::date,($10->>'dueDate')::date,($10->>'grossAmount')::numeric,($10->>'netAmount')::numeric,($10->>'taxAmount')::numeric,$10->>'currency',$10->>'vatId',$10->>'iban',$10->>'purchaseOrderReference',$11,$12,$13)
 ON CONFLICT(tenant_id,invoice_id) DO UPDATE SET result_artifact_id=EXCLUDED.result_artifact_id,result_sha256=EXCLUDED.result_sha256,supplier=EXCLUDED.supplier,invoice_number=EXCLUDED.invoice_number,
 invoice_date=EXCLUDED.invoice_date,due_date=EXCLUDED.due_date,gross_amount=EXCLUDED.gross_amount,net_amount=EXCLUDED.net_amount,tax_amount=EXCLUDED.tax_amount,currency=EXCLUDED.currency,
 vat_id=EXCLUDED.vat_id,iban=EXCLUDED.iban,purchase_order_reference=EXCLUDED.purchase_order_reference,status=EXCLUDED.status,extensions=EXCLUDED.extensions,version=EXCLUDED.version,updated_at=clock_timestamp()$q$,v_schema)
 USING v.tenant_id,doc,r.installation_id,sv.specialization_version_id,v.processing_id,v.source_artifact_id,v.content_sha256,(p->>'resultArtifactId')::uuid,decode(p->>'resultSha256','hex'),f,p->>'status',extensions,n;
 EXECUTE format('INSERT INTO %I.invoice_observations(tenant_id,invoice_id,revision,specialization_version_id,result_artifact_id,result_sha256,fields,actor_principal_id,attempt_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',v_schema)
 USING v.tenant_id,doc,n,sv.specialization_version_id,(p->>'resultArtifactId')::uuid,decode(p->>'resultSha256','hex'),jsonb_build_object('invoice',f,'extensions',extensions,'status',p->>'status'),core.current_principal_id(),(ctx->>'attemptId')::uuid;
 EXECUTE format('INSERT INTO %I.invoice_document_keys(tenant_id,content_sha256,invoice_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',v_schema) USING v.tenant_id,v.content_sha256,doc;
 EXECUTE format('INSERT INTO %I.invoice_provenance(tenant_id,invoice_id,installation_id,processing_id,source_artifact_id,result_artifact_id,result_sha256,attempt_id,specialization_version_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING',v_schema) USING v.tenant_id,doc,r.installation_id,v.processing_id,v.source_artifact_id,(p->>'resultArtifactId')::uuid,decode(p->>'resultSha256','hex'),(ctx->>'attemptId')::uuid,sv.specialization_version_id;
 INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v.tenant_id,gen_random_uuid(),(p->>'resultArtifactId')::uuid,doc,'evidence') ON CONFLICT DO NOTHING;
 PERFORM core.module_append_event(ctx,'invoice.document_observed',jsonb_build_object('invoiceId',doc,'installationId',r.installation_id,'processingId',v.processing_id,'attemptId',ctx->>'attemptId','revision',n,'status',p->>'status','specializationVersionId',sv.specialization_version_id,'resultArtifactId',p->>'resultArtifactId','resultSha256',p->>'resultSha256'),doc,'invoice:observe:'||doc::text||':'||n::text);
 v_result:={{tenantSchema}}.invoice_json_private(v_schema,v.tenant_id,doc);
 RETURN v_result;
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_booking(ctx jsonb,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; r core.runs; a core.actions; v_schema name; existing record;
 provider_attempt uuid; evidence_hash bytea; result jsonb; booking jsonb; k text;
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,p);
 SELECT * INTO r FROM core.runs WHERE tenant_id=v.tenant_id AND run_id=v.run_id;
 SELECT schema_name INTO v_schema FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id;
 IF v_schema IS NULL THEN PERFORM core.fail_closed('capability_not_installed','invoice module'); END IF;
 EXECUTE format('SELECT invoice_id,installation_id,processing_id,version,status,specialization_version_id FROM %I.invoice_documents WHERE tenant_id=$1 AND invoice_id=$2 FOR UPDATE',v_schema) INTO existing USING v.tenant_id,(p->>'invoiceId')::uuid;
 IF existing.invoice_id IS NULL OR NOT EXISTS(SELECT 1 FROM {{tenantSchema}}.invoice_provenance pr WHERE pr.tenant_id=v.tenant_id AND pr.invoice_id=existing.invoice_id AND pr.installation_id=r.installation_id AND pr.processing_id=v.processing_id) THEN PERFORM core.fail_closed('not_found','invoice'); END IF;
 IF jsonb_typeof(p->'expectedVersion')<>'number' OR p->>'expectedVersion' !~ '^[1-9][0-9]{0,8}$' OR existing.version<>(p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','invoice'); END IF;
 IF existing.status<>'matched' THEN PERFORM core.fail_closed('invalid_transition','matched invoice required'); END IF;
 FOREACH k IN ARRAY ARRAY['organizationId','accountId','transactionId','voucherId'] LOOP
   IF jsonb_typeof(p->k)<>'string' OR length(p->>k) NOT BETWEEN 1 AND 128 OR p->>k<>btrim(p->>k) THEN PERFORM core.fail_closed('validation_failed','booking identity'); END IF;
 END LOOP;
 IF p->>'provider'<>'lexware' OR jsonb_typeof(p->'currency')<>'string' OR p->>'currency' !~ '^[A-Z]{3}$'
   OR jsonb_typeof(p->'amount')<>'string' OR p->>'amount' !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$' OR (p->>'amount')::numeric<=0 THEN PERFORM core.fail_closed('validation_failed','booking money'); END IF;
 SELECT a1.* INTO a FROM core.actions a1 JOIN core.action_work_bindings b USING(tenant_id,action_id)
   WHERE a1.tenant_id=v.tenant_id AND a1.action_id=(p->>'actionId')::uuid AND b.work_item_id=v.work_item_id
     AND a1.provider='lexware' AND a1.operation='voucher_assignment' AND a1.lifecycle='succeeded' AND a1.input_artifact_id IS NOT NULL;
 IF a.action_id IS NULL THEN PERFORM core.fail_closed('invalid_transition','canonical successful assignment required'); END IF;
 -- Evidence must have been committed by the provider for an applied successful
 -- dispatch/reconciliation, never merely uploaded by this worker or user.
 SELECT e.attempt_id,ar.sha256 INTO provider_attempt,evidence_hash FROM core.action_evidence_artifacts e
   JOIN core.action_attempts at1 USING(tenant_id,attempt_id) JOIN core.artifacts ar USING(tenant_id,artifact_id)
   WHERE e.tenant_id=v.tenant_id AND e.action_id=a.action_id AND e.artifact_id=(p->>'evidenceArtifactId')::uuid
     AND at1.action_id=a.action_id AND at1.lifecycle='succeeded' AND at1.outcome='applied' AND ar.media_type='application/json';
 IF provider_attempt IS NULL THEN PERFORM core.fail_closed('not_found','applied provider evidence'); END IF;
 PERFORM core.lock_finalized_artifact(v.tenant_id,(p->>'evidenceArtifactId')::uuid,evidence_hash);
 EXECUTE format('INSERT INTO %I.invoice_matches(tenant_id,installation_id,invoice_id,action_id,provider_attempt_id,evidence_artifact_id,evidence_sha256,provider,organization_id,account_id,transaction_id,voucher_id,amount,currency) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',v_schema)
 USING v.tenant_id,existing.installation_id,existing.invoice_id,a.action_id,provider_attempt,(p->>'evidenceArtifactId')::uuid,evidence_hash,p->>'provider',p->>'organizationId',p->>'accountId',p->>'transactionId',p->>'voucherId',(p->>'amount')::numeric,p->>'currency';
 EXECUTE format('UPDATE %I.invoice_documents SET status=''booked'',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND invoice_id=$2',v_schema) USING v.tenant_id,existing.invoice_id;
 PERFORM core.module_object_touch(ctx,existing.invoice_id,existing.version);
 result:={{tenantSchema}}.invoice_json_private(v_schema,v.tenant_id,existing.invoice_id); booking:=result->'booking';
 EXECUTE format('INSERT INTO %I.invoice_observations(tenant_id,invoice_id,revision,specialization_version_id,result_artifact_id,result_sha256,fields,actor_principal_id,attempt_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',v_schema)
 USING v.tenant_id,existing.invoice_id,existing.version+1,existing.specialization_version_id,(p->>'evidenceArtifactId')::uuid,evidence_hash,jsonb_build_object('status','booked','booking',booking),core.current_principal_id(),(ctx->>'attemptId')::uuid;
 INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v.tenant_id,gen_random_uuid(),(p->>'evidenceArtifactId')::uuid,existing.invoice_id,'evidence') ON CONFLICT DO NOTHING;
 PERFORM core.module_append_event(ctx,'invoice.booking_verified',jsonb_build_object('invoiceId',existing.invoice_id,'installationId',r.installation_id,'processingId',v.processing_id,'actionId',a.action_id,'providerAttemptId',provider_attempt,'revision',existing.version+1,'evidenceArtifactId',p->>'evidenceArtifactId','evidenceSha256',encode(evidence_hash,'hex')),existing.invoice_id,'invoice:booking:'||existing.invoice_id::text);
 RETURN result;
END; $$;
