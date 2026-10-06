-- Stable policies, immutable evaluator versions and scoped bindings.
CREATE TABLE core.policies(tenant_id uuid NOT NULL REFERENCES core.tenants,policy_id uuid NOT NULL DEFAULT gen_random_uuid(),policy_key text NOT NULL CHECK(policy_key~'^[a-z][a-z0-9._-]{0,127}$'),PRIMARY KEY(tenant_id,policy_id),UNIQUE(tenant_id,policy_key));
CREATE TABLE core.policy_versions(
 tenant_id uuid NOT NULL,policy_id uuid NOT NULL,policy_version_id uuid NOT NULL DEFAULT gen_random_uuid(),version bigint NOT NULL CHECK(version>0),
 evaluator_key text NOT NULL,evaluator_version integer NOT NULL CHECK(evaluator_version>0),enforcement_point text NOT NULL CHECK(enforcement_point IN ('intake.classify','invoice.match','financial.prepare')),
 parameters jsonb NOT NULL CHECK(jsonb_typeof(parameters)='object' AND octet_length(parameters::text)<=8192),content_sha256 bytea NOT NULL CHECK(octet_length(content_sha256)=32),
 actor_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,policy_version_id),UNIQUE(tenant_id,policy_id,version),FOREIGN KEY(tenant_id,policy_id) REFERENCES core.policies(tenant_id,policy_id));
CREATE TABLE core.policy_bindings(
 tenant_id uuid NOT NULL,installation_id uuid NOT NULL,binding_id uuid NOT NULL DEFAULT gen_random_uuid(),policy_id uuid NOT NULL,policy_version_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>0),required boolean NOT NULL,active boolean NOT NULL,
 PRIMARY KEY(tenant_id,binding_id),UNIQUE(tenant_id,installation_id,policy_id),FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations,
 FOREIGN KEY(tenant_id,policy_id) REFERENCES core.policies,FOREIGN KEY(tenant_id,policy_version_id) REFERENCES core.policy_versions);
CREATE TABLE core.policy_binding_versions(
 tenant_id uuid NOT NULL,binding_id uuid NOT NULL,version bigint NOT NULL,policy_version_id uuid NOT NULL,required boolean NOT NULL,active boolean NOT NULL,
 actor_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,binding_id,version),
 FOREIGN KEY(tenant_id,binding_id) REFERENCES core.policy_bindings,FOREIGN KEY(tenant_id,policy_version_id) REFERENCES core.policy_versions);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['policies','policy_versions','policy_bindings','policy_binding_versions'] LOOP
 EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t); EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC',t);
 EXECUTE format('GRANT SELECT ON core.%I TO agentdb_api,agentdb_coordinator',t); PERFORM core.apply_forced_rls(('core.'||t)::regclass);
 EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))',t);
 END LOOP; END; $$;
CREATE TRIGGER policy_versions_immutable BEFORE UPDATE OR DELETE ON core.policy_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER policies_immutable BEFORE UPDATE OR DELETE ON core.policies FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER policy_binding_versions_immutable BEFORE UPDATE OR DELETE ON core.policy_binding_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.assert_policy_evaluator(p_key text,p_version integer,p_point text,p_parameters jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_key IS NULL OR p_version IS DISTINCT FROM 1 OR p_key NOT IN ('invoice.financial_limits.v1','invoice.identity.v1','invoice.match.v1','governance.required_evidence.v1') OR p_point NOT IN ('intake.classify','invoice.match','financial.prepare') OR p_point IS NULL THEN PERFORM core.fail_closed('validation_failed','unknown policy evaluator'); END IF;
 IF jsonb_typeof(p_parameters) IS DISTINCT FROM 'object' OR octet_length(p_parameters::text)>8192 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_parameters) k WHERE k<>'operations') THEN PERFORM core.fail_closed('validation_failed','policy parameters'); END IF;
 IF p_parameters ? 'operations' AND (jsonb_typeof(p_parameters->'operations') IS DISTINCT FROM 'array' OR jsonb_array_length(p_parameters->'operations') NOT BETWEEN 1 AND 2 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_parameters->'operations') x WHERE x NOT IN ('"voucher_ingestion"'::jsonb,'"voucher_assignment"'::jsonb))) THEN PERFORM core.fail_closed('validation_failed','policy operation applicability'); END IF;
 IF p_key IN ('invoice.financial_limits.v1','invoice.identity.v1') AND p_point<>'financial.prepare' THEN PERFORM core.fail_closed('validation_failed','policy enforcement point'); END IF;
