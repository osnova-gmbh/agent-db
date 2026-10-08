-- D13: bounded, non-authoritative worker observations on the canonical event ledger.
-- Canonical model spend, tools, and human decisions keep their own command authority.
INSERT INTO core.event_types(type_key,display_name)
VALUES('runtime.audit','Runtime audit observation') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('runtime.audit',1,'{"version":1,"typeKey":"runtime.audit"}') ON CONFLICT DO NOTHING;

CREATE TABLE core.runtime_audit_receipts (
  tenant_id uuid NOT NULL,
  execution_id uuid NOT NULL,
  event_key text NOT NULL CHECK(event_key ~ '^[a-z][a-z0-9._-]{0,127}$'),
  event_id uuid NOT NULL UNIQUE REFERENCES core.events(event_id),
  request_sha256 bytea NOT NULL CHECK(octet_length(request_sha256)=32),
  PRIMARY KEY(tenant_id,execution_id,event_key),
  FOREIGN KEY(tenant_id,execution_id) REFERENCES core.executions(tenant_id,execution_id)
);
ALTER TABLE core.runtime_audit_receipts OWNER TO agentdb_owner;
REVOKE ALL ON core.runtime_audit_receipts FROM PUBLIC,agentdb_api,agentdb_coordinator;
SELECT core.apply_forced_rls('core.runtime_audit_receipts');
CREATE POLICY runtime_audit_receipts_isolation ON core.runtime_audit_receipts
  USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER runtime_audit_receipts_immutable BEFORE UPDATE OR DELETE
  ON core.runtime_audit_receipts FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.cmd_record_runtime_audit(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_exec core.executions; v_attempt core.work_attempts; v_work core.work_items;
  v_run core.runs; v_existing core.runtime_audit_receipts; v_artifact core.artifacts;
  v_event uuid:=gen_random_uuid(); v_result jsonb; v_body jsonb; v_payload jsonb;
  v_commitment bytea; v_details jsonb; v_ref jsonb; v_links jsonb; v_streams jsonb;
  v_audit uuid; v_field text; v_value jsonb; v_text text;
  v_generation integer; v_event_key text; v_ledger_identity text;
  v_kind text; v_phase text;
BEGIN
  PERFORM core.require_scope('worker');
  IF p IS NULL OR jsonb_typeof(p)<>'object'
    OR NOT(p ?& ARRAY['executionId','generation','eventKey','kind','phase','attemptToken'])
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN
      ('executionId','generation','eventKey','kind','phase','details',
       'payloadArtifact','attemptToken','idempotencyKey'))
    OR NOT pg_input_is_valid(p->>'executionId','uuid')
    OR p->>'generation' !~ '^[1-9][0-9]{0,8}$'
    OR p->>'attemptToken' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','runtime audit request');
  END IF;
  v_generation:=(p->>'generation')::integer;
  v_event_key:=p->>'eventKey'; v_kind:=p->>'kind'; v_phase:=p->>'phase';
  IF v_event_key IS NULL OR v_event_key !~ '^[a-z][a-z0-9._-]{0,127}$'
    OR v_kind IS NULL OR v_phase IS NULL
    OR NOT (
      (v_kind='lifecycle' AND v_phase IN ('started','completed','failed','parked'))
      OR (v_kind='model' AND v_phase IN ('requested','succeeded','failed','uncertain'))
      OR (v_kind='tool' AND v_phase IN ('requested','succeeded','failed','uncertain'))
      OR (v_kind='decision' AND v_phase IN ('requested','observed','expired'))
    ) THEN
    PERFORM core.fail_closed('validation_failed','runtime audit kind');
  END IF;
  v_details:=COALESCE(p->'details','{}'::jsonb);
  IF jsonb_typeof(v_details)<>'object' OR octet_length(v_details::text)>4096
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(v_details) k WHERE k NOT IN
      ('operation','model','provider','tool','decisionId','requestSha256',
       'resultSha256','inputTokens','outputTokens','reasonCode','elapsedMs')) THEN
    PERFORM core.fail_closed('validation_failed','runtime audit details');
  END IF;
  FOR v_field,v_value IN SELECT key,value FROM jsonb_each(v_details) LOOP
    v_text:=v_value#>>'{}';
    IF v_field IN ('operation','tool','reasonCode') THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[a-z][a-z0-9._-]{0,127}$' THEN
        PERFORM core.fail_closed('validation_failed','runtime audit code'); END IF;
    ELSIF v_field IN ('model','provider') THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$' THEN
        PERFORM core.fail_closed('validation_failed','runtime audit identity'); END IF;
    ELSIF v_field='decisionId' THEN
      IF jsonb_typeof(v_value)<>'string' OR NOT pg_input_is_valid(v_text,'uuid') THEN
        PERFORM core.fail_closed('validation_failed','runtime audit decision'); END IF;
    ELSIF v_field IN ('requestSha256','resultSha256') THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[0-9a-f]{64}$' THEN
        PERFORM core.fail_closed('validation_failed','runtime audit hash'); END IF;
    ELSIF jsonb_typeof(v_value)<>'number' OR v_text !~ '^[0-9]+$'
      OR v_text::numeric>(CASE WHEN v_field='elapsedMs' THEN 86400000 ELSE 1000000000 END) THEN
      PERFORM core.fail_closed('validation_failed','runtime audit count');
    END IF;
  END LOOP;

  SELECT e.* INTO v_exec FROM core.executions e
    JOIN core.request_contexts ctx ON ctx.attempt_id=e.attempt_id
      AND ctx.backend_pid=pg_backend_pid() AND ctx.xact_id=pg_current_xact_id()
    WHERE e.execution_id=(p->>'executionId')::uuid;
  IF v_exec.execution_id IS NULL THEN PERFORM core.fail_closed('not_found','execution'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid()
    AND xact_id=pg_current_xact_id() AND attempt_id=v_exec.attempt_id) THEN
    PERFORM core.fail_closed('stale_attempt','runtime audit authority'); END IF;
  v_attempt:=core.require_current_attempt(v_exec.attempt_id,v_generation);
  PERFORM core.queue_delivery_target(v_attempt.attempt_id,core.current_principal_id(),p->>'attemptToken');
  SELECT * INTO v_exec FROM core.executions
    WHERE tenant_id=v_attempt.tenant_id AND execution_id=v_exec.execution_id FOR UPDATE;
  IF v_exec.lifecycle<>'running' OR v_exec.attempt_id IS DISTINCT FROM v_attempt.attempt_id THEN
    PERFORM core.fail_closed('stale_attempt','runtime audit execution'); END IF;
  SELECT * INTO v_work FROM core.work_items
    WHERE tenant_id=v_exec.tenant_id AND work_item_id=v_exec.work_item_id;
  SELECT * INTO v_run FROM core.runs
    WHERE tenant_id=v_exec.tenant_id AND run_id=v_work.run_id;
  PERFORM core.require_active_tenant(v_exec.tenant_id);

  v_ref:=p->'payloadArtifact';
  IF v_ref IS NOT NULL THEN
    IF jsonb_typeof(v_ref)<>'object'
      OR NOT(v_ref ?& ARRAY['artifactId','sha256','byteLength','mediaType'])
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(v_ref) k WHERE k NOT IN
        ('artifactId','sha256','byteLength','mediaType'))
      OR NOT pg_input_is_valid(v_ref->>'artifactId','uuid')
      OR v_ref->>'sha256' !~ '^[0-9a-f]{64}$'
      OR v_ref->>'byteLength' !~ '^[1-9][0-9]{0,6}$'
      OR (v_ref->>'byteLength')::bigint>5000000
      OR v_ref->>'mediaType' !~ '^[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+$'
      OR length(v_ref->>'mediaType')>128 THEN
      PERFORM core.fail_closed('validation_failed','runtime audit artifact'); END IF;
    PERFORM core.lock_finalized_artifact(v_exec.tenant_id,
      (v_ref->>'artifactId')::uuid,decode(v_ref->>'sha256','hex'));
    SELECT * INTO v_artifact FROM core.artifacts WHERE tenant_id=v_exec.tenant_id
      AND artifact_id=(v_ref->>'artifactId')::uuid;
    IF v_artifact.byte_length IS DISTINCT FROM (v_ref->>'byteLength')::bigint
      OR v_artifact.media_type IS DISTINCT FROM v_ref->>'mediaType'
      OR NOT COALESCE(
        EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=v_exec.tenant_id
          AND artifact_id=v_artifact.artifact_id
          AND object_id IN(v_exec.execution_id,v_work.run_id,v_work.case_id,v_work.task_id))
        OR v_run.input_attachments @> jsonb_build_array(
          jsonb_build_object('artifactId',v_artifact.artifact_id)),false) THEN
      PERFORM core.fail_closed('not_found','runtime audit artifact'); END IF;
  END IF;

  v_result:=core.claim_idempotency(NULL,core.current_principal_id(),
    'runtime.audit.record',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result || jsonb_build_object('replayed',true); END IF;
  v_body:=p-'idempotencyKey'-'attemptToken';
  v_commitment:=sha256(convert_to(core.rfc8785_jsonb(v_body),'UTF8'));
  PERFORM pg_advisory_xact_lock(hashtextextended(
    v_exec.tenant_id::text||v_exec.execution_id::text||v_event_key,191));
  SELECT * INTO v_existing FROM core.runtime_audit_receipts
    WHERE tenant_id=v_exec.tenant_id AND execution_id=v_exec.execution_id
      AND event_key=v_event_key;
  IF v_existing.event_id IS NOT NULL THEN
    IF v_existing.request_sha256 IS DISTINCT FROM v_commitment THEN
      PERFORM core.fail_closed('idempotency_conflict','runtime audit event key'); END IF;
    v_result:=jsonb_build_object('eventId',v_existing.event_id,
      'executionId',v_exec.execution_id,'eventKey',v_event_key,
      'kind',v_kind,'phase',v_phase,'replayed',true);
    PERFORM core.finish_idempotency(NULL,core.current_principal_id(),
      'runtime.audit.record',p_key,201,v_result,'execution',v_exec.execution_id);
    RETURN v_result;
  END IF;
  v_payload:=jsonb_build_object('executionId',v_exec.execution_id,
    'attemptId',v_attempt.attempt_id,'workItemId',v_work.work_item_id,
    'runId',v_work.run_id,'generation',v_generation,'eventKey',v_event_key,
    'kind',v_kind,'phase',v_phase,'details',v_details);
  v_audit:=core.tenant_audit_stream_id(v_exec.tenant_id);
  IF v_work.parent_shape='run' THEN
    v_links:=jsonb_build_array(jsonb_build_object('objectId',v_work.run_id,'roleName','subject'));
    v_streams:=jsonb_build_array(
      jsonb_build_object('streamId',v_audit,'streamKey','tenant-audit'),
      jsonb_build_object('streamId',v_work.run_id,'streamKey','run:'||v_work.run_id::text));
  ELSIF v_work.parent_shape='task' THEN
    v_links:=jsonb_build_array(
      jsonb_build_object('objectId',v_work.task_id,'roleName','subject'),
      jsonb_build_object('objectId',v_work.case_id,'roleName','context'));
    v_streams:=jsonb_build_array(
      jsonb_build_object('streamId',v_audit,'streamKey','tenant-audit'),
      jsonb_build_object('streamId',v_work.case_id,'streamKey','case:'||v_work.case_id::text),
      jsonb_build_object('streamId',v_work.task_id,'streamKey','task:'||v_work.task_id::text));
  ELSIF v_work.parent_shape='run_plus_task' THEN
    v_links:=jsonb_build_array(
      jsonb_build_object('objectId',v_work.run_id,'roleName','subject'),
      jsonb_build_object('objectId',v_work.task_id,'roleName','task'),
      jsonb_build_object('objectId',v_work.case_id,'roleName','case'));
    v_streams:=jsonb_build_array(
      jsonb_build_object('streamId',v_audit,'streamKey','tenant-audit'),
      jsonb_build_object('streamId',v_work.run_id,'streamKey','run:'||v_work.run_id::text),
      jsonb_build_object('streamId',v_work.case_id,'streamKey','case:'||v_work.case_id::text),
      jsonb_build_object('streamId',v_work.task_id,'streamKey','task:'||v_work.task_id::text));
  ELSE PERFORM core.fail_closed('validation_failed','runtime audit parent shape'); END IF;
  v_streams:=v_streams||jsonb_build_array(jsonb_build_object('streamId',v_exec.execution_id,
    'streamKey','execution:'||v_exec.execution_id::text));
  v_ledger_identity:='runtime-audit:'||v_exec.execution_id::text||':'||v_event_key;
  PERFORM core.append_event_attributed(v_exec.tenant_id,v_event,'runtime.audit',1,
    v_payload,v_links,v_streams,'internal',1,1,1,v_ref,v_ledger_identity,
    v_ledger_identity,NULL,NULL);
  INSERT INTO core.runtime_audit_receipts VALUES(
    v_exec.tenant_id,v_exec.execution_id,v_event_key,v_event,v_commitment);
  v_result:=jsonb_build_object('eventId',v_event,'executionId',v_exec.execution_id,
    'eventKey',v_event_key,'kind',v_kind,'phase',v_phase,'replayed',false);
  PERFORM core.finish_idempotency(NULL,core.current_principal_id(),
    'runtime.audit.record',p_key,201,v_result,'execution',v_exec.execution_id);
  RETURN v_result;
END $$;
ALTER FUNCTION core.cmd_record_runtime_audit(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_runtime_audit(jsonb,text,bytea)
  FROM PUBLIC,agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.cmd_record_runtime_audit(jsonb,text,bytea) TO agentdb_api;

UPDATE core.component_versions SET version='000191__runtime_audit_events',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.10',
  recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
  SET version='8c30ea64bbfb40389ca61020e0b595126564491a2ee3ab07675961ea58918e02',
      recorded_at=clock_timestamp() WHERE component='openapi';

CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.10',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
