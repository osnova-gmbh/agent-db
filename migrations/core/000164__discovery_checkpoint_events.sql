-- Event identity and history for checkpoint-backed discovery/triage/corrections.
INSERT INTO core.object_types(type_key,display_name)
VALUES('discovery_checkpoint','Discovery checkpoint'),('mailbox_source','Mailbox source') ON CONFLICT DO NOTHING;
INSERT INTO core.object_type_versions(type_key,type_version,contract)
SELECT type_key,1,jsonb_build_object('version',1,'typeKey',type_key) FROM core.object_types
WHERE type_key IN ('discovery_checkpoint','mailbox_source') ON CONFLICT DO NOTHING;
INSERT INTO core.event_types(type_key,display_name) VALUES
  ('discovery.checkpoint_changed','Discovery checkpoint changed'),
  ('discovery.classification_recorded','Mailbox classification recorded'),
  ('discovery.rules_corrected','Mailbox rules corrected'),
  ('discovery.boundary_recorded','Mailbox boundary recorded'),
  ('mailbox.registered','Mailbox source registered'),
  ('mailbox.scan_claimed','Mailbox scan claimed'),
  ('mailbox.attachment_claimed','Mailbox attachment claimed'),
  ('mailbox.scan_failed','Mailbox scan failed'),
  ('mailbox.attachment_failed','Mailbox attachment failed'),
  ('mailbox.scan_settled','Mailbox scan settled'),
  ('mailbox.attachment_settled','Mailbox attachment settled') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
SELECT type_key,1,jsonb_build_object('version',1,'typeKey',type_key) FROM core.event_types
WHERE type_key IN ('discovery.checkpoint_changed','discovery.classification_recorded',
  'discovery.rules_corrected','discovery.boundary_recorded','mailbox.registered',
  'mailbox.scan_claimed','mailbox.attachment_claimed','mailbox.scan_failed','mailbox.attachment_failed',
  'mailbox.scan_settled','mailbox.attachment_settled')
ON CONFLICT DO NOTHING;

