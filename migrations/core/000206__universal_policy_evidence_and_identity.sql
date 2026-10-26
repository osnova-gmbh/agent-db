-- Delegations are server-validated grants, not agent-supplied represented-user fields.
CREATE TABLE core.universal_policy_delegations(
 tenant_id uuid NOT NULL,execution_id uuid NOT NULL,represented_user_principal_id uuid NOT NULL REFERENCES core.principals,
 agent_id uuid NOT NULL REFERENCES core.agent_definitions,version bigint NOT NULL CHECK(version>0),
 active boolean NOT NULL,expires_at timestamptz NOT NULL,actor_principal_id uuid NOT NULL REFERENCES core.principals,
 PRIMARY KEY(tenant_id,execution_id),FOREIGN KEY(tenant_id,execution_id) REFERENCES core.executions);
CREATE TABLE core.universal_policy_delegation_versions(
 tenant_id uuid NOT NULL,execution_id uuid NOT NULL,version bigint NOT NULL,payload jsonb NOT NULL,
 actor_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,execution_id,version),FOREIGN KEY(tenant_id,execution_id) REFERENCES core.universal_policy_delegations);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['universal_policy_delegations','universal_policy_delegation_versions'] LOOP
  EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t);EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT ON core.%I TO agentdb_api,agentdb_coordinator',t);PERFORM core.apply_forced_rls(('core.'||t)::regclass);
  EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))',t);
 END LOOP;
END $$;
CREATE TRIGGER universal_policy_delegation_versions_immutable BEFORE UPDATE OR DELETE ON core.universal_policy_delegation_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE TABLE core.universal_policy_targets(
 tenant_id uuid NOT NULL,action_id uuid NOT NULL,operation_key bytea NOT NULL CHECK(octet_length(operation_key)=32),
 target_version text NOT NULL CHECK(length(target_version) BETWEEN 1 AND 128),payload_sha256 bytea NOT NULL CHECK(octet_length(payload_sha256)=32),
 producer_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,action_id),FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions);
ALTER TABLE core.universal_policy_targets OWNER TO agentdb_owner;
REVOKE ALL ON core.universal_policy_targets FROM PUBLIC;
GRANT SELECT ON core.universal_policy_targets TO agentdb_api,agentdb_coordinator;
SELECT core.apply_forced_rls('core.universal_policy_targets');
CREATE POLICY tenant_scope ON core.universal_policy_targets USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER universal_policy_targets_immutable BEFORE UPDATE OR DELETE ON core.universal_policy_targets FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
-- Direct embedding can resolve a principal only while its active installation
-- set is unique. Registration takes the same principal-scoped identity lock.
CREATE FUNCTION core.serialize_universal_agent_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE old_key text;new_key text;identity_key text;
BEGIN
 IF TG_OP<>'INSERT' THEN old_key:=OLD.tenant_id::text||OLD.agent_principal_id::text;END IF;
 IF TG_OP<>'DELETE' THEN new_key:=NEW.tenant_id::text||NEW.agent_principal_id::text;END IF;
 FOR identity_key IN SELECT DISTINCT value FROM unnest(ARRAY[old_key,new_key]) value WHERE value IS NOT NULL ORDER BY value LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(identity_key,205));
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $$;
CREATE TRIGGER universal_agent_identity_registration BEFORE INSERT OR UPDATE OF tenant_id,agent_principal_id,status OR DELETE ON core.agent_installations FOR EACH ROW EXECUTE FUNCTION core.serialize_universal_agent_identity();
CREATE FUNCTION core.universal_policy_trusted_service(tenant uuid,actor uuid,capability text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.principals pr JOIN core.memberships m USING(principal_id)
 WHERE pr.principal_id=actor AND pr.kind='service' AND pr.status='active' AND m.tenant_id=tenant AND m.revoked_at IS NULL
 AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()))
 AND EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=tenant AND g.principal_id=actor AND g.capability=$3 AND g.scope='{}'::jsonb AND g.revoked_at IS NULL);
