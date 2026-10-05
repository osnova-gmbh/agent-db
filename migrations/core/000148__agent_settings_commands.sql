-- Authenticated settings changes use CAS and immutable revisions, never model provenance.
INSERT INTO core.event_types(type_key,display_name) VALUES
 ('agent.settings.changed','Agent settings changed'),('policy.published','Policy published'),
 ('policy.binding.changed','Policy binding changed'),('governance.snapshot.created','Governance snapshot created'),
 ('policy.evaluated','Policy evaluated'),('governance.run.bound','Governance run bound') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
 SELECT type_key,1,jsonb_build_object('version',1,'typeKey',type_key) FROM core.event_types WHERE type_key IN
 ('agent.settings.changed','policy.published','policy.binding.changed','governance.snapshot.created','policy.evaluated','governance.run.bound') ON CONFLICT DO NOTHING;

CREATE FUNCTION core.require_settings_authority(p_installation uuid,p_write boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id(); v_agent uuid;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 SELECT agent_principal_id INTO v_agent FROM core.agent_installations WHERE tenant_id=v_tenant AND installation_id=p_installation AND status='active';
 IF v_agent IS NULL THEN PERFORM core.fail_closed('not_found','agent installation'); END IF;
 IF EXISTS(SELECT 1 FROM core.memberships WHERE tenant_id=v_tenant AND principal_id=v_actor AND role_name='tenant_admin' AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp())) THEN RETURN v_tenant; END IF;
 IF (NOT p_write AND v_agent=v_actor) OR EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_tenant AND principal_id=v_actor AND revoked_at IS NULL
   AND capability=CASE WHEN p_write THEN 'agent.settings.write' ELSE 'agent.settings.read' END AND scope->>'installationId'=p_installation::text) THEN RETURN v_tenant; END IF;
 PERFORM core.fail_closed('permission_denied','agent settings authority'); RETURN NULL;
