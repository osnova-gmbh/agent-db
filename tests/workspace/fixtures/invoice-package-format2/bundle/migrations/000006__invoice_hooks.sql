CREATE FUNCTION {{tenantSchema}}.invoice_schema_private(v jsonb,s jsonb,d int DEFAULT 0) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text; child jsonb; actual text:=jsonb_typeof(v);
BEGIN
 PERFORM core.assert_module_value(s-'pattern'-'uniqueItems',v,d);
 IF actual='null' THEN RETURN; END IF;
 IF actual='string' AND s ? 'pattern' AND (v#>>'{}')!~replace(s->>'pattern',chr(92)||chr(92)||'.',chr(92)||'.') THEN PERFORM core.fail_closed('validation_failed','invoice semantic string'); END IF;
 IF actual='array' THEN
  IF s->>'uniqueItems'='true' AND jsonb_array_length(v)<>(SELECT count(DISTINCT x) FROM jsonb_array_elements(v) x) THEN PERFORM core.fail_closed('validation_failed','invoice unique values'); END IF;
  FOR child IN SELECT value FROM jsonb_array_elements(v) LOOP PERFORM {{tenantSchema}}.invoice_schema_private(child,s->'items',d+1); END LOOP;
 ELSIF actual='object' THEN
  FOR k,child IN SELECT key,value FROM jsonb_each(v) LOOP PERFORM {{tenantSchema}}.invoice_schema_private(child,s->'properties'->k,d+1); END LOOP;
 END IF;
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_settings_validate(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE values jsonb:=COALESCE(p->'values',p); previous jsonb:=p->'previousValues'; k text; tenant uuid:=(ctx->>'tenantId')::uuid;
 installation uuid:=COALESCE((ctx->>'installationId')::uuid,(values#>>'{discovery,installation_id}')::uuid); schema jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.configure',ARRAY['tenant_client']);
 -- Unconfigured module defaults permit read-only discovery; business work requires complete settings.
 IF values='{}'::jsonb THEN RETURN jsonb_build_object('outcome','allow','reason','unconfigured_defaults'); END IF;
 schema:={{tenantSchema}}.invoice_settings_schema_private();
 PERFORM {{tenantSchema}}.invoice_schema_private(values,schema);
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||':'||(values#>>'{discovery,namespace}'),148));
 PERFORM {{tenantSchema}}.invoice_assert_settings_private(values,tenant,installation);
 IF EXISTS(SELECT 1 FROM core.agent_installation_modules m JOIN core.agent_installations i USING(tenant_id,installation_id)
  WHERE m.tenant_id=tenant AND m.installation_id<>installation AND m.module_key='cogit.invoice' AND i.status='active'
  AND core.module_settings_snapshot(m.tenant_id,m.installation_id,m.module_key,m.version)#>>'{values,discovery,namespace}'=values#>>'{discovery,namespace}') THEN
  RETURN jsonb_build_object('outcome','deny','reason','invoice_namespace_conflict');
 END IF;
 IF previous IS NOT NULL THEN
  FOREACH k IN ARRAY ARRAY['tenant_id','installation_id','inbox_id','namespace','connection_id','mailbox','mailbox_checkpoint_id','lexware_organization_id','bank_account_id','provider_account_alias','browser_profile_alias'] LOOP
   IF previous->'discovery'->k IS DISTINCT FROM values->'discovery'->k THEN RETURN jsonb_build_object('outcome','deny','reason','settings_connection_identity'); END IF;
  END LOOP;
  IF (values#>>'{discovery,scan_generation}')::bigint IS DISTINCT FROM ((previous#>>'{discovery,scan_generation}')::bigint+CASE WHEN values#>'{discovery,start_after_epoch_seconds}' IS DISTINCT FROM previous#>'{discovery,start_after_epoch_seconds}' THEN 1 ELSE 0 END) THEN RETURN jsonb_build_object('outcome','deny','reason','scan_generation'); END IF;
 END IF;
 RETURN jsonb_build_object('outcome','allow','reason','invoice_settings_valid');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_mailbox_map(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE values jsonb:=p->'values'; d jsonb:=values->'discovery'; source text;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.configure',ARRAY['tenant_client']);
 source:='gmail:'||encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(ctx->>'tenantId',d->>'connection_id',d->>'mailbox')),'UTF8')),'hex');
 RETURN jsonb_build_object('source',source,
 'namespace',d->>'namespace','checkpointKey',encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(source,COALESCE(d->>'mailbox_checkpoint_id','continuous-intake-v1'))),'UTF8')),'hex'),'startAfterEpochSeconds',d->'start_after_epoch_seconds',
 'pollIntervalSeconds',(d->>'poll_interval_seconds')::integer,'scanGeneration',(d->>'scan_generation')::integer,
 'boundaryRequired',d->'intake_policy' IS NOT NULL AND d->'intake_policy'<>'null'::jsonb);
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_settings_snapshot(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','agent.settings.read',ARRAY['fenced_worker']);
 RETURN jsonb_build_object('values',ctx->'settings','sourceRevisions',ctx->'settingsSourceRevisions');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_policy_legacy(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE policy jsonb:=p->'policy'; evaluator text:=policy->>'evaluatorKey';
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 evaluator:=CASE evaluator WHEN 'invoice.match.intake.v1' THEN 'invoice.match.v1'
  WHEN 'invoice.match.processing.v1' THEN 'invoice.match.v1'
  WHEN 'invoice.required_evidence.intake.v1' THEN 'governance.required_evidence.v1'
  WHEN 'invoice.required_evidence.match.v1' THEN 'governance.required_evidence.v1' ELSE evaluator END;
 IF p->'settings' IS DISTINCT FROM ctx->'settings' THEN RETURN jsonb_build_object('outcome','denied','reasonCode','policy_settings_context'); END IF;
 RETURN {{tenantSchema}}.invoice_policy_private(policy||jsonb_build_object('evaluatorKey',evaluator),ctx->'settings',p->'facts');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_governance_validate(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE manifest jsonb; expected_refs jsonb;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 IF p->>'executionId' IS DISTINCT FROM ctx->>'executionId' OR p->>'generation' IS DISTINCT FROM ctx->>'generation' THEN RETURN jsonb_build_object('outcome','deny','reason','governance_execution_context'); END IF;
 PERFORM {{tenantSchema}}.invoice_assert_material_private((p->>'executionId')::uuid,(p->>'generation')::integer,p->>'enforcementPoint',
 (p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'facts',p->>'manifestJson',p->>'evidenceJson');
 IF p ? 'action' THEN
  manifest:=(p->>'manifestJson')::jsonb;
  SELECT jsonb_agg(value ORDER BY value->>'artifactId') INTO expected_refs FROM jsonb_array_elements(jsonb_build_array(manifest->'source',manifest->'extraction',manifest->'processing_result'));
  IF p#>>'{action,provider}' IS DISTINCT FROM 'lexware' OR p#>>'{action,provider}' IS DISTINCT FROM manifest#>>'{plan,provider,provider}'
  OR p#>>'{action,operation}' NOT IN('voucher_ingestion','voucher_assignment') OR p#>>'{action,operation}' IS DISTINCT FROM manifest#>>'{plan,operation}'
  OR p#>>'{action,operation}' IS DISTINCT FROM p#>>'{facts,operation}' OR p#>>'{action,credentialAccount}' IS DISTINCT FROM p#>>'{facts,credential_account}'
  OR p#>>'{action,credentialAccount}' IS DISTINCT FROM manifest#>>'{plan,provider,public_api_credential_ref}'
  OR p#>'{action,inputAttachments}' IS DISTINCT FROM expected_refs THEN RETURN jsonb_build_object('outcome','deny','reason','action_manifest_identity'); END IF;
 END IF;
 RETURN jsonb_build_object('outcome','allow','reason','committed_governance_material');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_policy_evidence(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 RETURN jsonb_build_object('outcome','allow','reason','module_validated_committed_evidence');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_policy_financial(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE input jsonb:=p->'facts'; a jsonb:=ctx#>'{settings,financial,approval}'; ok boolean;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 ok:=(input->>'amount')::numeric>0 AND (a->>'max_bookkeeping_amount' IS NULL OR (input->>'amount')::numeric<=(a->>'max_bookkeeping_amount')::numeric)
 AND ctx#>>'{settings,financial,payment_currency}'=input->>'currency';
 RETURN jsonb_build_object('outcome',CASE WHEN ok IS TRUE THEN 'allow' ELSE 'deny' END,'reason','financial_limits');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_policy_identity(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE input jsonb:=p->'facts'; a jsonb:=ctx#>'{settings,financial,approval}'; ok boolean;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 ok:=input->>'organizationId'=a->>'lexware_organization_id' AND input->>'accountId'=a->>'bank_account_id' AND input->>'provider'='lexware';
 RETURN jsonb_build_object('outcome',CASE WHEN ok IS TRUE THEN 'allow' ELSE 'deny' END,'reason','financial_identity');
END; $$;
CREATE FUNCTION {{tenantSchema}}.invoice_policy_match(ctx jsonb,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE input jsonb:=p->'facts'; ok boolean;
BEGIN
 PERFORM core.require_module_context(ctx,'cogit.invoice','invoice.write',ARRAY['fenced_worker']);
 SELECT status='matched' INTO ok FROM {{tenantSchema}}.invoice_documents WHERE tenant_id=(ctx->>'tenantId')::uuid AND invoice_id=(input->>'invoiceId')::uuid;
 RETURN jsonb_build_object('outcome',CASE WHEN ok IS TRUE THEN 'allow' ELSE 'deny' END,'reason','matched_invoice');
END; $$;