CREATE FUNCTION core.append_discovery_event(p_tenant uuid,p_subject uuid,p_subject_type text,
  p_type text,p_payload jsonb,p_key text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_workspace uuid; v_audit uuid; v_stream_key text;
BEGIN
  IF p_subject_type NOT IN ('discovery_checkpoint','mailbox_source') THEN
    PERFORM core.fail_closed('validation_failed','discovery subject type'); END IF;
  SELECT workspace_id INTO v_workspace FROM core.workspaces
    WHERE tenant_id=p_tenant AND is_default AND lifecycle='active';
  IF v_workspace IS NULL THEN PERFORM core.fail_closed('invalid_transition','default workspace missing'); END IF;
  PERFORM core.register_resource_object(p_tenant,p_subject,p_subject_type,1,v_workspace);
  v_stream_key:=p_subject_type||':'||p_subject::text;
  INSERT INTO core.event_streams(tenant_id,stream_id,stream_key,current_position,current_hash)
    VALUES(p_tenant,p_subject,v_stream_key,0,decode(repeat('00',32),'hex')) ON CONFLICT(stream_id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM core.event_streams WHERE tenant_id=p_tenant AND stream_id=p_subject AND stream_key=v_stream_key) THEN
    PERFORM core.fail_closed('validation_failed','discovery stream conflict'); END IF;
  v_audit:=core.tenant_audit_stream_id(p_tenant);
  PERFORM core.append_event_attributed(p_tenant,gen_random_uuid(),p_type,1,p_payload,
    jsonb_build_array(jsonb_build_object('objectId',p_subject,'roleName','subject')),
    jsonb_build_array(jsonb_build_object('streamId',v_audit,'streamKey','tenant-audit'),
      jsonb_build_object('streamId',p_subject,'streamKey',v_stream_key)),
    'internal',1,1,1,NULL,p_key,NULL,NULL,NULL);
END; $$;
ALTER FUNCTION core.append_discovery_event(uuid,uuid,text,text,jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_discovery_event(uuid,uuid,text,text,jsonb,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE FUNCTION core.capture_discovery_checkpoint_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_subject uuid; v_payload jsonb; v_type text; v_decision jsonb; v_code text; v_digest text;
  v_target jsonb; v_source uuid; v_job uuid; v_retry integer; v_kind text;
BEGIN
  v_digest:=encode(sha256(convert_to(core.rfc8785_jsonb(
    jsonb_build_array(NEW.tenant_id::text,NEW.namespace,NEW.checkpoint_key)),'UTF8')),'hex');
  v_subject:=substr(v_digest,1,32)::uuid;
  v_payload:=jsonb_build_object('checkpointId',v_subject,'version',NEW.version,
    'previousVersion',CASE WHEN TG_OP='INSERT' THEN 0 ELSE OLD.version END,
    'stateSha256',encode(sha256(convert_to(core.rfc8785_jsonb(NEW.state),'UTF8')),'hex'));
  v_type:='discovery.checkpoint_changed';
  IF NEW.checkpoint_key LIKE 'mailbox-failure:%' THEN
    -- Observing a provider failure cannot settle delivery or move the scan cursor.
    -- The scanner must still own this exact registered, active queue generation.
    IF jsonb_typeof(NEW.state) IS DISTINCT FROM 'object'
      OR (SELECT count(*) FROM jsonb_object_keys(NEW.state))<>6
      OR NOT NEW.state ?& ARRAY['sourceId','jobId','deliveryGeneration','kind','failureCode','retryable']
      OR COALESCE(NEW.state->>'sourceId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR COALESCE(NEW.state->>'jobId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR jsonb_typeof(NEW.state->'deliveryGeneration') IS DISTINCT FROM 'number'
      OR COALESCE(NEW.state->>'deliveryGeneration','') !~ '^(0|[1-9][0-9]{0,9})$'
      OR (NEW.state->>'deliveryGeneration')::numeric>2147483647
      OR COALESCE(NEW.state->>'kind','') NOT IN ('scan','attachment')
      OR COALESCE(NEW.state->>'failureCode','') NOT IN (
        'invalid_credential','invalid_mailbox','unsupported_consumer_account','oauth_not_supported',
        'missing_delegation','missing_scope','unauthorized','forbidden','not_found','cursor_expired',
        'rate_limited','provider_unavailable','transport_timeout','malformed_response','malformed_mime',
        'limit_exceeded','cancelled','unknown_send_outcome')
      OR jsonb_typeof(NEW.state->'retryable') IS DISTINCT FROM 'boolean' THEN
      PERFORM core.fail_closed('validation_failed','mailbox failure observation'); END IF;
    v_source:=(NEW.state->>'sourceId')::uuid;
    v_job:=(NEW.state->>'jobId')::uuid;
    v_retry:=(NEW.state->>'deliveryGeneration')::integer;
    v_kind:=NEW.state->>'kind';
    IF NEW.checkpoint_key IS DISTINCT FROM 'mailbox-failure:'||v_kind||':'||v_job::text||':'||v_retry::text THEN
      PERFORM core.fail_closed('validation_failed','mailbox failure identity'); END IF;
    v_target:=core.mailbox_claim_owner(v_source,v_kind,v_job,v_retry);
    IF v_target->>'namespace' IS DISTINCT FROM NEW.namespace THEN
      PERFORM core.fail_closed('permission_denied','mailbox failure namespace'); END IF;
    v_payload:=v_payload||NEW.state;
    PERFORM core.append_discovery_event(NEW.tenant_id,v_source,'mailbox_source',
      'mailbox.'||v_kind||'_failed',v_payload,
      'mailbox-failure:'||v_subject::text||':'||NEW.version::text);
    RETURN NEW;
  ELSIF NEW.checkpoint_key LIKE 'mail-triage:%' THEN
    v_type:='discovery.classification_recorded'; v_decision:=NEW.state->'decision';
    IF v_decision IS NULL OR jsonb_typeof(v_decision)<>'object'
      OR v_decision->>'outcome' IS NULL OR v_decision->>'outcome' NOT IN ('process','skip','review','retry')
      OR v_decision->>'policy_revision' IS NULL OR v_decision->>'policy_revision' !~ '^[0-9a-f]{64}$'
      OR v_decision->>'input_sha256' IS NULL OR v_decision->>'input_sha256' !~ '^[0-9a-f]{64}$' THEN
      PERFORM core.fail_closed('validation_failed','classification event commitment'); END IF;
    v_code:=COALESCE(NEW.state->>'fetch_error_code',v_decision->>'reason_code');
    IF v_code IS NULL OR v_code !~ '^[a-z][a-z0-9._]{0,127}$' THEN
      PERFORM core.fail_closed('validation_failed','classification event reason'); END IF;
    v_payload:=v_payload||jsonb_build_object('outcome',v_decision->>'outcome',
      'reasonCode',v_code,'policyRevision',v_decision->>'policy_revision',
      'inputSha256',v_decision->>'input_sha256');
  ELSIF NEW.checkpoint_key LIKE 'intake-rules:%' THEN
    v_type:='discovery.rules_corrected';
    IF jsonb_typeof(NEW.state->'corrections') IS DISTINCT FROM 'array' THEN
      PERFORM core.fail_closed('validation_failed','rule correction event'); END IF;
    v_payload:=v_payload||jsonb_build_object('ruleCount',jsonb_array_length(NEW.state->'corrections'));
  ELSIF NEW.checkpoint_key LIKE 'mailbox-start:%' THEN
    v_type:='discovery.boundary_recorded';
  END IF;
  PERFORM core.append_discovery_event(NEW.tenant_id,v_subject,'discovery_checkpoint',v_type,
    v_payload,'checkpoint:'||v_subject::text||':'||NEW.version::text);
  RETURN NEW;
END; $$;
ALTER FUNCTION core.capture_discovery_checkpoint_event() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_discovery_checkpoint_event() FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE TRIGGER discovery_checkpoint_capture AFTER INSERT OR UPDATE ON core.discovery_checkpoints
  FOR EACH ROW EXECUTE FUNCTION core.capture_discovery_checkpoint_event();