END; $$;
ALTER FUNCTION core.require_settings_authority(uuid,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_settings_authority(uuid,boolean) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.assert_invoice_settings(p_values jsonb,p_tenant uuid,p_installation uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_section jsonb; v_key text; v_value numeric; v_sum numeric; v_rule jsonb; v_ids text[]:='{}';
BEGIN
 IF EXISTS(SELECT 1 FROM core.agent_settings a JOIN core.agent_settings_versions v ON v.tenant_id=a.tenant_id AND v.settings_version_id=a.settings_version_id WHERE a.tenant_id=p_tenant AND a.installation_id<>p_installation AND v.schema_key='invoice.processor.v1' AND v.values#>>'{discovery,namespace}'=p_values#>>'{discovery,namespace}') THEN PERFORM core.fail_closed('validation_failed','invoice namespace belongs to another installation'); END IF;
 IF p_values#>>'{discovery,tenant_id}' IS DISTINCT FROM p_tenant::text OR p_values#>>'{discovery,installation_id}' IS DISTINCT FROM p_installation::text
   OR p_values#>>'{financial,approval,tenant_id}' IS DISTINCT FROM p_tenant::text THEN PERFORM core.fail_closed('validation_failed','settings identity'); END IF;
 IF p_values#>>'{discovery,lexware_organization_id}' IS DISTINCT FROM p_values#>>'{financial,lexware_organization_id}'
   OR p_values#>>'{discovery,lexware_organization_id}' IS DISTINCT FROM p_values#>>'{financial,approval,lexware_organization_id}' THEN PERFORM core.fail_closed('validation_failed','organization identity'); END IF;
 IF p_values#>>'{discovery,processing_mode}'='financial' AND (
   p_values#>>'{discovery,reconciliation_target}' IS DISTINCT FROM 'bank_transactions' OR p_values#>>'{discovery,bank_account_id}' IS NULL
   OR p_values#>>'{discovery,provider_account_alias}' IS NULL OR p_values#>>'{discovery,browser_profile_alias}' IS NULL
   OR p_values#>>'{discovery,financial_policy_sha256}' IS NULL OR p_values#>>'{financial,payment_currency}' IS NULL
   OR p_values#>>'{financial,approval,bank_account_id}' IS DISTINCT FROM p_values#>>'{discovery,bank_account_id}'
   OR p_values#>>'{financial,approval,credential_account}' IS DISTINCT FROM p_values#>>'{discovery,provider_account_alias}'
   OR p_values#>>'{financial,approval,browser_profile_alias}' IS DISTINCT FROM p_values#>>'{discovery,browser_profile_alias}'
   OR p_values#>>'{financial,approval,connection_id}' IS DISTINCT FROM p_values#>>'{discovery,connection_id}'
   OR p_values#>>'{financial,approval,mailbox_id}' IS DISTINCT FROM p_values#>>'{discovery,mailbox}') THEN PERFORM core.fail_closed('validation_failed','financial settings'); END IF;
 IF p_values#>'{discovery,intake_policy}'<>'null'::jsonb THEN
  IF p_values#>>'{discovery,start_after_epoch_seconds}' IS NULL THEN PERFORM core.fail_closed('validation_failed','mailbox boundary required'); END IF;
  FOR v_rule IN SELECT value FROM jsonb_array_elements((p_values#>'{discovery,intake_policy,whitelist}')||(p_values#>'{discovery,intake_policy,blacklist}')) LOOP
   IF v_rule->>'id'=ANY(v_ids) OR (NOT EXISTS(SELECT 1 FROM jsonb_each(v_rule) WHERE key NOT IN ('id','attachment_presence') AND value<>'null'::jsonb) AND COALESCE(v_rule->>'attachment_presence','any')='any') THEN PERFORM core.fail_closed('validation_failed','intake rule'); END IF;
   v_ids:=array_append(v_ids,v_rule->>'id');
   IF (v_rule->>'sender_address' IS NOT NULL AND (v_rule->>'sender_address')!~'^[^@*?\[\] \r\n]+@[^@*?\[\] \r\n]+$') OR
     (v_rule->>'sender_domain' IS NOT NULL AND (v_rule->>'sender_domain')~'[@*?\[\] /\r\n]') OR COALESCE(v_rule->>'subject_glob','')~'[\[\]]' OR COALESCE(v_rule->>'body_glob','')~'[\[\]]' THEN PERFORM core.fail_closed('validation_failed','intake predicates'); END IF;
  END LOOP;
 END IF;
 IF (p_values#>>'{discovery,interpretation_limits,per_attempt_timeout_seconds}')::numeric>(p_values#>>'{discovery,interpretation_limits,total_timeout_seconds}')::numeric THEN PERFORM core.fail_closed('validation_failed','interpretation budget'); END IF;
 FOREACH v_key IN ARRAY ARRAY['payables','transactions'] LOOP
  v_section:=p_values->'matching'->v_key;
  IF (v_section->>'match_score_threshold')::numeric>1 OR (v_section->>'ambiguous_margin')::numeric>1 OR (v_section->>'max_name_similarity')::numeric>1 THEN PERFORM core.fail_closed('validation_failed','matching ratios'); END IF;
  SELECT sum((value#>>'{}')::numeric) INTO v_sum FROM jsonb_each(v_section->'feature_weights');
  IF v_sum IS DISTINCT FROM 1::numeric OR EXISTS(SELECT 1 FROM jsonb_each(v_section->'feature_weights') WHERE (value#>>'{}')::numeric>1) THEN PERFORM core.fail_closed('validation_failed','matching weights'); END IF;
 END LOOP;
 IF (p_values#>>'{matching,transactions,card_markup_tolerance_ratio}')::numeric>0.25 OR (p_values#>>'{matching,transactions,amount_coarse_band_ratio}')::numeric>1 THEN PERFORM core.fail_closed('validation_failed','transaction ratios'); END IF;
 FOREACH v_key IN ARRAY ARRAY['max_invoice_amount','tax_rate_percent'] LOOP
  v_value:=(p_values->'financial'->>v_key)::numeric;
  IF (v_key='max_invoice_amount' AND v_value<=0) OR (v_key='tax_rate_percent' AND v_value>100) THEN PERFORM core.fail_closed('validation_failed','accounting limits'); END IF;
 END LOOP;
 v_section:=p_values#>'{financial,approval}';
 IF (v_section->>'min_bookkeeping_ratio')::numeric<=0 OR (v_section->>'max_bookkeeping_ratio')::numeric<(v_section->>'min_bookkeeping_ratio')::numeric
   OR (v_section->>'max_fx_markup_ratio')::numeric>0.25 OR (v_section->>'max_source_amount')::numeric<=0 OR (v_section->>'max_bookkeeping_amount')::numeric<=0 OR (v_section->>'tax_rate_percent')::numeric>100 THEN PERFORM core.fail_closed('validation_failed','approval limits'); END IF;
 IF v_section->>'accounting_mode'='constrained' AND EXISTS(SELECT 1 FROM unnest(ARRAY['supplier','contact_id','category_id','invoice_currency','max_source_amount','max_bookkeeping_amount','tax_rate_percent']) k WHERE v_section->>k IS NULL) THEN PERFORM core.fail_closed('validation_failed','constrained accounting'); END IF;
END; $$;
ALTER FUNCTION core.assert_invoice_settings(jsonb,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_invoice_settings(jsonb,uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.agent_settings_version_json(v core.agent_settings_versions) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('tenantId',v.tenant_id,'installationId',v.installation_id,'settingsKey',v.settings_key,'settingsVersionId',v.settings_version_id,'version',v.version,'schemaKey',v.schema_key,'values',v.values,'contentSha256',encode(v.content_sha256,'hex'),'actorPrincipalId',v.actor_principal_id,'createdAt',v.created_at);
$$;
CREATE FUNCTION core.get_agent_settings(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions; v_tenant uuid;
BEGIN
 v_tenant:=core.require_settings_authority((p->>'installationId')::uuid);
 SELECT sv.* INTO v FROM core.agent_settings s JOIN core.agent_settings_versions sv ON sv.tenant_id=s.tenant_id AND sv.settings_version_id=s.settings_version_id WHERE s.tenant_id=v_tenant AND s.installation_id=(p->>'installationId')::uuid AND s.settings_key=p->>'settingsKey';
 IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found','agent settings'); END IF;
 RETURN core.agent_settings_version_json(v);
END; $$;
CREATE FUNCTION core.get_agent_settings_version(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions;
BEGIN
 SELECT * INTO v FROM core.agent_settings_versions WHERE tenant_id=core.current_tenant_id() AND settings_version_id=(p->>'settingsVersionId')::uuid;
 IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found','settings version'); END IF;
 PERFORM core.require_settings_authority(v.installation_id); RETURN core.agent_settings_version_json(v);
END; $$;
CREATE FUNCTION core.cmd_put_agent_settings(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_install uuid:=(p->>'installationId')::uuid; v_actor uuid:=core.current_principal_id(); v_current core.agent_settings; v_previous core.agent_settings_versions; v_new core.agent_settings_versions; v_result jsonb; v_schema jsonb; v_identity text;
BEGIN
 v_tenant:=core.require_settings_authority(v_install,true);
 v_result:=core.claim_idempotency(v_tenant,v_actor,'agent.settings.put',p_key,p_hash); IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','settingsKey','schemaKey','values','expectedVersion']);
 IF p->>'settingsKey' IS NULL OR (p->>'settingsKey')!~'^[a-z][a-z0-9._-]{0,127}$' OR jsonb_typeof(p->'values') IS DISTINCT FROM 'object' OR octet_length((p->'values')::text)>65536 THEN PERFORM core.fail_closed('validation_failed','agent settings'); END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedVersion',0,2147483646,'expectedVersion');
 IF p->'expectedVersion' IS NULL THEN PERFORM core.fail_closed('validation_failed','expectedVersion'); END IF;
 SELECT value_schema INTO v_schema FROM core.agent_settings_contracts WHERE schema_key=p->>'schemaKey';
 IF v_schema IS NULL OR p->>'schemaKey' IS DISTINCT FROM 'invoice.processor.v1' THEN PERFORM core.fail_closed('validation_failed','unregistered settings contract'); END IF;
 PERFORM core.assert_governance_json(p->'values',v_schema);
 PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text||':'||(p#>>'{values,discovery,namespace}'),148));
 PERFORM core.assert_invoice_settings(p->'values',v_tenant,v_install);
 PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text||v_install::text||(p->>'settingsKey'),147));
 SELECT * INTO v_current FROM core.agent_settings WHERE tenant_id=v_tenant AND installation_id=v_install AND settings_key=p->>'settingsKey' FOR UPDATE;
 IF COALESCE(v_current.version,0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','agent settings revision'); END IF;
 IF v_current.version IS NOT NULL THEN
  SELECT * INTO v_previous FROM core.agent_settings_versions WHERE tenant_id=v_tenant AND settings_version_id=v_current.settings_version_id;
  IF v_previous.schema_key IS DISTINCT FROM p->>'schemaKey' THEN PERFORM core.fail_closed('invalid_transition','settings schema identity'); END IF;
  FOREACH v_identity IN ARRAY ARRAY['tenant_id','installation_id','inbox_id','namespace','connection_id','mailbox','mailbox_checkpoint_id','lexware_organization_id','bank_account_id','provider_account_alias','browser_profile_alias'] LOOP
   IF v_previous.values->'discovery'->v_identity IS DISTINCT FROM p->'values'->'discovery'->v_identity THEN PERFORM core.fail_closed('invalid_transition','settings connection identity'); END IF;
  END LOOP;
  IF (p#>>'{values,discovery,scan_generation}')::bigint IS DISTINCT FROM ((v_previous.values#>>'{discovery,scan_generation}')::bigint+CASE WHEN p#>'{values,discovery,start_after_epoch_seconds}' IS DISTINCT FROM v_previous.values#>'{discovery,start_after_epoch_seconds}' THEN 1 ELSE 0 END) THEN PERFORM core.fail_closed('validation_failed','scan generation'); END IF;
 END IF;
 INSERT INTO core.agent_settings_versions(tenant_id,installation_id,settings_key,version,schema_key,values,content_sha256,actor_principal_id)
 VALUES(v_tenant,v_install,p->>'settingsKey',COALESCE(v_current.version,0)+1,p->>'schemaKey',p->'values',sha256(convert_to(core.rfc8785_jsonb(p->'values'),'UTF8')),v_actor) RETURNING * INTO v_new;
 INSERT INTO core.agent_settings VALUES(v_tenant,v_install,p->>'settingsKey',v_new.settings_version_id,v_new.version) ON CONFLICT(tenant_id,installation_id,settings_key) DO UPDATE SET settings_version_id=EXCLUDED.settings_version_id,version=EXCLUDED.version;
 PERFORM core.ensure_invoice_policy_bindings(v_tenant,v_install);
 v_result:=core.agent_settings_version_json(v_new);
 PERFORM core.append_event(v_tenant,gen_random_uuid(),'agent.settings.changed',jsonb_build_object('installationId',v_install,'settingsKey',v_new.settings_key,'settingsVersionId',v_new.settings_version_id,'previousVersion',COALESCE(v_current.version,0),'version',v_new.version,'contentSha256',encode(v_new.content_sha256,'hex'),'actorPrincipalId',v_actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'agent.settings.put',p_key,200,v_result,'settings',v_new.settings_version_id); RETURN v_result;
END; $$;
ALTER FUNCTION core.agent_settings_version_json(core.agent_settings_versions) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.agent_settings_version_json(core.agent_settings_versions) FROM PUBLIC;
ALTER FUNCTION core.get_agent_settings(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_agent_settings_version(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_put_agent_settings(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_agent_settings(jsonb),core.get_agent_settings_version(jsonb),core.cmd_put_agent_settings(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_agent_settings(jsonb),core.get_agent_settings_version(jsonb),core.cmd_put_agent_settings(jsonb,text,bytea) TO agentdb_api;
UPDATE core.component_versions SET version='000148__agent_settings_commands',recorded_at=clock_timestamp() WHERE component='schema';
