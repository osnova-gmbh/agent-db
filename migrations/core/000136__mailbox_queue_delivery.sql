-- Exact scan/attachment deliveries are selected only after a tenant-bound
-- scanner has resolved its registered source. Job data is a selector, never
-- authority by itself.
CREATE TABLE core.mailbox_attachment_jobs (
  tenant_id uuid NOT NULL,
  source_id uuid NOT NULL,
  event_id text NOT NULL CHECK (event_id ~ '^[0-9a-f]{64}$'),
  message_id text NOT NULL CHECK (length(message_id) BETWEEN 1 AND 512),
  attachment_ref text NOT NULL CHECK (length(attachment_ref) BETWEEN 1 AND 512),
  job_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,source_id,event_id),
  FOREIGN KEY (tenant_id,source_id)
    REFERENCES core.mailbox_queue_sources(tenant_id,source_id)
);
ALTER TABLE core.mailbox_attachment_jobs OWNER TO agentdb_owner;
REVOKE ALL ON core.mailbox_attachment_jobs FROM PUBLIC;

CREATE TABLE core.mailbox_delivery_claims (
  tenant_id uuid NOT NULL,
  source_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('scan','attachment')),
  request_key text NOT NULL,
  job_id uuid NOT NULL,
  retry_count integer NOT NULL,
  claim jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,source_id,principal_id,kind,request_key),
  UNIQUE (job_id,retry_count),
  FOREIGN KEY (tenant_id,source_id)
    REFERENCES core.mailbox_queue_sources(tenant_id,source_id)
);
ALTER TABLE core.mailbox_delivery_claims OWNER TO agentdb_owner;
REVOKE ALL ON core.mailbox_delivery_claims FROM PUBLIC;

CREATE TABLE core.mailbox_delivery_results (
  tenant_id uuid NOT NULL,
  source_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('scan','attachment')),
  request_key text NOT NULL,
  request_hash bytea NOT NULL CHECK (octet_length(request_hash)=32),
  job_id uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,source_id,principal_id,kind,request_key)
);
ALTER TABLE core.mailbox_delivery_results OWNER TO agentdb_owner;
REVOKE ALL ON core.mailbox_delivery_results FROM PUBLIC;

