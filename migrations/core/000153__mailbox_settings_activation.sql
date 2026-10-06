-- A boundary change advances scan generation without changing source or dedup identity.
ALTER TABLE core.mailbox_queue_sources ADD COLUMN poll_interval_seconds integer NOT NULL DEFAULT 300 CHECK(poll_interval_seconds BETWEEN 60 AND 86400);
ALTER TABLE core.mailbox_queue_sources ADD COLUMN scan_generation bigint NOT NULL DEFAULT 1 CHECK(scan_generation BETWEEN 1 AND 2147483647);
CREATE FUNCTION core.activate_mailbox_settings() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions; prev core.agent_settings_versions; mailbox core.mailbox_queue_sources; digest text; boundary_changed boolean; old_state jsonb;
BEGIN
 SELECT * INTO v FROM core.agent_settings_versions WHERE tenant_id=NEW.tenant_id AND settings_version_id=NEW.settings_version_id;
 IF v.schema_key<>'invoice.processor.v1' THEN RETURN NEW; END IF;
 digest:='gmail:'||encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(NEW.tenant_id::text,v.values#>>'{discovery,connection_id}',v.values#>>'{discovery,mailbox}')),'UTF8')),'hex');
 SELECT * INTO mailbox FROM core.mailbox_queue_sources WHERE tenant_id=NEW.tenant_id AND source=digest AND namespace=v.values#>>'{discovery,namespace}' FOR UPDATE;
 IF mailbox.source_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN SELECT * INTO prev FROM core.agent_settings_versions WHERE tenant_id=OLD.tenant_id AND settings_version_id=OLD.settings_version_id; END IF;
 SELECT state INTO old_state FROM core.discovery_checkpoints WHERE tenant_id=NEW.tenant_id AND namespace=mailbox.namespace AND checkpoint_key='mailbox-start:'||mailbox.checkpoint_key;
 boundary_changed:=COALESCE(prev.values#>'{discovery,start_after_epoch_seconds}',old_state->'start_after_epoch_seconds') IS DISTINCT FROM v.values#>'{discovery,start_after_epoch_seconds}';
 IF boundary_changed AND (EXISTS(SELECT 1 FROM core.mailbox_delivery_claims c JOIN pgboss.job j ON j.id=c.job_id WHERE c.tenant_id=NEW.tenant_id AND c.source_id=mailbox.source_id AND c.kind='scan' AND j.state='active') OR EXISTS(SELECT 1 FROM core.discovery_checkpoints c WHERE c.tenant_id=NEW.tenant_id AND c.namespace=mailbox.namespace AND c.checkpoint_key=mailbox.checkpoint_key AND c.state->'source_artifact' IS NOT NULL AND c.state->'source_artifact'<>'null'::jsonb)) THEN PERFORM core.fail_closed('invalid_transition','mailbox boundary scan must drain'); END IF;
 UPDATE core.mailbox_queue_sources SET poll_interval_seconds=(v.values#>>'{discovery,poll_interval_seconds}')::integer,scan_generation=(v.values#>>'{discovery,scan_generation}')::bigint WHERE tenant_id=mailbox.tenant_id AND source_id=mailbox.source_id;
 IF boundary_changed THEN
  UPDATE core.discovery_checkpoints SET version=version+1,state=jsonb_build_object('pending_messages','[]'::jsonb,'next_page_token',NULL,'message_metadata',NULL,'pending_attachments','[]'::jsonb,'source_artifact',NULL,'last_error',NULL,'failure_count',0) WHERE tenant_id=mailbox.tenant_id AND namespace=mailbox.namespace AND checkpoint_key=mailbox.checkpoint_key;
 END IF;
 IF v.values#>'{discovery,intake_policy}'<>'null'::jsonb THEN
  INSERT INTO core.discovery_checkpoints(tenant_id,namespace,checkpoint_key,version,state) VALUES(mailbox.tenant_id,mailbox.namespace,'mailbox-start:'||mailbox.checkpoint_key,1,jsonb_build_object('source',digest,'checkpoint_key',mailbox.checkpoint_key,'start_after_epoch_seconds',v.values#>'{discovery,start_after_epoch_seconds}'))
  ON CONFLICT(tenant_id,namespace,checkpoint_key) DO UPDATE SET version=core.discovery_checkpoints.version+1,state=EXCLUDED.state WHERE core.discovery_checkpoints.state IS DISTINCT FROM EXCLUDED.state;
 END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION core.activate_mailbox_settings() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.activate_mailbox_settings() FROM PUBLIC;
CREATE TRIGGER agent_settings_mailbox_activation BEFORE INSERT OR UPDATE ON core.agent_settings FOR EACH ROW EXECUTE FUNCTION core.activate_mailbox_settings();
CREATE FUNCTION core.registered_mailbox_settings() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions;
BEGIN
 SELECT sv.* INTO v FROM core.agent_settings st JOIN core.agent_settings_versions sv ON sv.tenant_id=st.tenant_id AND sv.settings_version_id=st.settings_version_id
 WHERE st.tenant_id=NEW.tenant_id AND sv.schema_key='invoice.processor.v1' AND sv.values#>>'{discovery,namespace}'=NEW.namespace AND
 'gmail:'||encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(NEW.tenant_id::text,sv.values#>>'{discovery,connection_id}',sv.values#>>'{discovery,mailbox}')),'UTF8')),'hex')=NEW.source;
 IF v.settings_version_id IS NOT NULL THEN NEW.poll_interval_seconds:=(v.values#>>'{discovery,poll_interval_seconds}')::integer; NEW.scan_generation:=(v.values#>>'{discovery,scan_generation}')::bigint; END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION core.registered_mailbox_settings() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.registered_mailbox_settings() FROM PUBLIC;
CREATE TRIGGER mailbox_registered_settings BEFORE INSERT ON core.mailbox_queue_sources FOR EACH ROW EXECUTE FUNCTION core.registered_mailbox_settings();
CREATE OR REPLACE FUNCTION core.get_action_governance_snapshot(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.governance_snapshots; v_tenant uuid; ac core.actions; v_install uuid;
BEGIN
 v_tenant:=core.require_action_approver(); SELECT * INTO ac FROM core.actions WHERE tenant_id=v_tenant AND action_id=(p->>'actionId')::uuid;
 IF ac.action_id IS NULL THEN PERFORM core.fail_closed('not_found','action'); END IF;
 SELECT snap.* INTO s FROM core.executions e JOIN core.governance_run_snapshots b ON b.tenant_id=e.tenant_id AND b.run_id=e.run_id JOIN core.governance_snapshots snap ON snap.tenant_id=b.tenant_id AND snap.snapshot_id=b.snapshot_id WHERE e.tenant_id=v_tenant AND e.execution_id=ac.execution_id;
 IF s.snapshot_id IS NOT NULL THEN RETURN core.governance_snapshot_json(s)||jsonb_build_object('governed',true); END IF;
 SELECT r.installation_id INTO v_install FROM core.executions e JOIN core.runs r ON r.tenant_id=e.tenant_id AND r.run_id=e.run_id WHERE e.tenant_id=v_tenant AND e.execution_id=ac.execution_id;
 IF EXISTS(SELECT 1 FROM core.agent_settings WHERE tenant_id=v_tenant AND installation_id=v_install) THEN PERFORM core.fail_closed('validation_failed','governed action snapshot missing'); END IF;
 RETURN jsonb_build_object('governed',false);
END; $$;
UPDATE core.component_versions SET version='000153__mailbox_settings_activation',recorded_at=clock_timestamp() WHERE component='schema';
