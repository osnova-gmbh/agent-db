-- Private transaction-scoped admission authority cannot be forged by a session GUC.
CREATE TABLE core.governance_admission_authorities(backend_pid integer NOT NULL,xact_id xid8 NOT NULL,tenant_id uuid NOT NULL,source_artifact_id uuid NOT NULL,snapshot_id uuid NOT NULL,PRIMARY KEY(backend_pid,xact_id,tenant_id,source_artifact_id));
ALTER TABLE core.governance_admission_authorities OWNER TO agentdb_owner;
REVOKE ALL ON core.governance_admission_authorities FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.guard_governed_processing_admission() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_install uuid; s core.governance_snapshots; authority core.governance_admission_authorities;
BEGIN
 SELECT installation_id INTO v_install FROM core.runs WHERE tenant_id=NEW.tenant_id AND run_id=NEW.run_id;
 IF NOT EXISTS(SELECT 1 FROM core.agent_settings WHERE tenant_id=NEW.tenant_id AND installation_id=v_install) THEN RETURN NEW; END IF;
 SELECT * INTO authority FROM core.governance_admission_authorities WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND tenant_id=NEW.tenant_id AND source_artifact_id=NEW.source_artifact_id;
 SELECT * INTO s FROM core.governance_snapshots WHERE tenant_id=NEW.tenant_id AND snapshot_id=authority.snapshot_id AND installation_id=v_install;
 IF s.snapshot_id IS NULL OR NEW.configuration_sha256 IS DISTINCT FROM decode(s.payload#>>'{settings,contentSha256}','hex') THEN PERFORM core.fail_closed('validation_failed','governed admission requires pinned settings'); END IF;
 INSERT INTO core.governance_run_snapshots VALUES(NEW.tenant_id,NEW.run_id,s.snapshot_id);
 PERFORM core.append_event(NEW.tenant_id,gen_random_uuid(),'governance.run.bound',jsonb_build_object('snapshotId',s.snapshot_id,'runId',NEW.run_id,'installationId',v_install,'settingsVersionId',s.settings_version_id),NEW.run_id,'subject',NULL,NULL,NULL,NULL);
 RETURN NEW;
END; $$;
ALTER FUNCTION core.guard_governed_processing_admission() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_governed_processing_admission() FROM PUBLIC;
CREATE TRIGGER processing_governance_admission BEFORE INSERT ON core.processing_items FOR EACH ROW EXECUTE FUNCTION core.guard_governed_processing_admission();
CREATE FUNCTION core.cmd_admit_governed_processing_intake(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots; result jsonb; v_tenant uuid:=core.current_tenant_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 SELECT * INTO s FROM core.governance_snapshots WHERE tenant_id=v_tenant AND snapshot_id=(p->>'governanceSnapshotId')::uuid AND installation_id=(p->>'installationId')::uuid;
 IF s.snapshot_id IS NULL OR s.payload#>>'{settings,values,discovery,namespace}' IS DISTINCT FROM p->>'namespace' OR s.payload#>>'{settings,contentSha256}' IS DISTINCT FROM p->>'configurationSha256' THEN PERFORM core.fail_closed('validation_failed','admission snapshot identity'); END IF;
 PERFORM core.require_settings_authority(s.installation_id);
 INSERT INTO core.governance_admission_authorities VALUES(pg_backend_pid(),pg_current_xact_id(),v_tenant,(p->>'sourceArtifactId')::uuid,s.snapshot_id);
 result:=core.cmd_admit_processing_intake(p-'governanceSnapshotId',p_key,p_hash);
 DELETE FROM core.governance_admission_authorities WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id() AND tenant_id=v_tenant AND source_artifact_id=(p->>'sourceArtifactId')::uuid;
 IF NOT EXISTS(SELECT 1 FROM core.governance_run_snapshots WHERE tenant_id=v_tenant AND run_id=(result->>'runId')::uuid AND snapshot_id=s.snapshot_id) THEN PERFORM core.fail_closed('idempotency_conflict','processing snapshot immutable'); END IF;
 RETURN result||jsonb_build_object('governanceSnapshotId',s.snapshot_id);
END; $$;
ALTER FUNCTION core.cmd_admit_governed_processing_intake(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_admit_governed_processing_intake(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_admit_governed_processing_intake(jsonb,text,bytea) TO agentdb_api,agentdb_queue_api;

-- Lookup/get/replay expose only the canonical binding, never a caller snapshot.
ALTER FUNCTION core.processing_item_json(core.processing_items) RENAME TO processing_item_json_without_governance;
CREATE FUNCTION core.processing_item_json(v core.processing_items) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT core.processing_item_json_without_governance(v)||jsonb_strip_nulls(jsonb_build_object(
   'governanceSnapshotId',(SELECT snapshot_id FROM core.governance_run_snapshots WHERE tenant_id=v.tenant_id AND run_id=v.run_id),
   'inputArtifactId',(SELECT r.input_artifact_id FROM core.runs r
     JOIN core.case_intakes i ON i.tenant_id=r.tenant_id AND i.intake_id=v.intake_id
       AND i.triage_run_id=r.run_id AND i.artifact_id=r.input_artifact_id
     WHERE r.tenant_id=v.tenant_id AND r.run_id=v.run_id)));
$$;
ALTER FUNCTION core.processing_item_json(core.processing_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_item_json(core.processing_items),core.processing_item_json_without_governance(core.processing_items) FROM PUBLIC;

CREATE TABLE core.governance_action_preparations(
 tenant_id uuid NOT NULL,action_id uuid NOT NULL,snapshot_id uuid NOT NULL,run_id uuid NOT NULL,input_sha256 bytea NOT NULL CHECK(octet_length(input_sha256)=32),facts_sha256 bytea NOT NULL CHECK(octet_length(facts_sha256)=32),evidence_artifact_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,action_id),FOREIGN KEY(tenant_id,action_id) REFERENCES core.actions DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(tenant_id,snapshot_id) REFERENCES core.governance_snapshots,FOREIGN KEY(tenant_id,run_id) REFERENCES core.runs,FOREIGN KEY(tenant_id,evidence_artifact_id) REFERENCES core.artifacts(tenant_id,artifact_id));
ALTER TABLE core.governance_action_preparations OWNER TO agentdb_owner;
REVOKE ALL ON core.governance_action_preparations FROM PUBLIC;
GRANT SELECT ON core.governance_action_preparations TO agentdb_api,agentdb_coordinator;
SELECT core.apply_forced_rls('core.governance_action_preparations');
CREATE POLICY tenant_scope ON core.governance_action_preparations USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER governance_action_preparations_immutable BEFORE UPDATE OR DELETE ON core.governance_action_preparations FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE FUNCTION core.guard_governed_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_install uuid; v_run uuid; prepared core.governance_action_preparations; coverage jsonb;
BEGIN
 IF NEW.provider<>'lexware' OR NEW.operation NOT IN ('voucher_ingestion','voucher_assignment') THEN RETURN NEW; END IF;
 SELECT r.installation_id,e.run_id INTO v_install,v_run FROM core.executions e JOIN core.runs r ON r.tenant_id=e.tenant_id AND r.run_id=e.run_id WHERE e.tenant_id=NEW.tenant_id AND e.execution_id=NEW.execution_id;
 IF v_install IS NULL THEN SELECT installation_id INTO v_install FROM core.agent_installations WHERE tenant_id=NEW.tenant_id AND agent_principal_id=NEW.principal_id AND status='active'; END IF;
 IF NOT EXISTS(SELECT 1 FROM core.agent_settings WHERE tenant_id=NEW.tenant_id AND installation_id=v_install) THEN
  -- Unattributed tenant financial writes cannot bypass a governed invoice installation.
  IF v_install IS NULL AND EXISTS(SELECT 1 FROM core.agent_settings WHERE tenant_id=NEW.tenant_id) THEN PERFORM core.fail_closed('permission_denied','governed action execution required'); END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO prepared FROM core.governance_action_preparations WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id AND run_id=v_run AND input_sha256=NEW.input_sha256;
 IF prepared.action_id IS NULL THEN PERFORM core.fail_closed('permission_denied','governed action preparation required'); END IF;
 coverage:=core.inspect_governance_coverage(NEW.tenant_id,v_run,'financial.prepare',encode(NEW.input_sha256,'hex'));
 IF coverage->>'allowed' IS DISTINCT FROM 'true' OR coverage->>'snapshotId' IS DISTINCT FROM prepared.snapshot_id::text THEN PERFORM core.fail_closed('permission_denied','incomplete financial policy coverage'); END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION core.guard_governed_action() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_governed_action() FROM PUBLIC;
CREATE TRIGGER action_governance_preparation BEFORE INSERT ON core.actions FOR EACH ROW EXECUTE FUNCTION core.guard_governed_action();
CREATE TRIGGER action_governance_transition BEFORE UPDATE OF lifecycle ON core.actions FOR EACH ROW WHEN(NEW.lifecycle IN ('prepared','approved','dispatching')) EXECUTE FUNCTION core.guard_governed_action();
CREATE FUNCTION core.cmd_prepare_governed_action(p jsonb,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e core.executions; s core.governance_snapshots; coverage jsonb; result jsonb; id uuid:=gen_random_uuid(); prep core.governance_action_preparations; stage text; expected_refs jsonb; material jsonb;
BEGIN
 e:=core.governance_active_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
 SELECT snap.* INTO s FROM core.governance_run_snapshots b JOIN core.governance_snapshots snap ON snap.tenant_id=b.tenant_id AND snap.snapshot_id=b.snapshot_id WHERE b.tenant_id=e.tenant_id AND b.run_id=e.run_id;
 IF s.snapshot_id IS NULL OR s.snapshot_id::text IS DISTINCT FROM p->>'governanceSnapshotId' OR p->>'provider' IS DISTINCT FROM 'lexware' OR p->>'operation' NOT IN ('voucher_ingestion','voucher_assignment') OR p->'governanceFacts'->>'operation' IS DISTINCT FROM p->>'operation' OR p->'governanceFacts'->>'credential_account' IS DISTINCT FROM p->>'credentialAccount' THEN PERFORM core.fail_closed('validation_failed','governed action identity'); END IF;
 PERFORM core.assert_governance_material(e.execution_id,(p->>'generation')::integer,'financial.prepare',(p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'governanceFacts',p->>'manifestJson',p->>'evidenceJson');
 material:=(p->>'manifestJson')::jsonb;
 SELECT jsonb_agg(value ORDER BY value->>'artifactId') INTO expected_refs FROM jsonb_array_elements(jsonb_build_array(material->'source',material->'extraction',material->'processing_result'));
 IF p->'inputAttachments' IS DISTINCT FROM expected_refs THEN PERFORM core.fail_closed('validation_failed','action attachments disagree with manifest'); END IF;
 FOREACH stage IN ARRAY ARRAY['intake.classify','invoice.match'] LOOP
  coverage:=core.inspect_governance_coverage(e.tenant_id,e.run_id,stage,p->>'evidenceSha256');
  IF coverage->>'allowed' IS DISTINCT FROM 'true' THEN PERFORM core.fail_closed('permission_denied','earlier policy coverage missing or denied'); END IF;
 END LOOP;
 PERFORM core.evaluate_execution_policies(e.execution_id,(p->>'generation')::integer,'financial.prepare',(p->>'inputArtifactId')::uuid,p->>'inputSha256',(p->>'evidenceArtifactId')::uuid,p->>'evidenceSha256',p->'governanceFacts');
 coverage:=core.inspect_governance_coverage(e.tenant_id,e.run_id,'financial.prepare',p->>'inputSha256');
 IF coverage->>'allowed' IS DISTINCT FROM 'true' THEN PERFORM core.fail_closed('permission_denied','financial policy denied or incomplete'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.tenant_id::text||(p->>'provider')||(p->>'credentialAccount')||(p->>'operation')||(p->>'actionKey'),1));
 SELECT action_id INTO id FROM core.actions WHERE tenant_id=e.tenant_id AND provider=p->>'provider' AND credential_account=p->>'credentialAccount' AND operation=p->>'operation' AND idempotency_key=p->>'actionKey';
 id:=COALESCE(id,gen_random_uuid());
 INSERT INTO core.governance_action_preparations VALUES(e.tenant_id,id,s.snapshot_id,e.run_id,core.require_sha256(p->>'inputSha256'),sha256(convert_to(core.rfc8785_jsonb(p->'governanceFacts'),'UTF8')),(p->>'evidenceArtifactId')::uuid) ON CONFLICT DO NOTHING;
 SELECT * INTO prep FROM core.governance_action_preparations WHERE tenant_id=e.tenant_id AND action_id=id;
 IF prep.snapshot_id IS DISTINCT FROM s.snapshot_id OR prep.run_id IS DISTINCT FROM e.run_id OR prep.input_sha256 IS DISTINCT FROM core.require_sha256(p->>'inputSha256') OR prep.facts_sha256 IS DISTINCT FROM sha256(convert_to(core.rfc8785_jsonb(p->'governanceFacts'),'UTF8')) THEN PERFORM core.fail_closed('idempotency_conflict','action governance immutable'); END IF;
 result:=core.cmd_prepare_action(id,p->>'provider',p->>'credentialAccount',p->>'operation',p->>'actionKey',p->>'inputSha256',(p->>'caseId')::uuid,e.execution_id,(p->>'compensatesActionId')::uuid,(p->>'generation')::integer,p_key,p_hash,(p->>'inputArtifactId')::uuid,p->'inputAttachments');
 RETURN result||jsonb_build_object('governanceSnapshotId',s.snapshot_id);
END; $$;
ALTER FUNCTION core.cmd_prepare_governed_action(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_governed_action(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_governed_action(jsonb,text,bytea) TO agentdb_api;
UPDATE core.component_versions SET version='000152__governed_processing_and_actions',recorded_at=clock_timestamp() WHERE component='schema';
