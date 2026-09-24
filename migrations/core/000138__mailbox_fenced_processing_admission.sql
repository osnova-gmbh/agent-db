-- A registered mailbox source cannot create an intake without the live,
-- claimed attachment delivery in the same transaction. Transaction-local
-- settings are selectors only; the guard rechecks pg-boss and claim ownership.
CREATE FUNCTION core.reject_uploaded_mailbox_checkpoint()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_state jsonb;
BEGIN
  SELECT state INTO v_state FROM core.discovery_checkpoints
    WHERE tenant_id=NEW.tenant_id AND namespace=NEW.namespace
      AND checkpoint_key=NEW.checkpoint_key FOR UPDATE;
  IF v_state ? 'source_artifact' AND v_state->'source_artifact' IS DISTINCT FROM 'null'::jsonb THEN
    PERFORM core.fail_closed('invalid_transition','drain uploaded discovery checkpoint before registration');
  END IF;
  RETURN NEW;
END; $$;
ALTER FUNCTION core.reject_uploaded_mailbox_checkpoint() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_uploaded_mailbox_checkpoint() FROM PUBLIC;
CREATE TRIGGER reject_uploaded_mailbox_checkpoint BEFORE INSERT
  ON core.mailbox_queue_sources FOR EACH ROW
  EXECUTE FUNCTION core.reject_uploaded_mailbox_checkpoint();

CREATE FUNCTION core.require_mailbox_processing_admission(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE; v_target jsonb;
  v_job text; v_retry text;
BEGIN
  SELECT * INTO v_source FROM core.mailbox_queue_sources
    WHERE tenant_id=core.current_tenant_id() AND source=p->'intake'->>'source';
  IF v_source.source_id IS NULL THEN RETURN; END IF;
  v_job:=NULLIF(current_setting('agentdb.mailbox_job_id',true),'');
  v_retry:=NULLIF(current_setting('agentdb.mailbox_retry_count',true),'');
  IF v_job IS NULL OR v_retry IS NULL OR
    v_job !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    v_retry !~ '^[0-9]{1,9}$' THEN
    PERFORM core.fail_closed('stale_attempt','mailbox admission delivery required'); END IF;
  v_target:=core.mailbox_live_delivery(v_source.source_id,'attachment',
    v_job::uuid,v_retry::integer);
  PERFORM core.mailbox_claim_owner(v_source.source_id,'attachment',
    v_job::uuid,v_retry::integer);
  IF v_target->>'source' IS DISTINCT FROM p->'intake'->>'source' OR
    v_target->>'eventId' IS DISTINCT FROM p->'intake'->>'externalEventId' OR
    v_source.namespace IS DISTINCT FROM p->>'namespace' THEN
    PERFORM core.fail_closed('idempotency_conflict','mailbox admission identity'); END IF;
END; $$;

UPDATE core.component_versions
  SET version='000138__mailbox_fenced_processing_admission', recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='ed8e01583f4215e2e0869366ea7e02c36823fd817b3eb930d96af821cdc14b4a',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
ALTER FUNCTION core.require_mailbox_processing_admission(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_mailbox_processing_admission(jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.cmd_admit_processing_intake(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
 v_replay jsonb; v_intake jsonb := p->'intake'; v_accepted jsonb; v_route jsonb;
 v core.processing_items; v_link uuid; v_receipt uuid; v_attachments jsonb; v_source uuid := (p->>'sourceArtifactId')::uuid;
 v_digest bytea := core.require_sha256(p->>'contentSha256'); v_result jsonb;
 v_max integer := COALESCE((p->>'maxAttempts')::integer,3); v_delay integer := COALESCE((p->>'retryDelaySeconds')::integer,60);
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 PERFORM core.require_mailbox_processing_admission(p);
 v_replay := core.claim_idempotency(v_tenant,v_actor,'processing.admit',p_key,p_hash);
 IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
 IF length(p->>'namespace') NOT BETWEEN 1 AND 128 OR v_max NOT BETWEEN 1 AND 10 OR v_delay NOT BETWEEN 1 AND 86400 THEN
   PERFORM core.fail_closed('validation_failed','processing policy'); END IF;
 v_attachments := core.validate_input_attachments(p->'inputAttachments');
 IF NOT v_attachments @> jsonb_build_array(jsonb_build_object('artifactId',v_source,'sha256',p->>'contentSha256')) THEN
   PERFORM core.fail_closed('validation_failed','processing source commitment'); END IF;
 v_accepted := core.cmd_accept_case_intake(gen_random_uuid(),(v_intake->>'inboxId')::uuid,
   v_intake->>'source',v_intake->>'externalEventId',(v_intake->>'artifactId')::uuid,
   v_intake->'artifact'->>'sha256',(v_intake->'artifact'->>'byteLength')::bigint,
   v_intake->'artifact'->>'mediaType',v_intake->'artifact'->>'classification',
   v_intake->>'sourceType',COALESCE(v_intake->'sourceMetadata','{}'::jsonb),v_intake->>'fingerprint','processing-intake:' || encode(sha256(convert_to(p_key,'UTF8')),'hex'),p_hash);
 v_receipt := (v_accepted->>'intakeId')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text || ':' || (p->>'namespace') || ':' || encode(v_digest,'hex'), 113));
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = v_tenant AND namespace = p->>'namespace' AND content_sha256 = v_digest FOR UPDATE;
 IF v.processing_id IS NULL THEN
   v_route := core.cmd_admit_case_intake_triage(v_receipt,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),(p->>'installationId')::uuid,'processing-triage:' || encode(sha256(convert_to(p_key,'UTF8')),'hex'),p_hash,v_attachments);
   INSERT INTO core.processing_items(tenant_id,namespace,content_sha256,configuration_sha256,source_artifact_id,intake_id,run_id,work_item_id,dispatch_id,max_attempts,retry_delay_seconds)
   VALUES (v_tenant,p->>'namespace',v_digest,core.require_sha256(p->>'configurationSha256'),v_source,v_receipt,(v_route->>'runId')::uuid,(v_route->>'workItemId')::uuid,(v_route->>'dispatchId')::uuid,v_max,v_delay) RETURNING * INTO v;
 ELSE
   PERFORM core.require_run_permission(v.run_id,'run.read');
   IF v.configuration_sha256 IS DISTINCT FROM core.require_sha256(p->>'configurationSha256') OR v.max_attempts <> v_max OR v.retry_delay_seconds <> v_delay OR (
     p->>'installationId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.runs WHERE tenant_id = v_tenant AND run_id = v.run_id AND installation_id = (p->>'installationId')::uuid)
   ) THEN PERFORM core.fail_closed('idempotency_conflict','processing policy is immutable'); END IF;
 END IF;
 SELECT processing_id INTO v_link FROM core.processing_receipts WHERE tenant_id = v_tenant AND intake_id = v_receipt;
 IF v_link IS NOT NULL AND v_link <> v.processing_id THEN PERFORM core.fail_closed('idempotency_conflict','receipt processing identity'); END IF;
 INSERT INTO core.processing_receipts VALUES(v_tenant,v_receipt,v.processing_id) ON CONFLICT DO NOTHING;
 v_result := core.processing_item_json(v);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'processing.admit',p_key,202,v_result,'processing',v.processing_id);
 RETURN v_result;
END; $$;
