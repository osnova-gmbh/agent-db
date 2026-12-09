CREATE FUNCTION {{tenantSchema}}.invoice_observation_material(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; ar core.artifacts;
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,p);
 SELECT a.* INTO ar FROM core.artifacts a JOIN core.artifact_links l USING(tenant_id,artifact_id)
 WHERE a.tenant_id=v.tenant_id AND a.artifact_id=(p->>'resultArtifactId')::uuid AND l.object_id=v.run_id
 AND l.rel='evidence' AND a.media_type='application/json' AND encode(a.sha256,'hex')=p->>'resultSha256';
 IF ar.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice result evidence'); END IF;
 RETURN jsonb_build_array(jsonb_build_object('artifactId',ar.artifact_id,'sha256',encode(ar.sha256,'hex'),'byteLength',ar.byte_length,'purpose','processing-result'));
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_observation_validate(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE input jsonb:=p->'input'; v core.processing_items; result jsonb; material jsonb; aliases jsonb; k text; source_name text; expected jsonb:='{}';
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,input);
 SELECT x INTO material FROM jsonb_array_elements(p->'materials') x WHERE x->>'purpose'='processing-result';
 IF material IS NULL OR sha256(convert_to(material->>'text','UTF8')) IS DISTINCT FROM core.require_sha256(input->>'resultSha256') THEN RETURN jsonb_build_object('outcome','deny','reason','result_commitment'); END IF;
 result:=(material->>'text')::jsonb;
 IF result->>'content_hash' IS DISTINCT FROM encode(v.content_sha256,'hex') OR result#>>'{artifact,artifact_id}' IS DISTINCT FROM v.source_artifact_id::text
 OR result->>'outcome' IS NULL OR result->>'outcome' NOT IN('matched','ambiguous','unmatched','review_required')
 OR (input->>'status'='matched') IS DISTINCT FROM (result->>'outcome'='matched') THEN RETURN jsonb_build_object('outcome','deny','reason','observation_identity'); END IF;
 aliases:='{"supplier":"supplier","invoiceNumber":"invoice_number","invoiceDate":"invoice_date","grossAmount":"gross_amount","currency":"currency","dueDate":"due_date","netAmount":"net_amount","taxAmount":"tax_amount","vatId":"vat_id","iban":"iban","purchaseOrderReference":"purchase_order_reference"}';
 FOR k,source_name IN SELECT key,value#>>'{}' FROM jsonb_each(aliases) LOOP
  IF result->'invoice'->source_name->>'state'='observed' THEN expected:=expected||jsonb_build_object(k,result->'invoice'->source_name->'value'); END IF;
 END LOOP;
 PERFORM {{tenantSchema}}.invoice_fields_private(input->'invoice');
 FOR k IN SELECT x FROM jsonb_object_keys(expected) x WHERE x NOT IN('grossAmount','netAmount','taxAmount') LOOP
  IF expected->k IS DISTINCT FROM input->'invoice'->k THEN RETURN jsonb_build_object('outcome','deny','reason','observed_field_commitment'); END IF;
 END LOOP;
 IF (SELECT array_agg(key ORDER BY key) FROM jsonb_each(expected)) IS DISTINCT FROM (SELECT array_agg(key ORDER BY key) FROM jsonb_each(input->'invoice')) THEN RETURN jsonb_build_object('outcome','deny','reason','observed_field_set'); END IF;
 FOREACH k IN ARRAY ARRAY['grossAmount','netAmount','taxAmount'] LOOP
  IF expected ? k AND (expected->>k)::numeric IS DISTINCT FROM (input->'invoice'->>k)::numeric THEN RETURN jsonb_build_object('outcome','deny','reason','observed_money_commitment'); END IF;
 END LOOP;
 RETURN jsonb_build_object('outcome','allow','reason','committed_invoice_observation');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_booking_material(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; a core.actions; receipt core.artifacts; manifest core.artifacts;
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,p);
 SELECT ac.* INTO a FROM core.actions ac JOIN core.action_work_bindings b USING(tenant_id,action_id)
 WHERE ac.tenant_id=v.tenant_id AND ac.action_id=(p->>'actionId')::uuid AND b.work_item_id=v.work_item_id
 AND ac.provider='lexware' AND ac.operation='voucher_assignment' AND ac.lifecycle='succeeded' AND ac.input_artifact_id IS NOT NULL;
 IF a.action_id IS NULL THEN PERFORM core.fail_closed('invalid_transition','canonical successful assignment required'); END IF;
 SELECT ar.* INTO receipt FROM core.action_evidence_artifacts ae JOIN core.action_attempts at1 USING(tenant_id,attempt_id) JOIN core.artifacts ar USING(tenant_id,artifact_id)
 WHERE ae.tenant_id=v.tenant_id AND ae.action_id=a.action_id AND ae.artifact_id=(p->>'evidenceArtifactId')::uuid
 AND at1.action_id=a.action_id AND at1.lifecycle='succeeded' AND at1.outcome='applied' AND ar.media_type='application/json';
 IF receipt.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found','applied provider evidence'); END IF;
 SELECT * INTO manifest FROM core.artifacts WHERE tenant_id=v.tenant_id AND artifact_id=a.input_artifact_id AND media_type='application/json';
 IF manifest.artifact_id IS NULL THEN PERFORM core.fail_closed('not_found','action manifest'); END IF;
 RETURN jsonb_build_array(
 jsonb_build_object('artifactId',manifest.artifact_id,'sha256',encode(manifest.sha256,'hex'),'byteLength',manifest.byte_length,'purpose','action-manifest'),
 jsonb_build_object('artifactId',receipt.artifact_id,'sha256',encode(receipt.sha256,'hex'),'byteLength',receipt.byte_length,'purpose','provider-receipt'));
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_booking_validate(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE input jsonb:=p->'input'; v core.processing_items; a core.actions; manifest jsonb; receipt jsonb; plan jsonb; result jsonb; proof jsonb;
 expected jsonb; row jsonb; refs jsonb; coverage jsonb; k text; ar core.artifacts;
BEGIN
 v:={{tenantSchema}}.invoice_processing_private(ctx,input);
 refs:={{tenantSchema}}.invoice_booking_material(ctx,input);
 FOR row IN SELECT value FROM jsonb_array_elements(refs) LOOP
  SELECT x INTO expected FROM jsonb_array_elements(p->'materials') x WHERE x->>'artifactId'=row->>'artifactId';
  IF expected IS NULL OR expected->>'sha256' IS DISTINCT FROM row->>'sha256' OR expected->>'byteLength' IS DISTINCT FROM row->>'byteLength'
  OR sha256(convert_to(expected->>'text','UTF8')) IS DISTINCT FROM decode(row->>'sha256','hex') OR octet_length(convert_to(expected->>'text','UTF8'))::text IS DISTINCT FROM row->>'byteLength' THEN RETURN jsonb_build_object('outcome','deny','reason','booking_evidence_commitment'); END IF;
  IF row->>'purpose'='action-manifest' THEN manifest:=(expected->>'text')::jsonb; ELSE receipt:=(expected->>'text')::jsonb; END IF;
 END LOOP;
 SELECT * INTO a FROM core.actions WHERE tenant_id=v.tenant_id AND action_id=(input->>'actionId')::uuid;
 plan:=manifest->'plan'; result:=receipt->'result'; proof:=result->'read_back';
 IF manifest->>'schema' IS DISTINCT FROM 'invoice.action.v1' OR plan->>'operation' IS DISTINCT FROM 'voucher_assignment'
 OR manifest->>'plan_sha256' IS DISTINCT FROM encode(sha256(convert_to(core.rfc8785_jsonb(plan),'UTF8')),'hex')
 OR plan->>'tenant_id' IS DISTINCT FROM v.tenant_id::text OR plan#>>'{source,content_hash}' IS DISTINCT FROM encode(v.content_sha256,'hex')
 OR plan#>>'{source,artifact_id}' IS DISTINCT FROM v.source_artifact_id::text
 OR receipt->>'schema' IS DISTINCT FROM 'invoice.provider-result.v1' OR receipt->>'action_id' IS DISTINCT FROM a.action_id::text
 OR receipt->>'operation' IS DISTINCT FROM 'voucher_assignment' OR receipt->>'input_sha256' IS DISTINCT FROM encode(a.input_sha256,'hex')
 OR result->>'action_state' IS DISTINCT FROM 'succeeded' OR COALESCE(result->'dry_run','false')<>'false'::jsonb
 OR jsonb_typeof(proof->'source') IS DISTINCT FROM 'string' OR length(proof->>'source') NOT BETWEEN 1 AND 512
 THEN RETURN jsonb_build_object('outcome','deny','reason','booking_evidence_authority'); END IF;
 FOREACH k IN ARRAY ARRAY['source','extraction','processing_result'] LOOP
  expected:=manifest->k;
  SELECT * INTO ar FROM core.artifacts WHERE tenant_id=v.tenant_id AND artifact_id=(expected->>'artifactId')::uuid;
  IF ar.artifact_id IS NULL OR expected->>'sha256' IS DISTINCT FROM encode(ar.sha256,'hex') OR expected->>'byteLength' IS DISTINCT FROM ar.byte_length::text
  OR expected->>'mediaType' IS DISTINCT FROM ar.media_type OR NOT EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=v.tenant_id AND object_id=v.run_id AND artifact_id=ar.artifact_id AND rel IN('input','input_attachment','evidence'))
  THEN RETURN jsonb_build_object('outcome','deny','reason','manifest_attachment_commitment'); END IF;
  PERFORM core.lock_finalized_artifact(v.tenant_id,ar.artifact_id,ar.sha256);
 END LOOP;
 IF manifest#>>'{source,artifactId}' IS DISTINCT FROM v.source_artifact_id::text OR manifest#>>'{source,mediaType}' IS DISTINCT FROM 'application/pdf'
 OR manifest#>>'{extraction,mediaType}' IS DISTINCT FROM 'application/json' OR manifest#>>'{processing_result,mediaType}' IS DISTINCT FROM 'application/json'
 OR input->>'provider' IS DISTINCT FROM 'lexware' OR input->>'organizationId' IS DISTINCT FROM plan#>>'{provider,lexware_organization_id}'
 OR plan#>>'{provider,browser_organization_id}' IS DISTINCT FROM plan#>>'{provider,lexware_organization_id}'
 OR input->>'accountId' IS DISTINCT FROM plan->>'bank_account_id' OR input->>'voucherId' IS DISTINCT FROM plan#>>'{voucher,voucher_id}'
 OR input->>'voucherId' IS DISTINCT FROM proof->>'voucher_id' OR input->>'transactionId' IS DISTINCT FROM plan#>>'{transaction,transaction_id}'
 OR input->>'transactionId' IS DISTINCT FROM proof->>'transaction_id' OR input->>'currency' IS DISTINCT FROM plan->>'assignment_currency'
 OR input->>'currency' IS DISTINCT FROM proof->>'assigned_currency' OR COALESCE(plan->>'assignment_amount','')!~'^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$'
 OR COALESCE(proof->>'assigned_amount','')!~'^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$' OR COALESCE(input->>'amount','')!~'^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$'
 THEN RETURN jsonb_build_object('outcome','deny','reason','booking_readback_identity'); END IF;
 IF (input->>'amount')::numeric IS DISTINCT FROM (plan->>'assignment_amount')::numeric OR (input->>'amount')::numeric IS DISTINCT FROM (proof->>'assigned_amount')::numeric THEN RETURN jsonb_build_object('outcome','deny','reason','booking_readback_amount'); END IF;
 -- Every prior protected preparation stage remains mandatory, including direct command paths.
 FOREACH k IN ARRAY ARRAY['intake.classify','invoice.match','financial.prepare'] LOOP
  coverage:=core.inspect_governance_coverage(v.tenant_id,v.run_id,k,CASE WHEN k='financial.prepare' THEN encode(a.input_sha256,'hex') ELSE manifest#>>'{processing_result,sha256}' END);
  IF coverage->'complete' IS DISTINCT FROM 'true'::jsonb OR coverage->'allowed' IS DISTINCT FROM 'true'::jsonb THEN RETURN jsonb_build_object('outcome','deny','reason','action_policy_coverage_missing'); END IF;
 END LOOP;
 RETURN jsonb_build_object('outcome','allow','reason','canonical_applied_booking');
END; $$;
