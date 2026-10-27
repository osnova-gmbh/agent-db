-- Universal requirements extend the existing immutable catalogue; no business rules are seeded.
INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle)
VALUES('00000000-0000-4000-8000-000000000204','platform-policy-catalogue','Internal platform policy catalogue','active');

CREATE TABLE core.universal_policy_bindings(
 tenant_id uuid NOT NULL REFERENCES core.tenants,binding_id uuid NOT NULL DEFAULT gen_random_uuid(),
 policy_id uuid NOT NULL,policy_version_id uuid NOT NULL,scope text NOT NULL,
 agent_id uuid REFERENCES core.agent_definitions,represented_user_principal_id uuid REFERENCES core.principals,
 version bigint NOT NULL CHECK(version>0),active boolean NOT NULL,
 PRIMARY KEY(tenant_id,binding_id),
 FOREIGN KEY(tenant_id,policy_id) REFERENCES core.policies,
 FOREIGN KEY(tenant_id,policy_version_id) REFERENCES core.policy_versions,
 CHECK(scope IN('platform','organization','agent','agent_user')),
 CHECK((scope='platform')=(tenant_id='00000000-0000-4000-8000-000000000204')),
 CHECK((scope IN('agent','agent_user'))=(agent_id IS NOT NULL)),
 CHECK((scope='agent_user')=(represented_user_principal_id IS NOT NULL)),
 UNIQUE NULLS NOT DISTINCT(tenant_id,scope,agent_id,represented_user_principal_id,policy_id));
CREATE TABLE core.universal_policy_binding_versions(
 tenant_id uuid NOT NULL,binding_id uuid NOT NULL,version bigint NOT NULL,policy_version_id uuid NOT NULL,
 active boolean NOT NULL,actor_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,binding_id,version),FOREIGN KEY(tenant_id,binding_id) REFERENCES core.universal_policy_bindings);
CREATE TABLE core.universal_policy_evidence(
 tenant_id uuid NOT NULL,evidence_id uuid NOT NULL DEFAULT gen_random_uuid(),action_id uuid NOT NULL,
 policy_tenant_id uuid NOT NULL,policy_version_id uuid NOT NULL,producer_principal_id uuid NOT NULL REFERENCES core.principals,
 input_sha256 bytea NOT NULL CHECK(octet_length(input_sha256)=32),payload jsonb NOT NULL,
 observed_at timestamptz NOT NULL,expires_at timestamptz NOT NULL CHECK(expires_at>observed_at),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,evidence_id),
 FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions,
 FOREIGN KEY(policy_tenant_id,policy_version_id) REFERENCES core.policy_versions,
 CHECK(octet_length(payload::text)<=16384));
CREATE TABLE core.universal_policy_decisions(
 tenant_id uuid NOT NULL,decision_id uuid NOT NULL DEFAULT gen_random_uuid(),action_id uuid NOT NULL,
 facts_sha256 bytea NOT NULL CHECK(octet_length(facts_sha256)=32),policy_set_sha256 bytea NOT NULL CHECK(octet_length(policy_set_sha256)=32),
 payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,decision_id),FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions);