$$;
CREATE FUNCTION core.cmd_register_universal_policy_target(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id();actor uuid:=core.current_principal_id();a core.actions;t core.universal_policy_targets;op bytea;result jsonb;
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','actionId','businessKey','targetVersion','payloadSha256']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR NOT core.universal_policy_trusted_service(tenant,actor,'universal.policy.target')
 OR p->>'businessKey' IS NULL OR length(p->>'businessKey') NOT BETWEEN 1 AND 256 OR p->>'targetVersion' IS NULL OR length(p->>'targetVersion') NOT BETWEEN 1 AND 128
 THEN PERFORM core.fail_closed('permission_denied','trusted protected target publisher');END IF;
 SELECT * INTO a FROM core.actions WHERE tenant_id=tenant AND action_id=(p->>'actionId')::uuid FOR SHARE;
 IF a.action_id IS NULL OR a.principal_id=actor OR p->>'payloadSha256' IS DISTINCT FROM encode(a.input_sha256,'hex') THEN PERFORM core.fail_closed('validation_failed','authoritative target commitment');END IF;
 op:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array('invoice.approve',p->>'businessKey')),'UTF8'));
 INSERT INTO core.universal_policy_targets(tenant_id,action_id,operation_key,target_version,payload_sha256,producer_principal_id)
 VALUES(tenant,a.action_id,op,p->>'targetVersion',a.input_sha256,actor) ON CONFLICT DO NOTHING;
 SELECT * INTO t FROM core.universal_policy_targets WHERE tenant_id=tenant AND action_id=a.action_id;
 IF t.operation_key<>op OR t.target_version<>p->>'targetVersion' OR t.payload_sha256<>a.input_sha256 THEN PERFORM core.fail_closed('idempotency_conflict','protected target immutable');END IF;
 result:=jsonb_build_object('contractVersion','universal-policy.v1','actionId',a.action_id,'operationKey',encode(op,'hex'),'targetVersion',t.target_version,'payloadSha256',encode(a.input_sha256,'hex'));
 RETURN result;
END $$;

CREATE FUNCTION core.cmd_delegate_universal_policy(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id();actor uuid:=core.current_principal_id();usr uuid;execution uuid;agent uuid;v_run uuid;expires timestamptz;d core.universal_policy_delegations;result jsonb;
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','executionId','representedUserPrincipalId','expiresAt','active','expectedVersion']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR jsonb_typeof(p->'active') IS DISTINCT FROM 'boolean' THEN PERFORM core.fail_closed('validation_failed','delegation contract');END IF;
 usr:=(p->>'representedUserPrincipalId')::uuid;execution:=(p->>'executionId')::uuid;expires:=(p->>'expiresAt')::timestamptz;
 SELECT r.definition_id,r.run_id INTO agent,v_run FROM core.executions e JOIN core.runs r USING(tenant_id,run_id) WHERE e.tenant_id=tenant AND e.execution_id=execution;
 IF agent IS NULL THEN PERFORM core.fail_closed('not_found','delegated execution');END IF;
 IF actor IS DISTINCT FROM usr THEN PERFORM core.universal_policy_publisher('organization');
 ELSE
  PERFORM core.require_run_permission(v_run,'run.grant');
  PERFORM 1 FROM core.run_access_grants WHERE tenant_id=tenant AND run_id=v_run AND principal_id=actor AND revoked_at IS NULL AND 'run.grant'=ANY(permissions) FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','current run delegation controller required');END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM core.memberships m JOIN core.principals pr USING(principal_id)
  WHERE m.tenant_id=tenant AND m.principal_id=usr AND pr.kind='user' AND pr.status='active' AND m.revoked_at IS NULL
  AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()))
 OR expires IS NULL OR expires<=clock_timestamp() OR expires>clock_timestamp()+interval '1 year' THEN PERFORM core.fail_closed('permission_denied','verified user delegation');END IF;
 result:=core.claim_idempotency(tenant,actor,'universal.policy.delegate',p_key,p_hash);IF result IS NOT NULL THEN RETURN result;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text,204));
 SELECT * INTO d FROM core.universal_policy_delegations WHERE tenant_id=tenant AND execution_id=execution FOR UPDATE;
 IF COALESCE(d.version,0) IS DISTINCT FROM (p->>'expectedVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','delegation version');END IF;
 IF d.execution_id IS NOT NULL AND d.represented_user_principal_id<>usr THEN PERFORM core.fail_closed('invalid_transition','delegation user immutable');END IF;
 INSERT INTO core.universal_policy_delegations VALUES(tenant,execution,usr,agent,COALESCE(d.version,0)+1,(p->>'active')::boolean,expires,actor)
 ON CONFLICT(tenant_id,execution_id) DO UPDATE SET version=EXCLUDED.version,active=EXCLUDED.active,expires_at=EXCLUDED.expires_at,actor_principal_id=EXCLUDED.actor_principal_id RETURNING * INTO d;
 result:=jsonb_build_object('contractVersion','universal-policy.v1','executionId',execution,'representedUserPrincipalId',usr,'agentId',agent,'version',d.version,'active',d.active,'expiresAt',d.expires_at);
 INSERT INTO core.universal_policy_delegation_versions VALUES(tenant,execution,d.version,result,actor,clock_timestamp());
 PERFORM core.finish_idempotency(tenant,actor,'universal.policy.delegate',p_key,200,result,'execution',execution);RETURN result;
