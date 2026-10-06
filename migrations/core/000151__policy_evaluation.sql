-- Trusted bounded evaluators run inside protected commands; no worker supplied outcome.
INSERT INTO core.agent_settings_contracts(schema_key,value_schema) VALUES('invoice.processing_facts.v1',$schema${"type":"object","properties":{"operation":{"type":"string","enum":["voucher_ingestion","voucher_assignment","read_only"]},"matched":{"type":"boolean"},"source_amount":{"type":"string","pattern":"^(0|[1-9][0-9]*)(\\.[0-9]{1,12})?$","maxLength":40},"bookkeeping_amount":{"type":"string","pattern":"^(0|[1-9][0-9]*)(\\.[0-9]{1,12})?$","maxLength":40},"match_score":{"type":"string","pattern":"^(0|[1-9][0-9]*)(\\.[0-9]{1,12})?$","maxLength":40},"match_margin":{"type":"string","pattern":"^(0|[1-9][0-9]*)(\\.[0-9]{1,12})?$","maxLength":40},"source_currency":{"type":"string","pattern":"^[A-Z]{3}$","minLength":3,"maxLength":3},"bookkeeping_currency":{"type":"string","pattern":"^[A-Z]{3}$","minLength":3,"maxLength":3},"bank_account_id":{"type":"string","minLength":1,"maxLength":256},"organization_id":{"type":"string","minLength":1,"maxLength":256},"credential_account":{"type":"string","minLength":1,"maxLength":256},"browser_profile_alias":{"type":"string","minLength":1,"maxLength":256},"connection_id":{"type":"string","minLength":1,"maxLength":256},"mailbox_id":{"type":"string","minLength":1,"maxLength":256},"match_reason":{"type":"string","minLength":1,"maxLength":256}},"required":["operation","matched","source_amount","bookkeeping_amount","match_score","match_margin","source_currency","bookkeeping_currency","bank_account_id","organization_id","credential_account","browser_profile_alias","connection_id","mailbox_id","match_reason"],"additionalProperties":false}$schema$::jsonb);
CREATE FUNCTION core.evaluate_governance_policy(p_policy jsonb,p_settings jsonb,p_facts jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text:=p_policy->>'evaluatorKey'; a jsonb:=p_settings#>'{financial,approval}'; m jsonb; ok boolean; reason text;
BEGIN
 m:=CASE WHEN p_settings#>>'{discovery,reconciliation_target}'='bank_transactions' THEN p_settings#>'{matching,transactions}' ELSE p_settings#>'{matching,payables}' END;
 PERFORM core.assert_policy_evaluator(k,(p_policy->>'evaluatorVersion')::integer,p_policy->>'enforcementPoint',p_policy->'parameters');
 IF p_policy#>'{parameters,operations}' IS NOT NULL AND NOT p_policy#>'{parameters,operations}' @> jsonb_build_array(p_facts->'operation') THEN RETURN jsonb_build_object('outcome','not_applicable','reasonCode','operation_outside_binding'); END IF;
 IF k IN ('invoice.financial_limits.v1','invoice.identity.v1') AND p_facts->>'operation'='read_only' THEN RETURN jsonb_build_object('outcome','not_applicable','reasonCode','read_only_processing'); END IF;
 IF k='invoice.financial_limits.v1' THEN
  ok:=(p_facts->>'source_amount')::numeric>0 AND (p_facts->>'bookkeeping_amount')::numeric>0
    AND (a->>'max_source_amount' IS NULL OR (p_facts->>'source_amount')::numeric<=(a->>'max_source_amount')::numeric)
    AND (p_settings#>>'{financial,max_invoice_amount}' IS NULL OR (p_facts->>'source_amount')::numeric<=(p_settings#>>'{financial,max_invoice_amount}')::numeric)
    AND (p_facts->>'bookkeeping_amount')::numeric>=(p_facts->>'source_amount')::numeric*(a->>'min_bookkeeping_ratio')::numeric
    AND (p_facts->>'bookkeeping_amount')::numeric<=(p_facts->>'source_amount')::numeric*(a->>'max_bookkeeping_ratio')::numeric
    AND (a->>'max_bookkeeping_amount' IS NULL OR (p_facts->>'bookkeeping_amount')::numeric<=(a->>'max_bookkeeping_amount')::numeric)
    AND (a->>'invoice_currency' IS NULL OR a->>'invoice_currency'=p_facts->>'source_currency')
    AND p_settings#>>'{financial,payment_currency}'=p_facts->>'bookkeeping_currency';
  reason:='financial_limits';
 ELSIF k='invoice.identity.v1' THEN
  ok:=a->>'bank_account_id'=p_facts->>'bank_account_id' AND a->>'lexware_organization_id'=p_facts->>'organization_id'
    AND a->>'credential_account'=p_facts->>'credential_account' AND a->>'browser_profile_alias'=p_facts->>'browser_profile_alias'
    AND a->>'connection_id'=p_facts->>'connection_id' AND a->>'mailbox_id'=p_facts->>'mailbox_id'; reason:='financial_identity';
 ELSIF k='invoice.match.v1' THEN
  ok:=(p_facts->>'matched')::boolean AND (p_facts->>'match_score')::numeric<=1 AND (p_facts->>'match_margin')::numeric<=1 AND (p_facts->>'match_score')::numeric>=(m->>'match_score_threshold')::numeric
    AND ((p_facts->>'match_margin')::numeric>=(m->>'ambiguous_margin')::numeric OR ((m->>'allow_interchangeable_transactions')::boolean AND p_facts->>'match_reason'='interchangeable_transactions'));
  reason:='invoice_match';
 ELSIF k='governance.required_evidence.v1' THEN ok:=true; reason:='committed_evidence_present';
 ELSE PERFORM core.fail_closed('validation_failed','unsupported evaluator'); END IF;
 RETURN jsonb_build_object('outcome',CASE WHEN ok IS TRUE THEN 'allowed' ELSE 'denied' END,'reasonCode',reason);
END; $$;
ALTER FUNCTION core.evaluate_governance_policy(jsonb,jsonb,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_governance_policy(jsonb,jsonb,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.evaluate_execution_policies(p_execution uuid,p_generation integer,p_point text,p_input_artifact uuid,p_input_sha text,p_evidence uuid,p_evidence_sha text,p_facts jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.executions; s core.governance_snapshots; policy jsonb; ev core.policy_evaluations; result jsonb:='[]'; judged jsonb; fhash bytea; inputhash bytea:=core.require_sha256(p_input_sha); evidencehash bytea:=core.require_sha256(p_evidence_sha); art core.artifacts; schema jsonb; v_ref uuid;
BEGIN
 e:=core.governance_active_execution(p_execution,p_generation);
 SELECT sn.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots sn ON sn.tenant_id=b.tenant_id AND sn.snapshot_id=b.snapshot_id WHERE b.tenant_id=e.tenant_id AND b.run_id=e.run_id;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','pinned governance snapshot'); END IF;
 IF p_point IS NULL OR p_point NOT IN ('intake.classify','invoice.match','financial.prepare') THEN PERFORM core.fail_closed('validation_failed','enforcement point'); END IF;
 SELECT value_schema INTO schema FROM core.agent_settings_contracts WHERE schema_key='invoice.processing_facts.v1'; PERFORM core.assert_governance_json(p_facts,schema);
 fhash:=sha256(convert_to(core.rfc8785_jsonb(p_facts),'UTF8'));
 FOREACH v_ref IN ARRAY ARRAY[p_input_artifact,p_evidence] LOOP
  SELECT * INTO art FROM core.artifacts WHERE tenant_id=e.tenant_id AND artifact_id=v_ref;
  IF art.artifact_id IS NULL OR art.media_type IS DISTINCT FROM 'application/json' OR art.byte_length>65536 OR art.sha256 IS DISTINCT FROM (CASE WHEN v_ref=p_evidence THEN evidencehash ELSE inputhash END) OR NOT EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=e.tenant_id AND object_id=e.run_id AND artifact_id=v_ref AND rel IN ('input','input_attachment','evidence')) THEN PERFORM core.fail_closed('validation_failed','policy evidence commitment'); END IF;
  PERFORM core.lock_finalized_artifact(e.tenant_id,v_ref,art.sha256);
 END LOOP;
 FOR policy IN SELECT value FROM jsonb_array_elements(s.payload->'policies') WHERE value->>'enforcementPoint'=p_point LOOP
  judged:=core.evaluate_governance_policy(policy,s.payload#>'{settings,values}',p_facts);
  INSERT INTO core.policy_evaluations(tenant_id,snapshot_id,run_id,execution_id,binding_id,binding_version,policy_version_id,enforcement_point,input_sha256,facts_sha256,input_artifact_id,evidence_artifact_id,evidence_sha256,evaluator_key,evaluator_version,outcome,reason_code,actor_principal_id)
  VALUES(e.tenant_id,s.snapshot_id,e.run_id,e.execution_id,(policy->>'bindingId')::uuid,(policy->>'bindingVersion')::bigint,(policy->>'policyVersionId')::uuid,p_point,inputhash,fhash,p_input_artifact,p_evidence,evidencehash,policy->>'evaluatorKey',(policy->>'evaluatorVersion')::integer,judged->>'outcome',judged->>'reasonCode',core.current_principal_id()) ON CONFLICT DO NOTHING RETURNING * INTO ev;
  IF FOUND THEN
   PERFORM core.append_event(e.tenant_id,gen_random_uuid(),'policy.evaluated',jsonb_build_object('evaluationId',ev.evaluation_id,'snapshotId',s.snapshot_id,'runId',e.run_id,'executionId',e.execution_id,'policyVersionId',ev.policy_version_id,'bindingId',ev.binding_id,'enforcementPoint',p_point,'inputSha256',p_input_sha,'factsSha256',encode(fhash,'hex'),'evidenceArtifactId',p_evidence,'evidenceSha256',p_evidence_sha,'evaluatorKey',ev.evaluator_key,'evaluatorVersion',ev.evaluator_version,'outcome',ev.outcome,'reasonCode',ev.reason_code),e.run_id,'subject',NULL,NULL,NULL,NULL);
  ELSE
   SELECT * INTO ev FROM core.policy_evaluations WHERE tenant_id=e.tenant_id AND snapshot_id=s.snapshot_id AND run_id=e.run_id AND binding_id=(policy->>'bindingId')::uuid AND enforcement_point=p_point AND input_sha256=inputhash;
   IF ev.facts_sha256 IS DISTINCT FROM fhash OR ev.input_artifact_id IS DISTINCT FROM p_input_artifact OR ev.evidence_artifact_id IS DISTINCT FROM p_evidence OR ev.evidence_sha256 IS DISTINCT FROM evidencehash OR ev.outcome IS DISTINCT FROM judged->>'outcome' THEN PERFORM core.fail_closed('idempotency_conflict','policy evidence reused'); END IF;
  END IF;
  result:=result||jsonb_build_array(jsonb_build_object('evaluationId',ev.evaluation_id,'bindingId',ev.binding_id,'policyVersionId',ev.policy_version_id,'evaluatorKey',ev.evaluator_key,'evaluatorVersion',ev.evaluator_version,'outcome',ev.outcome,'reasonCode',ev.reason_code));
 END LOOP;
 RETURN jsonb_build_object('snapshotId',s.snapshot_id,'enforcementPoint',p_point,'inputSha256',p_input_sha,'evaluations',result);
END; $$;
ALTER FUNCTION core.evaluate_execution_policies(uuid,integer,text,uuid,text,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.evaluate_execution_policies(uuid,integer,text,uuid,text,uuid,text,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- Artifact bytes are fetched and verified by the API, then independently hashed here.
-- Direct database callers may supply bytes, but cannot substitute a JSON/facts overlay.
CREATE FUNCTION core.assert_governance_material(p_execution uuid,p_generation integer,p_point text,p_input_artifact uuid,p_input_sha text,p_evidence_artifact uuid,p_evidence_sha text,p_facts jsonb,p_manifest_text text,p_evidence_text text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.executions; s core.governance_snapshots; processing core.processing_items; input_json jsonb; evidence_json jsonb; plan jsonb; decision jsonb; candidates jsonb; candidate jsonb; expected jsonb; source_amount text; source_currency text; score text; margin text; reason text; field text; commitment jsonb; art core.artifacts; facts_schema jsonb;
BEGIN
 e:=core.governance_active_execution(p_execution,p_generation);
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap ON snap.tenant_id=b.tenant_id AND snap.snapshot_id=b.snapshot_id WHERE b.tenant_id=e.tenant_id AND b.run_id=e.run_id;
 SELECT * INTO processing FROM core.processing_items WHERE tenant_id=e.tenant_id AND run_id=e.run_id;
 IF s.snapshot_id IS NULL OR processing.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','governed processing material'); END IF;
 SELECT value_schema INTO facts_schema FROM core.agent_settings_contracts WHERE schema_key='invoice.processing_facts.v1';
 PERFORM core.assert_governance_json(p_facts,facts_schema);
 IF p_manifest_text IS NULL OR p_evidence_text IS NULL OR octet_length(p_manifest_text)>65536 OR octet_length(p_evidence_text)>65536
  OR sha256(convert_to(p_manifest_text,'UTF8')) IS DISTINCT FROM core.require_sha256(p_input_sha)
  OR sha256(convert_to(p_evidence_text,'UTF8')) IS DISTINCT FROM core.require_sha256(p_evidence_sha) THEN PERFORM core.fail_closed('validation_failed','governance material commitment'); END IF;
 BEGIN input_json:=p_manifest_text::jsonb; evidence_json:=p_evidence_text::jsonb;
 EXCEPTION WHEN invalid_text_representation THEN PERFORM core.fail_closed('validation_failed','governance material JSON'); END;
 IF jsonb_typeof(input_json) IS DISTINCT FROM 'object' OR jsonb_typeof(evidence_json) IS DISTINCT FROM 'object'
  OR evidence_json->>'outcome' NOT IN ('matched','ambiguous','unmatched','review_required','duplicate','skipped','failed') OR evidence_json->>'outcome' IS NULL
  OR evidence_json->>'content_hash' IS DISTINCT FROM encode(processing.content_sha256,'hex')
  OR evidence_json#>>'{artifact,artifact_id}' IS DISTINCT FROM processing.source_artifact_id::text THEN PERFORM core.fail_closed('validation_failed','processing result identity'); END IF;
 source_amount:=CASE WHEN evidence_json#>>'{invoice,gross_amount,state}'='observed' THEN evidence_json#>>'{invoice,gross_amount,value}' ELSE '0' END;
 source_currency:=CASE WHEN evidence_json#>>'{invoice,currency,state}'='observed' THEN evidence_json#>>'{invoice,currency,value}' ELSE 'XXX' END;
 decision:=CASE WHEN evidence_json->'transaction_decision' IS NOT NULL AND evidence_json->'transaction_decision'<>'null'::jsonb THEN evidence_json->'transaction_decision' ELSE evidence_json->'decision' END;
 candidates:=CASE WHEN jsonb_typeof(evidence_json->'transaction_candidates')='array' AND jsonb_array_length(evidence_json->'transaction_candidates')>0 THEN evidence_json->'transaction_candidates' ELSE evidence_json->'candidates' END;
 IF candidates IS NULL OR candidates='null'::jsonb THEN candidates:='[]'::jsonb; END IF;
 IF jsonb_typeof(candidates) IS DISTINCT FROM 'array' OR jsonb_array_length(candidates)>20 OR (decision IS NOT NULL AND decision<>'null'::jsonb AND jsonb_typeof(decision) IS DISTINCT FROM 'object') THEN PERFORM core.fail_closed('validation_failed','matching evidence shape'); END IF;
 margin:=COALESCE(decision->>'top_margin','1');
 IF decision IS NULL OR decision='null'::jsonb THEN reason:='no_match';
 ELSE
  IF jsonb_typeof(decision->'reason_codes') IS DISTINCT FROM 'array' OR jsonb_array_length(decision->'reason_codes')>16 OR EXISTS(SELECT 1 FROM jsonb_array_elements(decision->'reason_codes') x WHERE jsonb_typeof(x) IS DISTINCT FROM 'string') THEN PERFORM core.fail_closed('validation_failed','matching reasons'); END IF;
  reason:=CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(decision->'reason_codes') x WHERE x='interchangeable_transactions') THEN 'interchangeable_transactions' ELSE 'unique_candidate' END;
 END IF;
 IF p_point IN ('intake.classify','invoice.match') THEN
  IF p_input_artifact IS DISTINCT FROM p_evidence_artifact OR p_input_sha IS DISTINCT FROM p_evidence_sha OR p_facts->>'operation' IS DISTINCT FROM 'read_only' THEN PERFORM core.fail_closed('validation_failed','processing stage material'); END IF;
  score:=COALESCE(candidates#>>'{0,total_score}','0');
  expected:=jsonb_build_object('operation','read_only','source_amount',source_amount,'source_currency',source_currency,'bookkeeping_amount','0','bookkeeping_currency','XXX',
   'bank_account_id',COALESCE(s.payload#>>'{settings,values,discovery,bank_account_id}','unavailable'),'organization_id',s.payload#>>'{settings,values,discovery,lexware_organization_id}',
   'credential_account',COALESCE(s.payload#>>'{settings,values,discovery,provider_account_alias}','unavailable'),'browser_profile_alias',COALESCE(s.payload#>>'{settings,values,discovery,browser_profile_alias}','unavailable'),
   'connection_id',s.payload#>>'{settings,values,discovery,connection_id}','mailbox_id',s.payload#>>'{settings,values,discovery,mailbox}');
 ELSIF p_point='financial.prepare' THEN
  PERFORM core.assert_jsonb_exact_keys(input_json,ARRAY['schema','plan','plan_sha256','source','extraction','processing_result']);
  plan:=input_json->'plan';
  IF input_json->>'schema' IS DISTINCT FROM 'invoice.action.v1' OR jsonb_typeof(plan) IS DISTINCT FROM 'object'
   OR input_json->>'plan_sha256' IS DISTINCT FROM encode(sha256(convert_to(core.rfc8785_jsonb(plan),'UTF8')),'hex')
   OR plan->>'operation' IS DISTINCT FROM p_facts->>'operation' OR plan->>'operation' NOT IN ('voucher_ingestion','voucher_assignment')
   OR plan->>'tenant_id' IS DISTINCT FROM e.tenant_id::text OR plan#>>'{provider,provider}' IS DISTINCT FROM 'lexware'
   OR plan#>>'{provider,browser_organization_id}' IS DISTINCT FROM plan#>>'{provider,lexware_organization_id}'
   OR plan#>>'{source,artifact_id}' IS DISTINCT FROM processing.source_artifact_id::text
   OR plan#>>'{source,content_hash}' IS DISTINCT FROM encode(processing.content_sha256,'hex')
   OR evidence_json#>>'{invoice,gross_amount,state}' IS DISTINCT FROM 'observed' OR evidence_json#>>'{invoice,currency,state}' IS DISTINCT FROM 'observed' THEN PERFORM core.fail_closed('validation_failed','financial manifest identity'); END IF;
  FOREACH field IN ARRAY ARRAY['source','extraction','processing_result'] LOOP
   commitment:=input_json->field; PERFORM core.assert_jsonb_exact_keys(commitment,ARRAY['artifactId','sha256','byteLength','mediaType']);
   SELECT * INTO art FROM core.artifacts WHERE tenant_id=e.tenant_id AND artifact_id=(commitment->>'artifactId')::uuid;
   IF art.artifact_id IS NULL OR commitment->>'sha256' IS DISTINCT FROM encode(art.sha256,'hex') OR commitment->>'byteLength' IS DISTINCT FROM art.byte_length::text OR commitment->>'mediaType' IS DISTINCT FROM art.media_type THEN PERFORM core.fail_closed('validation_failed','manifest attachment commitment'); END IF;
   IF field IN ('source','extraction') AND (evidence_json->(field||'_artifact')->>'artifact_id' IS DISTINCT FROM commitment->>'artifactId' OR evidence_json->(field||'_artifact')->>'content_hash' IS DISTINCT FROM commitment->>'sha256' OR evidence_json->(field||'_artifact')->>'byte_count' IS DISTINCT FROM commitment->>'byteLength' OR evidence_json->(field||'_artifact')->>'mime_type' IS DISTINCT FROM commitment->>'mediaType') THEN PERFORM core.fail_closed('validation_failed','processing attachment summary commitment'); END IF;
   PERFORM core.lock_finalized_artifact(e.tenant_id,art.artifact_id,art.sha256);
   IF NOT EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=e.tenant_id AND object_id=e.run_id AND artifact_id=art.artifact_id AND rel IN ('input','input_attachment','evidence')) THEN PERFORM core.fail_closed('not_found','manifest attachment authority'); END IF;
  END LOOP;
  IF input_json#>>'{source,artifactId}' IS DISTINCT FROM processing.source_artifact_id::text OR input_json#>>'{source,mediaType}' IS DISTINCT FROM 'application/pdf'
   OR input_json#>>'{processing_result,artifactId}' IS DISTINCT FROM p_evidence_artifact::text OR input_json#>>'{processing_result,sha256}' IS DISTINCT FROM p_evidence_sha
   OR input_json#>>'{processing_result,mediaType}' IS DISTINCT FROM 'application/json' OR input_json#>>'{extraction,mediaType}' IS DISTINCT FROM 'application/json' THEN PERFORM core.fail_closed('validation_failed','financial source and result commitment'); END IF;
  decision:=evidence_json->'transaction_decision';
  SELECT x INTO candidate FROM jsonb_array_elements(COALESCE(evidence_json->'transaction_candidates','[]'::jsonb)) x WHERE x#>>'{summary,transaction_id}'=decision->>'chosen_transaction_id';
  IF evidence_json->>'outcome'='matched' AND (candidate IS NULL OR candidate->>'hard_gates_passed' IS DISTINCT FROM 'true') THEN PERFORM core.fail_closed('validation_failed','matched candidate hard gates'); END IF;
  score:=CASE WHEN plan->>'operation'='voucher_assignment' THEN plan->>'score' ELSE COALESCE(candidate->>'total_score','0') END;
  IF plan->>'operation'='voucher_assignment' AND (candidate IS NULL OR (plan->>'score')::numeric IS DISTINCT FROM (candidate->>'total_score')::numeric OR plan#>>'{transaction,transaction_id}' IS DISTINCT FROM decision->>'chosen_transaction_id' OR plan#>>'{transaction,account_id}' IS DISTINCT FROM plan->>'bank_account_id') THEN PERFORM core.fail_closed('validation_failed','assignment matching evidence'); END IF;
  margin:=COALESCE(decision->>'top_margin','1');
  reason:=CASE WHEN decision IS NULL OR decision='null'::jsonb THEN 'no_match' WHEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(decision->'reason_codes') x WHERE x='interchangeable_transactions') THEN 'interchangeable_transactions' ELSE 'unique_candidate' END;
  expected:=jsonb_build_object('operation',plan->>'operation','source_amount',source_amount,'source_currency',source_currency,
   'bookkeeping_amount',CASE WHEN plan->>'operation'='voucher_assignment' THEN plan->>'assignment_amount' ELSE plan->>'gross_amount' END,
   'bookkeeping_currency',CASE WHEN plan->>'operation'='voucher_assignment' THEN plan->>'assignment_currency' ELSE plan->>'currency' END,
   'bank_account_id',CASE WHEN plan->>'operation'='voucher_assignment' THEN plan->>'bank_account_id' ELSE s.payload#>>'{settings,values,discovery,bank_account_id}' END,
   'organization_id',plan#>>'{provider,lexware_organization_id}','credential_account',plan#>>'{provider,public_api_credential_ref}','browser_profile_alias',plan#>>'{provider,browser_profile_ref}',
   'connection_id',plan#>>'{source,connection_id}','mailbox_id',plan#>>'{source,mailbox_id}');
 ELSE PERFORM core.fail_closed('validation_failed','enforcement point'); END IF;
 expected:=expected||jsonb_build_object('matched',evidence_json->>'outcome'='matched','match_score',score,'match_margin',margin,'match_reason',reason);
 PERFORM core.assert_governance_json(expected,facts_schema);
 FOREACH field IN ARRAY ARRAY['source_amount','bookkeeping_amount','match_score','match_margin'] LOOP
  IF (expected->>field)::numeric IS DISTINCT FROM (p_facts->>field)::numeric THEN PERFORM core.fail_closed('validation_failed','facts disagree with committed money or matching'); END IF;
  expected:=expected-field;
 END LOOP;
 IF expected IS DISTINCT FROM p_facts-ARRAY['source_amount','bookkeeping_amount','match_score','match_margin'] THEN PERFORM core.fail_closed('validation_failed','facts disagree with committed identity or decision'); END IF;
END; $$;
ALTER FUNCTION core.assert_governance_material(uuid,integer,text,uuid,text,uuid,text,jsonb,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_governance_material(uuid,integer,text,uuid,text,uuid,text,jsonb,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE FUNCTION core.cmd_evaluate_governance(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.executions; result jsonb;
BEGIN
 e:=core.governance_active_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
 result:=core.claim_idempotency(e.tenant_id,core.current_principal_id(),'governance.evaluate',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['executionId','generation','enforcementPoint','inputArtifactId','inputSha256','evidenceArtifactId','evidenceSha256','facts','manifestJson','evidenceJson']);
 PERFORM core.assert_governance_material(e.execution_id,(p->>'generation')::integer,p->>'enforcementPoint',(p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'facts',p->>'manifestJson',p->>'evidenceJson');
 result:=core.evaluate_execution_policies(e.execution_id,(p->>'generation')::integer,p->>'enforcementPoint',(p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'facts');
 PERFORM core.finish_idempotency(e.tenant_id,core.current_principal_id(),'governance.evaluate',p_key,200,result,'execution',e.execution_id); RETURN result;
END; $$;
CREATE FUNCTION core.inspect_governance_coverage(p_tenant uuid,p_run uuid,p_point text,p_input_sha text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots; policy jsonb; ev core.policy_evaluations; missing jsonb:='[]'; denied jsonb:='[]'; entries jsonb:='[]'; unknown jsonb:='[]'; required_count integer:=0;
BEGIN
 IF p_point IS NULL OR p_point NOT IN ('intake.classify','invoice.match','financial.prepare') THEN PERFORM core.fail_closed('validation_failed','enforcement point'); END IF;
 PERFORM core.require_sha256(p_input_sha);
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap ON snap.tenant_id=b.tenant_id AND snap.snapshot_id=b.snapshot_id WHERE b.tenant_id=p_tenant AND b.run_id=p_run;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','pinned snapshot'); END IF;
 FOR policy IN SELECT value FROM jsonb_array_elements(s.payload->'policies') WHERE value->>'enforcementPoint'=p_point LOOP
  IF (policy->>'required')::boolean THEN required_count:=required_count+1; END IF;
  IF policy->>'evaluatorKey' NOT IN ('invoice.financial_limits.v1','invoice.identity.v1','invoice.match.v1','governance.required_evidence.v1') OR (policy->>'evaluatorVersion')::integer<>1 THEN unknown:=unknown||jsonb_build_array(policy->'bindingId'); END IF;
  SELECT * INTO ev FROM core.policy_evaluations WHERE tenant_id=p_tenant AND run_id=p_run AND snapshot_id=s.snapshot_id AND binding_id=(policy->>'bindingId')::uuid AND binding_version=(policy->>'bindingVersion')::bigint AND policy_version_id=(policy->>'policyVersionId')::uuid AND enforcement_point=p_point AND input_sha256=core.require_sha256(p_input_sha);
  IF ev.evaluation_id IS NULL AND (policy->>'required')::boolean THEN missing:=missing||jsonb_build_array(policy->'bindingId');
  ELSIF ev.outcome='denied' THEN denied:=denied||jsonb_build_array(policy->'bindingId'); END IF;
  entries:=entries||jsonb_build_array(jsonb_build_object('bindingId',policy->'bindingId','policyVersionId',policy->'policyVersionId','required',policy->'required','outcome',COALESCE(ev.outcome,'missing'),'reasonCode',ev.reason_code,'evaluationId',ev.evaluation_id));
 END LOOP;
 RETURN jsonb_build_object('snapshotId',s.snapshot_id,'enforcementPoint',p_point,'inputSha256',p_input_sha,'complete',jsonb_array_length(missing)=0 AND jsonb_array_length(unknown)=0,'allowed',jsonb_array_length(missing)=0 AND jsonb_array_length(unknown)=0 AND jsonb_array_length(denied)=0 AND (p_point<>'financial.prepare' OR required_count>=3),'missingBindingIds',missing,'deniedBindingIds',denied,'unknownBindingIds',unknown,'policies',entries);
END; $$;
ALTER FUNCTION core.inspect_governance_coverage(uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.inspect_governance_coverage(uuid,uuid,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.get_worker_governance_coverage(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.executions;
BEGIN e:=core.governance_active_execution((p->>'executionId')::uuid,(p->>'generation')::integer); RETURN core.inspect_governance_coverage(e.tenant_id,e.run_id,p->>'enforcementPoint',p->>'inputSha256'); END; $$;
ALTER FUNCTION core.cmd_evaluate_governance(jsonb,text,bytea) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_worker_governance_coverage(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_evaluate_governance(jsonb,text,bytea),core.get_worker_governance_coverage(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_evaluate_governance(jsonb,text,bytea),core.get_worker_governance_coverage(jsonb) TO agentdb_api;
UPDATE core.component_versions SET version='000151__policy_evaluation',recorded_at=clock_timestamp() WHERE component='schema';
