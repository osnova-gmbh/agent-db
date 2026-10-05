-- Immutable pinned settings and policy sets; active attempts cannot choose their own snapshot.
CREATE TABLE core.governance_snapshots(
 tenant_id uuid NOT NULL,installation_id uuid NOT NULL,snapshot_id uuid NOT NULL DEFAULT gen_random_uuid(),settings_version_id uuid NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=131072),content_sha256 bytea NOT NULL CHECK(octet_length(content_sha256)=32),
 actor_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,snapshot_id),
 FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations,FOREIGN KEY(tenant_id,settings_version_id) REFERENCES core.agent_settings_versions);
CREATE TABLE core.governance_run_snapshots(tenant_id uuid NOT NULL,run_id uuid NOT NULL,snapshot_id uuid NOT NULL,PRIMARY KEY(tenant_id,run_id),FOREIGN KEY(tenant_id,run_id) REFERENCES core.runs,FOREIGN KEY(tenant_id,snapshot_id) REFERENCES core.governance_snapshots);
CREATE TABLE core.policy_evaluations(
 tenant_id uuid NOT NULL,evaluation_id uuid NOT NULL DEFAULT gen_random_uuid(),snapshot_id uuid NOT NULL,run_id uuid NOT NULL,execution_id uuid NOT NULL,
 binding_id uuid NOT NULL,binding_version bigint NOT NULL,policy_version_id uuid NOT NULL,enforcement_point text NOT NULL,input_sha256 bytea NOT NULL CHECK(octet_length(input_sha256)=32),facts_sha256 bytea NOT NULL CHECK(octet_length(facts_sha256)=32),
 input_artifact_id uuid NOT NULL,evidence_artifact_id uuid NOT NULL,evidence_sha256 bytea NOT NULL CHECK(octet_length(evidence_sha256)=32),
 evaluator_key text NOT NULL,evaluator_version integer NOT NULL,outcome text NOT NULL CHECK(outcome IN ('allowed','denied','not_applicable')),reason_code text NOT NULL,
 actor_principal_id uuid NOT NULL REFERENCES core.principals,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,evaluation_id),UNIQUE(tenant_id,snapshot_id,run_id,binding_id,enforcement_point,input_sha256),
 FOREIGN KEY(tenant_id,snapshot_id) REFERENCES core.governance_snapshots,FOREIGN KEY(tenant_id,run_id) REFERENCES core.runs,FOREIGN KEY(tenant_id,execution_id) REFERENCES core.executions,
 FOREIGN KEY(tenant_id,binding_id,binding_version) REFERENCES core.policy_binding_versions,FOREIGN KEY(tenant_id,policy_version_id) REFERENCES core.policy_versions,
 FOREIGN KEY(tenant_id,input_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id),FOREIGN KEY(tenant_id,evidence_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id));
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['governance_snapshots','governance_run_snapshots','policy_evaluations'] LOOP
 EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t); EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC',t); EXECUTE format('GRANT SELECT ON core.%I TO agentdb_api,agentdb_coordinator',t);
 PERFORM core.apply_forced_rls(('core.'||t)::regclass);
 EXECUTE format('CREATE POLICY tenant_scope ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation()',t||'_immutable',t);
 END LOOP; END; $$;
CREATE FUNCTION core.governance_snapshot_json(v core.governance_snapshots) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT v.payload||jsonb_build_object('snapshotId',v.snapshot_id,'contentSha256',encode(v.content_sha256,'hex'),'createdAt',v.created_at); $$;
CREATE FUNCTION core.cmd_create_governance_snapshot(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_actor uuid:=core.current_principal_id(); v core.agent_settings_versions; s core.governance_snapshots; policies jsonb; result jsonb;
BEGIN
 v_tenant:=core.require_settings_authority((p->>'installationId')::uuid);
 result:=core.claim_idempotency(v_tenant,v_actor,'governance.snapshot',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 PERFORM core.assert_jsonb_exact_keys(p,ARRAY['installationId','settingsKey','expectedSettingsVersion']);
 IF p->'expectedSettingsVersion' IS NULL THEN PERFORM core.fail_closed('validation_failed','settings version required'); END IF;
 PERFORM core.assert_jsonb_int_range(p->'expectedSettingsVersion',1,2147483647,'settings version');
 SELECT sv.* INTO v FROM core.agent_settings a JOIN core.agent_settings_versions sv ON sv.tenant_id=a.tenant_id AND sv.settings_version_id=a.settings_version_id WHERE a.tenant_id=v_tenant AND a.installation_id=(p->>'installationId')::uuid AND a.settings_key=p->>'settingsKey' FOR SHARE OF a;
 IF v.settings_version_id IS NULL THEN PERFORM core.fail_closed('not_found','settings'); END IF;
 IF v.version IS DISTINCT FROM (p->>'expectedSettingsVersion')::bigint THEN PERFORM core.fail_closed('version_conflict','settings snapshot'); END IF;
 PERFORM 1 FROM core.policy_bindings WHERE tenant_id=v_tenant AND installation_id=v.installation_id FOR SHARE;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('bindingId',b.binding_id,'bindingVersion',b.version,'policyVersionId',pv.policy_version_id,'policyKey',pol.policy_key,'enforcementPoint',pv.enforcement_point,'evaluatorKey',pv.evaluator_key,'evaluatorVersion',pv.evaluator_version,'parameters',pv.parameters,'required',b.required) ORDER BY pol.policy_key),'[]'::jsonb) INTO policies
 FROM core.policy_bindings b JOIN core.policy_versions pv ON pv.tenant_id=b.tenant_id AND pv.policy_version_id=b.policy_version_id JOIN core.policies pol ON pol.tenant_id=pv.tenant_id AND pol.policy_id=pv.policy_id WHERE b.tenant_id=v_tenant AND b.installation_id=v.installation_id AND b.active;
 IF jsonb_array_length(policies)>64 THEN PERFORM core.fail_closed('validation_failed','policy binding limit'); END IF;
 result:=jsonb_build_object('settings',core.agent_settings_version_json(v),'policies',policies);
 INSERT INTO core.governance_snapshots(tenant_id,installation_id,settings_version_id,payload,content_sha256,actor_principal_id) VALUES(v_tenant,v.installation_id,v.settings_version_id,result,sha256(convert_to(core.rfc8785_jsonb(result),'UTF8')),v_actor) RETURNING * INTO s;
 result:=core.governance_snapshot_json(s);
 PERFORM core.append_event(v_tenant,gen_random_uuid(),'governance.snapshot.created',jsonb_build_object('snapshotId',s.snapshot_id,'installationId',s.installation_id,'settingsVersionId',s.settings_version_id,'contentSha256',encode(s.content_sha256,'hex'),'actorPrincipalId',v_actor),NULL,NULL,NULL,p_key,NULL,NULL);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'governance.snapshot',p_key,201,result,'governance_snapshot',s.snapshot_id); RETURN result;