END; $$;
ALTER FUNCTION core.assert_policy_evaluator(text,integer,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.assert_policy_evaluator(text,integer,text,jsonb) FROM PUBLIC;

CREATE FUNCTION core.ensure_invoice_policy_bindings(p_tenant uuid,p_installation uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE k text; pv core.policy_versions; b core.policy_bindings; pid uuid; v_actor uuid:=core.current_principal_id();
BEGIN
 FOREACH k IN ARRAY ARRAY['invoice.financial_limits.v1','invoice.identity.v1','invoice.match.v1'] LOOP
  INSERT INTO core.policies(tenant_id,policy_key) VALUES(p_tenant,k) ON CONFLICT DO NOTHING;
  SELECT policy_id INTO pid FROM core.policies WHERE tenant_id=p_tenant AND policy_key=k;
  SELECT * INTO pv FROM core.policy_versions WHERE tenant_id=p_tenant AND policy_id=pid AND version=1;
  IF pv.policy_version_id IS NULL THEN
   INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id)
   VALUES(p_tenant,pid,1,k,1,'financial.prepare','{}'::jsonb,sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object('evaluatorKey',k,'evaluatorVersion',1,'enforcementPoint','financial.prepare','parameters','{}'::jsonb)),'UTF8')),v_actor) RETURNING * INTO pv;
   PERFORM core.append_event(p_tenant,gen_random_uuid(),'policy.published',jsonb_build_object('policyId',pid,'policyKey',k,'policyVersionId',pv.policy_version_id,'version',1,'actorPrincipalId',v_actor),NULL,NULL,NULL,NULL,NULL,NULL);
  END IF;
  IF pv.evaluator_key IS DISTINCT FROM k OR pv.evaluator_version IS DISTINCT FROM 1 OR pv.enforcement_point IS DISTINCT FROM 'financial.prepare' OR pv.parameters IS DISTINCT FROM '{}'::jsonb THEN PERFORM core.fail_closed('invalid_transition','required invoice policy definition'); END IF;
  INSERT INTO core.policy_bindings(tenant_id,installation_id,policy_id,policy_version_id,version,required,active) VALUES(p_tenant,p_installation,pid,pv.policy_version_id,1,true,true) ON CONFLICT DO NOTHING RETURNING * INTO b;
  IF FOUND THEN
   INSERT INTO core.policy_binding_versions VALUES(p_tenant,b.binding_id,1,pv.policy_version_id,true,true,v_actor,clock_timestamp());
   PERFORM core.append_event(p_tenant,gen_random_uuid(),'policy.binding.changed',jsonb_build_object('installationId',p_installation,'bindingId',b.binding_id,'policyVersionId',pv.policy_version_id,'version',1,'required',true,'active',true,'actorPrincipalId',v_actor),NULL,NULL,NULL,NULL,NULL,NULL);
  END IF;
 END LOOP;