CREATE FUNCTION core.mailbox_queue_name(p_source uuid,p_kind text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE;
BEGIN
  IF p_kind NOT IN ('scan','attachment') THEN
    PERFORM core.fail_closed('validation_failed','mailbox kind'); END IF;
  v_source:=core.require_mailbox_scanner(p_source);
  RETURN 'agentdb.discovery.'||p_kind||'.'||v_source.tenant_id::text||'.'||p_source::text;
END; $$;
ALTER FUNCTION core.mailbox_queue_name(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_queue_name(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_queue_name(uuid,text) TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_live_delivery(p_source uuid,p_kind text,p_job uuid,p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE; v_job record;
  v_attachment core.mailbox_attachment_jobs%ROWTYPE; v_queue text;
BEGIN
  v_source:=core.require_mailbox_scanner(p_source);
  IF p_kind NOT IN ('scan','attachment') THEN
    PERFORM core.fail_closed('validation_failed','mailbox kind'); END IF;
  v_queue:='agentdb.discovery.'||p_kind||'.'||v_source.tenant_id::text||'.'||p_source::text;
  SELECT * INTO v_job FROM pgboss.job WHERE id=p_job AND name=v_queue FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM p_retry
    OR v_job.data->>'tenantId' IS DISTINCT FROM v_source.tenant_id::text
    OR v_job.data->>'sourceId' IS DISTINCT FROM p_source::text
    OR v_job.data->>'kind' IS DISTINCT FROM p_kind
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','mailbox delivery'); END IF;
  IF p_kind='attachment' THEN
    SELECT * INTO v_attachment FROM core.mailbox_attachment_jobs
      WHERE tenant_id=v_source.tenant_id AND source_id=p_source AND job_id=p_job FOR UPDATE;
    IF v_attachment.job_id IS NULL OR
      v_job.data->>'eventId' IS DISTINCT FROM v_attachment.event_id OR
      v_job.data->>'messageId' IS DISTINCT FROM v_attachment.message_id OR
      v_job.data->>'attachmentRef' IS DISTINCT FROM v_attachment.attachment_ref THEN
      PERFORM core.fail_closed('stale_attempt','attachment target'); END IF;
  END IF;
  RETURN jsonb_build_object('tenantId',v_source.tenant_id,'sourceId',p_source,
    'source',v_source.source,'namespace',v_source.namespace,
    'checkpointKey',v_source.checkpoint_key,'kind',p_kind,
    'jobId',p_job,'deliveryGeneration',p_retry,
    'eventId',v_attachment.event_id,'messageId',v_attachment.message_id,
    'attachmentRef',v_attachment.attachment_ref);
END; $$;
ALTER FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer) TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_replay_claim(p_source uuid,p_kind text,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE; v_claim core.mailbox_delivery_claims%ROWTYPE;
BEGIN
  v_source:=core.require_mailbox_scanner(p_source);
  SELECT * INTO v_claim FROM core.mailbox_delivery_claims
    WHERE tenant_id=v_source.tenant_id AND source_id=p_source
      AND principal_id=core.current_principal_id() AND kind=p_kind
      AND request_key=p_key FOR UPDATE;
  IF v_claim.job_id IS NULL THEN RETURN NULL; END IF;
  PERFORM core.mailbox_live_delivery(p_source,p_kind,v_claim.job_id,v_claim.retry_count);
  RETURN v_claim.claim;
END; $$;
ALTER FUNCTION core.mailbox_replay_claim(uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_replay_claim(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_replay_claim(uuid,text,text) TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_claim_delivery(
  p_source uuid,p_kind text,p_job uuid,p_retry integer,p_key text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target jsonb; v_source core.mailbox_queue_sources%ROWTYPE;
  v_checkpoint core.discovery_checkpoints%ROWTYPE;
BEGIN
  v_target:=core.mailbox_live_delivery(p_source,p_kind,p_job,p_retry);
  v_source:=core.require_mailbox_scanner(p_source);
  IF p_kind='scan' THEN
    SELECT * INTO v_checkpoint FROM core.discovery_checkpoints
      WHERE tenant_id=v_source.tenant_id AND namespace=v_source.namespace
        AND checkpoint_key=v_source.checkpoint_key;
    v_target:=v_target||jsonb_build_object('checkpointVersion',
      COALESCE(v_checkpoint.version,0),'checkpointState',
      COALESCE(v_checkpoint.state,'{}'::jsonb));
  END IF;
  INSERT INTO core.mailbox_delivery_claims(tenant_id,source_id,principal_id,kind,
    request_key,job_id,retry_count,claim)
    VALUES(v_source.tenant_id,p_source,core.current_principal_id(),p_kind,
      p_key,p_job,p_retry,v_target);
  RETURN v_target;
END; $$;
ALTER FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_replay_result(p_source uuid,p_kind text,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE; v_result core.mailbox_delivery_results%ROWTYPE;
BEGIN
  v_source:=core.require_mailbox_scanner(p_source);
  SELECT * INTO v_result FROM core.mailbox_delivery_results
    WHERE tenant_id=v_source.tenant_id AND source_id=p_source
      AND principal_id=core.current_principal_id() AND kind=p_kind
      AND request_key=p_key FOR UPDATE;
  IF v_result.job_id IS NULL THEN RETURN NULL; END IF;
  IF v_result.request_hash IS DISTINCT FROM p_hash THEN
    PERFORM core.fail_closed('idempotency_conflict','mailbox result key'); END IF;
  RETURN v_result.result;
END; $$;
ALTER FUNCTION core.mailbox_replay_result(uuid,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_replay_result(uuid,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_replay_result(uuid,text,text,bytea)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_record_result(p_source uuid,p_kind text,p_job uuid,
  p_retry integer,p_key text,p_hash bytea,p_result jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE;
BEGIN
  v_source:=core.require_mailbox_scanner(p_source);
  IF NOT EXISTS(SELECT 1 FROM core.mailbox_delivery_claims WHERE tenant_id=v_source.tenant_id
    AND source_id=p_source AND principal_id=core.current_principal_id()
    AND kind=p_kind AND job_id=p_job AND retry_count=p_retry) THEN
    PERFORM core.fail_closed('permission_denied','mailbox claim owner'); END IF;
  INSERT INTO core.mailbox_delivery_results(tenant_id,source_id,principal_id,kind,
    request_key,request_hash,job_id,result)
    VALUES(v_source.tenant_id,p_source,core.current_principal_id(),p_kind,
      p_key,p_hash,p_job,p_result);
END; $$;
ALTER FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_advance_scan_checkpoint(p_source uuid,p_job uuid,
  p_retry integer,p_expected integer,p_state jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE;
  v_checkpoint core.discovery_checkpoints%ROWTYPE;
BEGIN
  PERFORM core.mailbox_live_delivery(p_source,'scan',p_job,p_retry);
  v_source:=core.require_mailbox_scanner(p_source);
  IF NOT EXISTS(SELECT 1 FROM core.mailbox_delivery_claims WHERE tenant_id=v_source.tenant_id
    AND source_id=p_source AND principal_id=core.current_principal_id()
    AND kind='scan' AND job_id=p_job AND retry_count=p_retry) THEN
    PERFORM core.fail_closed('permission_denied','scan claim owner'); END IF;
  IF p_expected IS NULL OR p_expected<0 OR p_state IS NULL
    OR jsonb_typeof(p_state)<>'object' OR octet_length(p_state::text)>65536
    OR (SELECT count(*) FROM jsonb_object_keys(p_state))>256 THEN
    PERFORM core.fail_closed('validation_failed','scan checkpoint'); END IF;
  IF p_expected=0 THEN
    INSERT INTO core.discovery_checkpoints(tenant_id,namespace,checkpoint_key,
      version,state) VALUES(v_source.tenant_id,v_source.namespace,
      v_source.checkpoint_key,1,p_state)
      ON CONFLICT DO NOTHING RETURNING * INTO v_checkpoint;
  ELSE
    UPDATE core.discovery_checkpoints SET version=version+1,state=p_state
      WHERE tenant_id=v_source.tenant_id AND namespace=v_source.namespace
        AND checkpoint_key=v_source.checkpoint_key AND version=p_expected
      RETURNING * INTO v_checkpoint;
  END IF;
  IF v_checkpoint.version IS NULL THEN
    PERFORM core.fail_closed('version_conflict','scan checkpoint'); END IF;
  RETURN jsonb_build_object('namespace',v_source.namespace,
    'checkpointKey',v_source.checkpoint_key,'version',v_checkpoint.version,
    'state',v_checkpoint.state);
END; $$;
ALTER FUNCTION core.mailbox_advance_scan_checkpoint(uuid,uuid,integer,integer,jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_advance_scan_checkpoint(uuid,uuid,integer,integer,jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_advance_scan_checkpoint(uuid,uuid,integer,integer,jsonb)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_existing_attachment(p_source uuid,p_event text,
  p_message text,p_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE;
  v_target core.mailbox_attachment_jobs%ROWTYPE; v_intake uuid;
BEGIN
  v_source:=core.require_mailbox_scanner(p_source);
  IF p_event !~ '^[0-9a-f]{64}$' OR length(p_message) NOT BETWEEN 1 AND 512
    OR length(p_ref) NOT BETWEEN 1 AND 512 THEN
    PERFORM core.fail_closed('validation_failed','attachment identity'); END IF;
  SELECT * INTO v_target FROM core.mailbox_attachment_jobs
    WHERE tenant_id=v_source.tenant_id AND source_id=p_source AND event_id=p_event FOR UPDATE;
  IF v_target.job_id IS NOT NULL THEN
    IF v_target.message_id IS DISTINCT FROM p_message
      OR v_target.attachment_ref IS DISTINCT FROM p_ref THEN
      PERFORM core.fail_closed('idempotency_conflict','attachment identity'); END IF;
    RETURN jsonb_build_object('jobId',v_target.job_id,'alreadyQueued',true);
  END IF;
  SELECT i.intake_id INTO v_intake FROM core.case_intakes i
    JOIN core.processing_receipts r ON r.tenant_id=i.tenant_id
      AND r.intake_id=i.intake_id
    WHERE i.tenant_id=v_source.tenant_id AND i.source=v_source.source
      AND i.external_event_id=p_event;
  IF v_intake IS NOT NULL THEN
    RETURN jsonb_build_object('alreadyAdmitted',true);
  END IF;
  RETURN NULL;
END; $$;
ALTER FUNCTION core.mailbox_existing_attachment(uuid,text,text,text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_existing_attachment(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_existing_attachment(uuid,text,text,text)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_bind_attachment(p_source uuid,p_event text,
  p_message text,p_ref text,p_job uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_source core.mailbox_queue_sources%ROWTYPE; v_job record;
BEGIN
  v_source:=core.require_mailbox_scanner(p_source);
  SELECT * INTO v_job FROM pgboss.job WHERE id=p_job
    AND name='agentdb.discovery.attachment.'||v_source.tenant_id::text||'.'||p_source::text
    FOR UPDATE;
  IF v_job.id IS NULL OR v_job.data->>'tenantId' IS DISTINCT FROM v_source.tenant_id::text
    OR v_job.data->>'sourceId' IS DISTINCT FROM p_source::text
    OR v_job.data->>'kind' IS DISTINCT FROM 'attachment'
    OR v_job.data->>'eventId' IS DISTINCT FROM p_event
    OR v_job.data->>'messageId' IS DISTINCT FROM p_message
    OR v_job.data->>'attachmentRef' IS DISTINCT FROM p_ref THEN
    PERFORM core.fail_closed('invalid_transition','attachment job binding'); END IF;
  INSERT INTO core.mailbox_attachment_jobs(tenant_id,source_id,event_id,
    message_id,attachment_ref,job_id)
    VALUES(v_source.tenant_id,p_source,p_event,p_message,p_ref,p_job);
END; $$;
ALTER FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_confirm_attachment(p_source uuid,p_job uuid,p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target jsonb; v_source core.mailbox_queue_sources%ROWTYPE;
  v_intake uuid; v_processing uuid;
BEGIN
  v_target:=core.mailbox_live_delivery(p_source,'attachment',p_job,p_retry);
  v_source:=core.require_mailbox_scanner(p_source);
  IF NOT EXISTS(SELECT 1 FROM core.mailbox_delivery_claims WHERE tenant_id=v_source.tenant_id
    AND source_id=p_source AND principal_id=core.current_principal_id()
    AND kind='attachment' AND job_id=p_job AND retry_count=p_retry) THEN
    PERFORM core.fail_closed('permission_denied','attachment claim owner'); END IF;
  SELECT i.intake_id,r.processing_id INTO v_intake,v_processing
    FROM core.case_intakes i JOIN core.processing_receipts r
      ON r.tenant_id=i.tenant_id AND r.intake_id=i.intake_id
    WHERE i.tenant_id=v_source.tenant_id AND i.source=v_source.source
      AND i.external_event_id=v_target->>'eventId';
  IF v_intake IS NULL OR v_processing IS NULL THEN
    PERFORM core.fail_closed('invalid_transition','attachment admission receipt required');
  END IF;
  RETURN jsonb_build_object('sourceId',p_source,'eventId',v_target->>'eventId',
    'intakeId',v_intake,'processingId',v_processing);
END; $$;
ALTER FUNCTION core.mailbox_confirm_attachment(uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_confirm_attachment(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_confirm_attachment(uuid,uuid,integer)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_claim_owner(p_source uuid,p_kind text,p_job uuid,p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target jsonb; v_source core.mailbox_queue_sources%ROWTYPE;
BEGIN
  v_target:=core.mailbox_live_delivery(p_source,p_kind,p_job,p_retry);
  v_source:=core.require_mailbox_scanner(p_source);
  IF NOT EXISTS(SELECT 1 FROM core.mailbox_delivery_claims WHERE tenant_id=v_source.tenant_id
    AND source_id=p_source AND principal_id=core.current_principal_id()
    AND kind=p_kind AND job_id=p_job AND retry_count=p_retry) THEN
    PERFORM core.fail_closed('permission_denied','mailbox claim owner'); END IF;
  RETURN v_target;
END; $$;
ALTER FUNCTION core.mailbox_claim_owner(uuid,text,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_claim_owner(uuid,text,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_claim_owner(uuid,text,uuid,integer)
  TO agentdb_queue_api;