END; $$;
CREATE FUNCTION core.get_governance_snapshot(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots;
BEGIN SELECT * INTO s FROM core.governance_snapshots WHERE tenant_id=core.current_tenant_id() AND snapshot_id=(p->>'snapshotId')::uuid;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','governance snapshot'); END IF;
 PERFORM core.require_settings_authority(s.installation_id); RETURN core.governance_snapshot_json(s);
END; $$;
CREATE FUNCTION core.governance_active_execution(p_execution uuid,p_generation integer) RETURNS core.executions LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.executions; a core.work_attempts;
BEGIN
 PERFORM core.require_scope('worker'); SELECT * INTO e FROM core.executions WHERE execution_id=p_execution;
 IF e.execution_id IS NULL OR e.lifecycle IS DISTINCT FROM 'running' OR NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND attempt_id=e.attempt_id) THEN PERFORM core.fail_closed('stale_attempt','governance execution'); END IF;
 a:=core.require_current_attempt(e.attempt_id,p_generation); RETURN e;
END; $$;
CREATE FUNCTION core.get_worker_governance_snapshot(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a core.work_attempts; s core.governance_snapshots; run uuid;
BEGIN
 PERFORM core.require_scope('worker'); SELECT * INTO a FROM core.work_attempts WHERE attempt_id=(p->>'attemptId')::uuid;
 IF a.attempt_id IS NULL OR NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND attempt_id=a.attempt_id) THEN PERFORM core.fail_closed('stale_attempt','governance attempt'); END IF;
 a:=core.require_current_attempt(a.attempt_id,a.generation);
 SELECT run_id INTO run FROM core.work_items WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id;
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap ON snap.tenant_id=b.tenant_id AND snap.snapshot_id=b.snapshot_id WHERE b.tenant_id=a.tenant_id AND b.run_id=run;
 IF s.snapshot_id IS NULL THEN PERFORM core.fail_closed('not_found','governance snapshot'); END IF; RETURN core.governance_snapshot_json(s);
END; $$;
CREATE FUNCTION core.get_action_governance_snapshot(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots; v_tenant uuid;
BEGIN
 v_tenant:=core.require_action_approver();
 IF NOT EXISTS(SELECT 1 FROM core.actions WHERE tenant_id=v_tenant AND action_id=(p->>'actionId')::uuid) THEN PERFORM core.fail_closed('not_found','action'); END IF;
 SELECT snap.* INTO s FROM core.actions ac JOIN core.executions e ON e.tenant_id=ac.tenant_id AND e.execution_id=ac.execution_id JOIN core.governance_run_snapshots b ON b.tenant_id=e.tenant_id AND b.run_id=e.run_id JOIN core.governance_snapshots snap ON snap.tenant_id=b.tenant_id AND snap.snapshot_id=b.snapshot_id WHERE ac.tenant_id=v_tenant AND ac.action_id=(p->>'actionId')::uuid;
 IF s.snapshot_id IS NULL THEN RETURN jsonb_build_object('governed',false); END IF; RETURN core.governance_snapshot_json(s)||jsonb_build_object('governed',true);
END; $$;
ALTER FUNCTION core.governance_snapshot_json(core.governance_snapshots) OWNER TO agentdb_owner;
ALTER FUNCTION core.governance_active_execution(uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.governance_snapshot_json(core.governance_snapshots),core.governance_active_execution(uuid,integer) FROM PUBLIC,agentdb_api,agentdb_coordinator;
ALTER FUNCTION core.cmd_create_governance_snapshot(jsonb,text,bytea) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_governance_snapshot(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_worker_governance_snapshot(jsonb) OWNER TO agentdb_owner;
ALTER FUNCTION core.get_action_governance_snapshot(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_governance_snapshot(jsonb,text,bytea),core.get_governance_snapshot(jsonb),core.get_worker_governance_snapshot(jsonb),core.get_action_governance_snapshot(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_governance_snapshot(jsonb,text,bytea),core.get_governance_snapshot(jsonb),core.get_worker_governance_snapshot(jsonb),core.get_action_governance_snapshot(jsonb) TO agentdb_api;
UPDATE core.component_versions SET version='000150__governance_snapshots',recorded_at=clock_timestamp() WHERE component='schema';