CREATE TABLE core.universal_policy_operations(
 tenant_id uuid NOT NULL,operation_id uuid NOT NULL DEFAULT gen_random_uuid(),operation_key bytea NOT NULL CHECK(octet_length(operation_key)=32),
 action_id uuid NOT NULL,payload_sha256 bytea NOT NULL CHECK(octet_length(payload_sha256)=32),
 decision_id uuid NOT NULL,reservation_id uuid NOT NULL DEFAULT gen_random_uuid(),
 status text NOT NULL CHECK(status IN('reserved','completed','unknown','cancelled')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,operation_id),UNIQUE(tenant_id,operation_key),
 FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions,
 FOREIGN KEY(tenant_id,decision_id) REFERENCES core.universal_policy_decisions);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['universal_policy_bindings','universal_policy_binding_versions','universal_policy_evidence','universal_policy_decisions','universal_policy_operations'] LOOP
  EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t);
  EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT ON core.%I TO agentdb_api,agentdb_coordinator',t);
  PERFORM core.apply_forced_rls(('core.'||t)::regclass);
  EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['universal_policy_binding_versions','universal_policy_evidence','universal_policy_decisions'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()',t||'_immutable',t);
 END LOOP;
END $$;

CREATE FUNCTION core.universal_policy_publisher(p_scope text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id();actor uuid:=core.current_principal_id();
BEGIN
 IF p_scope='platform' THEN
  PERFORM core.require_scope('platform');
  IF NOT EXISTS(SELECT 1 FROM core.principals WHERE principal_id=actor AND kind='platform_admin' AND status='active') THEN
   PERFORM core.fail_closed('permission_denied','platform policy publisher'); END IF;
  RETURN '00000000-0000-4000-8000-000000000204'::uuid;
 END IF;
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 IF tenant='00000000-0000-4000-8000-000000000204'::uuid OR NOT EXISTS(
  SELECT 1 FROM core.memberships m JOIN core.principals p USING(principal_id)
  WHERE m.tenant_id=tenant AND m.principal_id=actor AND m.role_name='tenant_admin' AND m.revoked_at IS NULL
  AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()) AND p.status='active') THEN
  PERFORM core.fail_closed('permission_denied','organization policy publisher'); END IF;
 RETURN tenant;
END $$;

CREATE FUNCTION core.assert_universal_policy_parameters(p_key text,p jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR octet_length(p::text)>16384 THEN PERFORM core.fail_closed('validation_failed','policy parameters');END IF;
 IF p_key='deny.v1' THEN PERFORM core.assert_jsonb_exact_keys(p,ARRAY[]::text[]);
 ELSIF p_key='required_capability.v1' THEN
  PERFORM core.assert_jsonb_exact_keys(p,ARRAY['capability']);
  IF p->>'capability' IS NULL OR p->>'capability' !~ '^[a-z][a-z0-9._-]{1,95}$' THEN PERFORM core.fail_closed('validation_failed','registered capability');END IF;
 ELSIF p_key='required_review.v1' THEN
  PERFORM core.assert_jsonb_exact_keys(p,ARRAY['reviewerPrincipalId','deadlineSeconds']);
  PERFORM (p->>'reviewerPrincipalId')::uuid;
  PERFORM core.assert_jsonb_int_range(p->'deadlineSeconds',1,2592000,'deadlineSeconds');
  IF p->>'reviewerPrincipalId' IS NULL OR p->'deadlineSeconds' IS NULL THEN PERFORM core.fail_closed('validation_failed','explicit review configuration');END IF;
 ELSIF p_key='semantic.v1' THEN
  IF p->'outcomes' ? 'review' OR p ? 'reviewerPrincipalId' OR p ? 'deadlineSeconds' THEN
   PERFORM core.assert_jsonb_exact_keys(p,ARRAY['producerPrincipalId','modelId','modelVersion','question','criteriaSha256','labels','outcomes','minimumProbability','maxAgeSeconds','reviewerPrincipalId','deadlineSeconds']);
  ELSE
   PERFORM core.assert_jsonb_exact_keys(p,ARRAY['producerPrincipalId','modelId','modelVersion','question','criteriaSha256','labels','outcomes','minimumProbability','maxAgeSeconds']);
  END IF;
  IF p->>'producerPrincipalId' IS NULL OR p->>'modelId' IS NULL OR p->>'modelVersion' IS NULL OR p->>'question' IS NULL
  OR p->>'criteriaSha256' IS NULL OR p->>'criteriaSha256' !~ '^[0-9a-f]{64}$'
  OR jsonb_typeof(p->'labels') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'outcomes') IS DISTINCT FROM 'array'
  OR jsonb_array_length(p->'labels') NOT BETWEEN 2 AND 32 OR jsonb_array_length(p->'labels')<>jsonb_array_length(p->'outcomes')
  OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(p->'labels') x)<>jsonb_array_length(p->'labels')
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'labels') x WHERE jsonb_typeof(x)<>'string' OR x#>>'{}' !~ '^[a-z][a-z0-9._-]{1,95}$')
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'outcomes') x WHERE x NOT IN('"pass"','"deny"','"review"'))
  OR jsonb_typeof(p->'minimumProbability') IS DISTINCT FROM 'number' OR (p->>'minimumProbability')::numeric NOT BETWEEN 0 AND 1
  THEN PERFORM core.fail_closed('validation_failed','registered semantic criteria'); END IF;
  PERFORM (p->>'producerPrincipalId')::uuid;
  PERFORM core.assert_jsonb_int_range(p->'maxAgeSeconds',1,31536000,'maxAgeSeconds');
  IF p->'maxAgeSeconds' IS NULL THEN PERFORM core.fail_closed('validation_failed','explicit evidence freshness');END IF;
  IF p->'outcomes' ? 'review' OR p ? 'reviewerPrincipalId' OR p ? 'deadlineSeconds' THEN
   PERFORM (p->>'reviewerPrincipalId')::uuid;PERFORM core.assert_jsonb_int_range(p->'deadlineSeconds',1,2592000,'deadlineSeconds');
   IF p->>'reviewerPrincipalId' IS NULL OR p->'deadlineSeconds' IS NULL THEN PERFORM core.fail_closed('validation_failed','semantic review configuration');END IF;
  END IF;
 ELSE PERFORM core.fail_closed('validation_failed','unregistered universal evaluator'); END IF;