END $$;

CREATE FUNCTION core.universal_policy_subject(a core.actions) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE install core.agent_installations;usr uuid;kind text;key text;facts jsonb;delegation_version bigint;t core.universal_policy_targets;acting uuid;worker uuid;control core.run_access_grants;matches integer:=0;current_matches integer;
BEGIN
 SELECT p.kind INTO kind FROM core.principals p WHERE principal_id=a.principal_id AND status='active';
 IF kind IS NULL THEN PERFORM core.fail_closed('permission_denied','inactive action principal');END IF;
 SELECT i.* INTO install FROM core.executions e JOIN core.runs r USING(tenant_id,run_id)
 JOIN core.agent_installations i ON i.tenant_id=r.tenant_id AND i.installation_id=r.installation_id
 WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id AND i.status='active' FOR SHARE OF i;
 IF a.execution_id IS NOT NULL THEN
  SELECT w.worker_principal_id INTO worker FROM core.executions e JOIN core.work_attempts w USING(tenant_id,attempt_id) WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id;
  IF install.installation_id IS NULL OR (a.principal_id IS DISTINCT FROM install.agent_principal_id AND a.principal_id IS DISTINCT FROM worker) THEN PERFORM core.fail_closed('permission_denied','verified action execution attribution');END IF;
 END IF;
 IF install.installation_id IS NULL AND kind='agent' THEN
  -- Writers already hold their row locks before their trigger takes this key.
  -- Lock candidates in stable order first, then serialize and recheck phantoms.
  FOR install IN SELECT * FROM core.agent_installations WHERE tenant_id=a.tenant_id AND agent_principal_id=a.principal_id AND status='active' ORDER BY installation_id FOR SHARE LOOP matches:=matches+1;END LOOP;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(a.tenant_id::text||a.principal_id::text,205));
  SELECT count(*) INTO current_matches FROM core.agent_installations WHERE tenant_id=a.tenant_id AND agent_principal_id=a.principal_id AND status='active';
  IF matches<>1 OR current_matches<>1 THEN PERFORM core.fail_closed('permission_denied','unique verified agent installation required');END IF;
 END IF;
 acting:=COALESCE(install.agent_principal_id,a.principal_id);
 PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id)
 WHERE pr.principal_id=acting AND pr.status='active' AND m.tenant_id=a.tenant_id AND m.revoked_at IS NULL
 AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()) FOR SHARE OF pr,m;
 IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','acting principal membership revoked');END IF;
 IF kind='user' THEN usr:=a.principal_id;
 ELSE
  SELECT d.represented_user_principal_id,d.version INTO usr,delegation_version FROM core.universal_policy_delegations d
  JOIN core.memberships m ON m.tenant_id=d.tenant_id AND m.principal_id=d.represented_user_principal_id
  JOIN core.principals pr ON pr.principal_id=m.principal_id
  WHERE d.tenant_id=a.tenant_id AND d.execution_id=a.execution_id AND d.agent_id=install.definition_id
  AND d.active AND d.expires_at>clock_timestamp() AND pr.status='active' AND m.revoked_at IS NULL
  AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()) FOR SHARE OF d,m,pr;
  IF usr IS NULL AND EXISTS(SELECT 1 FROM core.universal_policy_delegations WHERE tenant_id=a.tenant_id AND execution_id=a.execution_id) THEN PERFORM core.fail_closed('permission_denied','represented user delegation unavailable');END IF;
  IF usr IS NOT NULL AND EXISTS(SELECT 1 FROM core.universal_policy_delegations WHERE tenant_id=a.tenant_id AND execution_id=a.execution_id AND actor_principal_id=represented_user_principal_id) THEN
   SELECT g.* INTO control FROM core.run_access_grants g JOIN core.executions e USING(tenant_id,run_id)
   WHERE e.tenant_id=a.tenant_id AND e.execution_id=a.execution_id AND g.principal_id=usr AND g.revoked_at IS NULL AND 'run.grant'=ANY(g.permissions) FOR SHARE OF g;
   IF control.grant_id IS NULL THEN PERFORM core.fail_closed('permission_denied','represented user run controller revoked');END IF;
  END IF;
 END IF;
 SELECT * INTO t FROM core.universal_policy_targets WHERE tenant_id=a.tenant_id AND action_id=a.action_id;
 IF t.action_id IS NOT NULL THEN
  PERFORM 1 FROM core.principals pr JOIN core.memberships m USING(principal_id) JOIN core.capability_grants g USING(tenant_id,principal_id)
  WHERE m.tenant_id=a.tenant_id AND pr.principal_id=t.producer_principal_id AND g.capability='universal.policy.target' AND g.scope='{}'::jsonb FOR SHARE OF pr,m,g;
 END IF;
 key:=COALESCE(encode(t.operation_key,'hex'),encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(a.provider,a.credential_account,a.operation,a.idempotency_key)),'UTF8')),'hex'));
 facts:=jsonb_build_object('actionId',a.action_id,'tenantId',a.tenant_id,'actorPrincipalId',acting,'agentId',install.definition_id,
  'representedUserPrincipalId',usr,'installationId',install.installation_id,'action','invoice.approve','operationKey',key,
  'target',jsonb_build_object('kind','action','id',a.action_id,'version',a.version::text),'payloadSha256',encode(a.input_sha256,'hex'));
 RETURN jsonb_build_object('subject',facts,'trustedTarget',t.action_id IS NOT NULL AND t.payload_sha256=a.input_sha256 AND t.producer_principal_id NOT IN(a.principal_id,acting) AND core.universal_policy_trusted_service(a.tenant_id,t.producer_principal_id,'universal.policy.target'),
  'factsRevision',encode(sha256(convert_to(core.rfc8785_jsonb((facts-'target')||jsonb_build_object('delegationVersion',delegation_version,'controlGrantId',control.grant_id,'controlGrantVersion',control.version,'targetVersion',t.target_version,'proposerPrincipalId',a.principal_id,'inputArtifactId',a.input_artifact_id,'inputAttachments',a.input_attachments)),'UTF8')),'hex'));