END; $$;
ALTER FUNCTION core.ensure_invoice_policy_bindings(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.ensure_invoice_policy_bindings(uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.cmd_publish_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_actor uuid:=core.current_principal_id(); pid uuid; v core.policy_versions; ver bigint; result jsonb;
BEGIN
 v_tenant:=core.require_settings_authority((p->>'installationId')::uuid,true);
 result:=core.claim_idempotency(v_tenant,v_actor,'policy.publish',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','policyKey','evaluatorKey','evaluatorVersion','enforcementPoint','parameters']);
 IF p->>'policyKey' IS NULL OR p->>'policyKey'!~'^[a-z][a-z0-9._-]{0,127}$' THEN PERFORM core.fail_closed('validation_failed','policy key'); END IF;
 PERFORM core.assert_policy_evaluator(p->>'evaluatorKey',(p->>'evaluatorVersion')::integer,p->>'enforcementPoint',p->'parameters');
 IF p->>'policyKey' IN ('invoice.financial_limits.v1','invoice.identity.v1','invoice.match.v1') AND (p->>'evaluatorKey' IS DISTINCT FROM p->>'policyKey' OR p->>'enforcementPoint' IS DISTINCT FROM 'financial.prepare' OR p->'parameters' IS DISTINCT FROM '{}'::jsonb) THEN PERFORM core.fail_closed('invalid_transition','required invoice policy definition'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text||(p->>'policyKey'),149));
 INSERT INTO core.policies(tenant_id,policy_key) VALUES(v_tenant,p->>'policyKey') ON CONFLICT DO NOTHING;
 SELECT policy_id INTO pid FROM core.policies WHERE tenant_id=v_tenant AND policy_key=p->>'policyKey';
 SELECT COALESCE(max(version),0)+1 INTO ver FROM core.policy_versions WHERE tenant_id=v_tenant AND policy_id=pid;
 INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id)
 VALUES(v_tenant,pid,ver,p->>'evaluatorKey',(p->>'evaluatorVersion')::integer,p->>'enforcementPoint',p->'parameters',sha256(convert_to(core.rfc8785_jsonb(p-'installationId'),'UTF8')),v_actor) RETURNING * INTO v;
 result:=jsonb_build_object('policyId',pid,'policyKey',p->>'policyKey','policyVersionId',v.policy_version_id,'version',ver,'evaluatorKey',v.evaluator_key,'evaluatorVersion',v.evaluator_version,'enforcementPoint',v.enforcement_point,'parameters',v.parameters,'contentSha256',encode(v.content_sha256,'hex'));
 PERFORM core.append_event(v_tenant,gen_random_uuid(),'policy.published',result||jsonb_build_object('actorPrincipalId',v_actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'policy.publish',p_key,201,result,'policy',v.policy_version_id); RETURN result;
END; $$;
CREATE FUNCTION core.cmd_bind_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_install uuid:=(p->>'installationId')::uuid; pv core.policy_versions; b core.policy_bindings; result jsonb; v_actor uuid:=core.current_principal_id();
BEGIN
 v_tenant:=core.require_settings_authority(v_install,true);
 result:=core.claim_idempotency(v_tenant,v_actor,'policy.bind',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','policyVersionId','expectedVersion','required','active']);
 IF p->'expectedVersion' IS NULL OR jsonb_typeof(p->'required') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' THEN PERFORM core.fail_closed('validation_failed','binding fields'); END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedVersion',0,2147483646,'expectedVersion');
 SELECT * INTO pv FROM core.policy_versions WHERE tenant_id=v_tenant AND policy_version_id=(p->>'policyVersionId')::uuid;
 IF pv.policy_version_id IS NULL THEN PERFORM core.fail_closed('not_found','policy version'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text||v_install::text||pv.policy_id::text,149));
 SELECT * INTO b FROM core.policy_bindings WHERE tenant_id=v_tenant AND installation_id=v_install AND policy_id=pv.policy_id FOR UPDATE;
 IF COALESCE(b.version,0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','policy binding'); END IF;
 -- Base financial safeguards always remain required and active; changes use their settings parameters.
 IF EXISTS(SELECT 1 FROM core.policies WHERE tenant_id=v_tenant AND policy_id=pv.policy_id AND policy_key IN ('invoice.financial_limits.v1','invoice.identity.v1','invoice.match.v1')) AND ((p->>'required')::boolean IS NOT TRUE OR (p->>'active')::boolean IS NOT TRUE OR pv.evaluator_key IS DISTINCT FROM (SELECT policy_key FROM core.policies WHERE tenant_id=v_tenant AND policy_id=pv.policy_id) OR pv.enforcement_point<>'financial.prepare' OR pv.parameters<>'{}'::jsonb) THEN PERFORM core.fail_closed('invalid_transition','required invoice safeguards'); END IF;
 INSERT INTO core.policy_bindings(tenant_id,installation_id,policy_id,policy_version_id,version,required,active) VALUES(v_tenant,v_install,pv.policy_id,pv.policy_version_id,COALESCE(b.version,0)+1,(p->>'required')::boolean,(p->>'active')::boolean)
 ON CONFLICT(tenant_id,installation_id,policy_id) DO UPDATE SET policy_version_id=EXCLUDED.policy_version_id,version=EXCLUDED.version,required=EXCLUDED.required,active=EXCLUDED.active RETURNING * INTO b;
 INSERT INTO core.policy_binding_versions VALUES(v_tenant,b.binding_id,b.version,b.policy_version_id,b.required,b.active,v_actor,clock_timestamp());
 result:=jsonb_build_object('installationId',v_install,'bindingId',b.binding_id,'policyVersionId',b.policy_version_id,'version',b.version,'required',b.required,'active',b.active);
 PERFORM core.append_event(v_tenant,gen_random_uuid(),'policy.binding.changed',result||jsonb_build_object('actorPrincipalId',v_actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'policy.bind',p_key,200,result,'policy_binding',b.binding_id); RETURN result;
END; $$;
ALTER FUNCTION core.cmd_publish_policy(jsonb,text,bytea) OWNER TO agentdb_owner;
ALTER FUNCTION core.cmd_bind_policy(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_publish_policy(jsonb,text,bytea),core.cmd_bind_policy(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_publish_policy(jsonb,text,bytea),core.cmd_bind_policy(jsonb,text,bytea) TO agentdb_api;
UPDATE core.component_versions SET version='000149__policy_catalog',recorded_at=clock_timestamp() WHERE component='schema';