END $$;

CREATE FUNCTION core.cmd_publish_universal_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid;actor uuid:=core.current_principal_id();pid uuid;v core.policy_versions;ver bigint;result jsonb;
BEGIN
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','scope','policyKey','evaluatorKey','parameters']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR p->>'scope' NOT IN('platform','organization') OR p->>'scope' IS NULL
 OR p->>'policyKey' IS NULL OR p->>'policyKey' !~ '^[a-z][a-z0-9._-]{1,95}$' THEN PERFORM core.fail_closed('validation_failed','universal policy identity');END IF;
 tenant:=core.universal_policy_publisher(p->>'scope');
 result:=core.claim_idempotency(tenant,actor,'universal.policy.publish',p_key,p_hash);IF result IS NOT NULL THEN RETURN result;END IF;
 PERFORM core.assert_universal_policy_parameters(p->>'evaluatorKey',p->'parameters');
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text,204));
 INSERT INTO core.policies(tenant_id,policy_key) VALUES(tenant,'universal.'||(p->>'policyKey')) ON CONFLICT DO NOTHING;
 SELECT policy_id INTO pid FROM core.policies WHERE tenant_id=tenant AND policy_key='universal.'||(p->>'policyKey');
 SELECT COALESCE(max(version),0)+1 INTO ver FROM core.policy_versions WHERE tenant_id=tenant AND policy_id=pid;
 INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id)
 VALUES(tenant,pid,ver,p->>'evaluatorKey',1,'invoice.approve',p->'parameters',sha256(convert_to(core.rfc8785_jsonb(p),'UTF8')),actor) RETURNING * INTO v;
 result:=jsonb_build_object('contractVersion','universal-policy.v1','policyId',pid,'policyKey',p->>'policyKey','policyVersionId',v.policy_version_id,'version',ver,'evaluatorKey',v.evaluator_key,'contentSha256',encode(v.content_sha256,'hex'));
 PERFORM core.append_event(tenant,gen_random_uuid(),'policy.published',result||jsonb_build_object('actorPrincipalId',actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'universal.policy.publish',p_key,201,result,'policy',v.policy_version_id);RETURN result;
END $$;

CREATE FUNCTION core.cmd_bind_universal_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid;actor uuid:=core.current_principal_id();v core.policy_versions;b core.universal_policy_bindings;result jsonb;aid uuid;uid uuid;
BEGIN
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','scope','policyVersionId','agentId','representedUserPrincipalId','expectedVersion','active']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR p->>'scope' IS NULL OR p->>'scope' NOT IN('platform','organization','agent','agent_user')
 OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' THEN PERFORM core.fail_closed('validation_failed','universal binding');END IF;
 tenant:=core.universal_policy_publisher(p->>'scope');
 result:=core.claim_idempotency(tenant,actor,'universal.policy.bind',p_key,p_hash);IF result IS NOT NULL THEN RETURN result;END IF;
 aid:=(p->>'agentId')::uuid;uid:=(p->>'representedUserPrincipalId')::uuid;
 IF (p->>'scope' IN('agent','agent_user')) IS DISTINCT FROM (aid IS NOT NULL) OR (p->>'scope'='agent_user') IS DISTINCT FROM (uid IS NOT NULL)
 OR aid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM core.agent_installations WHERE tenant_id=tenant AND definition_id=aid AND status='active')
 OR uid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM core.memberships m JOIN core.principals pr USING(principal_id) WHERE m.tenant_id=tenant AND m.principal_id=uid AND m.revoked_at IS NULL AND pr.kind='user' AND pr.status='active')
 THEN PERFORM core.fail_closed('validation_failed','trusted binding subjects');END IF;
 SELECT * INTO v FROM core.policy_versions WHERE tenant_id=tenant AND policy_version_id=(p->>'policyVersionId')::uuid AND enforcement_point='invoice.approve';
 IF v.policy_version_id IS NULL THEN PERFORM core.fail_closed('not_found','universal policy version');END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text,204));
 SELECT * INTO b FROM core.universal_policy_bindings WHERE tenant_id=tenant AND scope=p->>'scope' AND policy_id=v.policy_id AND agent_id IS NOT DISTINCT FROM aid AND represented_user_principal_id IS NOT DISTINCT FROM uid FOR UPDATE;
 PERFORM core.assert_jsonb_int_range(p->'expectedVersion',0,2147483646,'expectedVersion');
 IF COALESCE(b.version,0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','universal binding version');END IF;
 INSERT INTO core.universal_policy_bindings(tenant_id,binding_id,policy_id,policy_version_id,scope,agent_id,represented_user_principal_id,version,active)
 VALUES(tenant,COALESCE(b.binding_id,gen_random_uuid()),v.policy_id,v.policy_version_id,p->>'scope',aid,uid,COALESCE(b.version,0)+1,(p->>'active')::boolean)
 ON CONFLICT(tenant_id,binding_id) DO UPDATE SET policy_version_id=EXCLUDED.policy_version_id,version=EXCLUDED.version,active=EXCLUDED.active RETURNING * INTO b;
 INSERT INTO core.universal_policy_binding_versions(tenant_id,binding_id,version,policy_version_id,active,actor_principal_id) VALUES(tenant,b.binding_id,b.version,b.policy_version_id,b.active,actor);
 result:=jsonb_build_object('contractVersion','universal-policy.v1','bindingId',b.binding_id,'policyVersionId',b.policy_version_id,'version',b.version,'scope',b.scope,'active',b.active);
 PERFORM core.append_event(tenant,gen_random_uuid(),'policy.binding.changed',result||jsonb_build_object('actorPrincipalId',actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(tenant,actor,'universal.policy.bind',p_key,200,result,'policy_binding',b.binding_id);RETURN result;
END $$;

-- The old finite CHECK was replaced by a registered module point contract in migration176.
ALTER TABLE core.policy_versions DROP CONSTRAINT IF EXISTS policy_versions_enforcement_point_check;
DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('universal_policy_publisher','assert_universal_policy_parameters','cmd_publish_universal_policy','cmd_bind_universal_policy') LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f);
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION core.cmd_publish_universal_policy(jsonb,text,bytea),core.cmd_bind_universal_policy(jsonb,text,bytea) TO agentdb_api;