END $$;

CREATE FUNCTION core.universal_policy_selection(a core.actions,s jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE(jsonb_agg(jsonb_build_object('bindingId',b.binding_id,'bindingVersion',b.version,'policyId',b.policy_id,
 'policyVersionId',b.policy_version_id,'policyTenantId',b.tenant_id,'scope',b.scope,'evaluatorKey',v.evaluator_key,
 'evaluatorVersion',v.evaluator_version,'criteriaSha256',v.parameters->>'criteriaSha256','parameters',v.parameters,'contentSha256',encode(v.content_sha256,'hex')) ORDER BY b.tenant_id,b.binding_id),'[]'::jsonb)
 FROM core.universal_policy_bindings b JOIN core.policy_versions v USING(tenant_id,policy_version_id)
 WHERE b.active AND v.enforcement_point='invoice.approve' AND
 (b.scope='platform' OR b.tenant_id=a.tenant_id AND (b.scope='organization' OR
 b.agent_id=(s#>>'{subject,agentId}')::uuid AND (b.scope='agent' OR b.scope='agent_user' AND
 (b.represented_user_principal_id=(s#>>'{subject,representedUserPrincipalId}')::uuid OR s#>>'{subject,representedUserPrincipalId}' IS NULL))));
$$;

CREATE FUNCTION core.universal_policy_has_capability(tenant uuid,actor uuid,capability text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.capability_grants g JOIN core.principals pr USING(principal_id)
 WHERE g.tenant_id=tenant AND g.principal_id=actor AND g.capability=$3 AND g.revoked_at IS NULL AND g.scope='{}'::jsonb AND pr.status='active');
$$;

CREATE FUNCTION core.cmd_accept_universal_policy_evidence(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id();actor uuid:=core.current_principal_id();a core.actions;s jsonb;v core.policy_versions;r jsonb;e core.universal_policy_evidence;result jsonb;total numeric;
BEGIN
 PERFORM core.require_scope('tenant');PERFORM core.require_active_tenant(tenant);
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['contractVersion','actionId','policyVersionId','criteriaSha256','modelId','modelVersion','inputSha256','factsRevision','labels','probabilities','confidence','observedAt','expiresAt']);
 IF p->>'contractVersion' IS DISTINCT FROM 'universal-policy.v1' OR NOT core.universal_policy_trusted_service(tenant,actor,'universal.policy.evidence') THEN PERFORM core.fail_closed('permission_denied','trusted classifier producer');END IF;
 SELECT * INTO a FROM core.actions WHERE tenant_id=tenant AND action_id=(p->>'actionId')::uuid FOR SHARE;
 IF a.action_id IS NULL OR a.principal_id=actor THEN PERFORM core.fail_closed('not_found','action');END IF;s:=core.universal_policy_subject(a);
 IF s->>'trustedTarget' IS DISTINCT FROM 'true' THEN PERFORM core.fail_closed('validation_failed','trusted classifier target required');END IF;
 IF s#>>'{subject,actorPrincipalId}'=actor::text THEN PERFORM core.fail_closed('permission_denied','classifier cannot review its own action');END IF;
 SELECT x INTO r FROM jsonb_array_elements(core.universal_policy_selection(a,s)) x WHERE x->>'policyVersionId'=p->>'policyVersionId' AND x->>'evaluatorKey'='semantic.v1' LIMIT 1;
 SELECT * INTO v FROM core.policy_versions WHERE tenant_id=(r->>'policyTenantId')::uuid AND policy_version_id=(p->>'policyVersionId')::uuid;
 IF v.policy_version_id IS NULL OR v.parameters->>'producerPrincipalId' IS DISTINCT FROM actor::text
 OR p->>'inputSha256' IS DISTINCT FROM encode(a.input_sha256,'hex') OR p->>'factsRevision' IS DISTINCT FROM s->>'factsRevision' OR p->>'criteriaSha256' IS DISTINCT FROM v.parameters->>'criteriaSha256'
 OR p->>'modelId' IS DISTINCT FROM v.parameters->>'modelId' OR p->>'modelVersion' IS DISTINCT FROM v.parameters->>'modelVersion'
 OR p->'labels' IS DISTINCT FROM v.parameters->'labels' OR jsonb_typeof(p->'probabilities') IS DISTINCT FROM 'array'
 OR jsonb_array_length(p->'probabilities')<>jsonb_array_length(p->'labels') OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'probabilities') x WHERE jsonb_typeof(x)<>'number' OR (x#>>'{}')::numeric NOT BETWEEN 0 AND 1)
 OR p->'confidence' IS NULL OR (p->'confidence'<>'null' AND (jsonb_typeof(p->'confidence')<>'number' OR (p->>'confidence')::numeric NOT BETWEEN 0 AND 1))
 THEN PERFORM core.fail_closed('validation_failed','classifier evidence commitment');END IF;
 SELECT sum((x#>>'{}')::numeric) INTO total FROM jsonb_array_elements(p->'probabilities') x;
 IF abs(total-1)>jsonb_array_length(p->'labels')*0.001 OR p->>'observedAt' IS NULL OR p->>'expiresAt' IS NULL
 OR (p->>'observedAt')::timestamptz>clock_timestamp() OR (p->>'expiresAt')::timestamptz<=clock_timestamp()
 OR (p->>'expiresAt')::timestamptz>(p->>'observedAt')::timestamptz+(v.parameters->>'maxAgeSeconds')::integer*interval '1 second'
 THEN PERFORM core.fail_closed('validation_failed','classifier evidence validity');END IF;
 result:=core.claim_idempotency(tenant,actor,'universal.policy.evidence',p_key,p_hash);IF result IS NOT NULL THEN RETURN result;END IF;
 INSERT INTO core.universal_policy_evidence(tenant_id,action_id,policy_tenant_id,policy_version_id,producer_principal_id,input_sha256,payload,observed_at,expires_at)
 VALUES(tenant,a.action_id,v.tenant_id,v.policy_version_id,actor,decode(s->>'factsRevision','hex'),p,(p->>'observedAt')::timestamptz,(p->>'expiresAt')::timestamptz) RETURNING * INTO e;
 result:=jsonb_build_object('contractVersion','universal-policy.v1','evidenceId',e.evidence_id,'actionId',a.action_id,'policyVersionId',v.policy_version_id,'observedAt',e.observed_at,'expiresAt',e.expires_at);
 PERFORM core.finish_idempotency(tenant,actor,'universal.policy.evidence',p_key,201,result,'action',a.action_id);RETURN result;
END $$;

DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('cmd_delegate_universal_policy','universal_policy_subject','universal_policy_selection','cmd_accept_universal_policy_evidence','universal_policy_trusted_service','cmd_register_universal_policy_target','universal_policy_has_capability','serialize_universal_agent_identity') LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f);
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION core.cmd_delegate_universal_policy(jsonb,text,bytea),core.cmd_accept_universal_policy_evidence(jsonb,text,bytea),core.cmd_register_universal_policy_target(jsonb,text,bytea) TO agentdb_api;
