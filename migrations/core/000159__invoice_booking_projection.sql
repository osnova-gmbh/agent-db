CREATE FUNCTION core.cmd_verify_invoice_booking(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; r core.runs; a core.actions; v_schema name; existing record;
 provider_attempt uuid; evidence_hash bytea; result jsonb; booking jsonb; k text;
BEGIN
 v:=core.invoice_domain_attempt(p);
 PERFORM core.domain_assert_request(p,ARRAY['attemptId','generation','invoiceId','expectedVersion','actionId','evidenceArtifactId','provider','organizationId','accountId','transactionId','voucherId','amount','currency'],ARRAY['attemptId','generation','invoiceId','expectedVersion','actionId','evidenceArtifactId','provider','organizationId','accountId','transactionId','voucherId','amount','currency']);
 result:=core.claim_idempotency(NULL,core.current_principal_id(),'invoice.booking.verify',p_key,p_hash);
 IF result IS NOT NULL THEN RETURN result; END IF;
 SELECT * INTO r FROM core.runs WHERE tenant_id=v.tenant_id AND run_id=v.run_id;
 SELECT schema_name INTO v_schema FROM core.tenant_domain_schemas WHERE tenant_id=v.tenant_id;
 IF v_schema IS NULL THEN PERFORM core.fail_closed('capability_not_installed','invoice module'); END IF;
 EXECUTE format('SELECT invoice_id,installation_id,processing_id,version,status,specialization_version_id FROM %I.invoice_documents WHERE tenant_id=$1 AND invoice_id=$2 FOR UPDATE',v_schema) INTO existing USING v.tenant_id,(p->>'invoiceId')::uuid;
 IF existing.invoice_id IS NULL OR existing.installation_id<>r.installation_id OR existing.processing_id<>v.processing_id THEN PERFORM core.fail_closed('not_found','invoice'); END IF;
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
 USING v.tenant_id,r.installation_id,existing.invoice_id,a.action_id,provider_attempt,(p->>'evidenceArtifactId')::uuid,evidence_hash,p->>'provider',p->>'organizationId',p->>'accountId',p->>'transactionId',p->>'voucherId',(p->>'amount')::numeric,p->>'currency';
 EXECUTE format('UPDATE %I.invoice_documents SET status=''booked'',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND invoice_id=$2',v_schema) USING v.tenant_id,existing.invoice_id;
 UPDATE core.objects SET version=version+1,updated_at=clock_timestamp() WHERE tenant_id=v.tenant_id AND object_id=existing.invoice_id;
 result:=core.invoice_document_json(v_schema,v.tenant_id,existing.invoice_id); booking:=result->'booking';
 EXECUTE format('INSERT INTO %I.invoice_observations(tenant_id,invoice_id,revision,specialization_version_id,result_artifact_id,result_sha256,fields,actor_principal_id,attempt_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',v_schema)
 USING v.tenant_id,existing.invoice_id,existing.version+1,existing.specialization_version_id,(p->>'evidenceArtifactId')::uuid,evidence_hash,jsonb_build_object('status','booked','booking',booking),core.current_principal_id(),(p->>'attemptId')::uuid;
 INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v.tenant_id,gen_random_uuid(),(p->>'evidenceArtifactId')::uuid,existing.invoice_id,'evidence') ON CONFLICT DO NOTHING;
 PERFORM core.append_event(v.tenant_id,gen_random_uuid(),'invoice.booking_verified',jsonb_build_object('invoiceId',existing.invoice_id,'installationId',r.installation_id,'processingId',v.processing_id,'actionId',a.action_id,'providerAttemptId',provider_attempt,'revision',existing.version+1,'evidenceArtifactId',p->>'evidenceArtifactId','evidenceSha256',encode(evidence_hash,'hex')),existing.invoice_id,'subject',core.tenant_audit_stream_id(v.tenant_id),'invoice:booking:'||p_key,NULL,NULL);
 PERFORM core.finish_idempotency(NULL,core.current_principal_id(),'invoice.booking.verify',p_key,200,result,'invoice',existing.invoice_id);
 RETURN result;
END; $$;
ALTER FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) TO agentdb_api;
