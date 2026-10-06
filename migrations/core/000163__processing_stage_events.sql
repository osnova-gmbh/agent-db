-- Attempt-fenced, bounded stage evidence. Financial success remains action authority.
INSERT INTO core.event_types(type_key,display_name)
VALUES('processing.stage','Processing stage evidence') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('processing.stage',1,'{"version":1,"typeKey":"processing.stage"}') ON CONFLICT DO NOTHING;

CREATE TABLE core.processing_stage_events (
  tenant_id uuid NOT NULL,
  execution_id uuid NOT NULL,
  stage_key text NOT NULL CHECK(stage_key ~ '^[a-z][a-z0-9._]{0,127}$'),
  stage_order integer NOT NULL CHECK(stage_order BETWEEN 1 AND 1000000),
  status text NOT NULL CHECK(status IN ('started','completed','failed','recorded')),
  event_id uuid NOT NULL UNIQUE REFERENCES core.events(event_id),
  request_sha256 bytea NOT NULL CHECK(octet_length(request_sha256)=32),
  PRIMARY KEY(tenant_id,execution_id,stage_key,stage_order,status),
  FOREIGN KEY(tenant_id,execution_id) REFERENCES core.executions(tenant_id,execution_id)
);
ALTER TABLE core.processing_stage_events OWNER TO agentdb_owner;
REVOKE ALL ON core.processing_stage_events FROM PUBLIC,agentdb_api,agentdb_coordinator;
SELECT core.apply_forced_rls('core.processing_stage_events');
CREATE POLICY processing_stage_events_isolation ON core.processing_stage_events
  USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER processing_stage_events_immutable BEFORE UPDATE OR DELETE
  ON core.processing_stage_events FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();

CREATE FUNCTION core.validate_processing_event_details(p jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_key text; v_value jsonb; v_text text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p)<>'object' THEN
    PERFORM core.fail_closed('validation_failed','stage details'); END IF;
  FOR v_key,v_value IN SELECT key,value FROM jsonb_each(p) LOOP
    v_text:=v_value#>>'{}';
    IF v_key=ANY(ARRAY['attachmentCount','pageCount','fieldCount','candidateCount',
      'validationIssueCount','artifactCount','attempt','promptChars','responseChars',
      'ruleCount','messageCount','acceptedCount','skippedCount','reviewCount','retryCount']) THEN
      IF jsonb_typeof(v_value)<>'number' OR v_text !~ '^[0-9]+$'
        OR v_text::numeric>1000000 THEN
        PERFORM core.fail_closed('validation_failed','stage count'); END IF;
    ELSIF v_key=ANY(ARRAY['outcome','classification','failureCode']) THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[a-z][a-z0-9._]{0,127}$' THEN
        PERFORM core.fail_closed('validation_failed','stage code'); END IF;
    ELSIF v_key=ANY(ARRAY['model','provider']) THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$' THEN
        PERFORM core.fail_closed('validation_failed','stage identity'); END IF;
    ELSIF v_key=ANY(ARRAY['policyRevision','inputSha256']) THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[0-9a-f]{64}$' THEN
        PERFORM core.fail_closed('validation_failed','stage commitment'); END IF;
    ELSIF v_key='contentHashPrefix' THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^[0-9a-f]{16}$' THEN
        PERFORM core.fail_closed('validation_failed','stage commitment'); END IF;
    ELSIF v_key='margin' THEN
      IF jsonb_typeof(v_value)<>'string' OR v_text !~ '^-?[0-9](\.[0-9]{1,8})?$'
        OR abs(v_text::numeric)>1 THEN
        PERFORM core.fail_closed('validation_failed','stage margin'); END IF;
    ELSIF v_key='elapsedSeconds' THEN
      IF jsonb_typeof(v_value)<>'number' OR v_text::numeric<0 OR v_text::numeric>86400 THEN
        PERFORM core.fail_closed('validation_failed','stage duration'); END IF;
    ELSE PERFORM core.fail_closed('validation_failed','unknown stage detail'); END IF;
  END LOOP;
END; $$;
ALTER FUNCTION core.validate_processing_event_details(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_processing_event_details(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- The ordinary admission attachment validator requires tenant request scope.
-- Workers validate the same bounded commitments here, then the command checks
-- finalized ownership against its authority-derived run/execution/processing item.
CREATE FUNCTION core.validate_processing_event_evidence(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE ref jsonb; ids uuid[]:=ARRAY[]::uuid[]; id uuid; result jsonb:='[]';
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p)>8 THEN
    PERFORM core.fail_closed('validation_failed','stage evidence bound'); END IF;
  FOR ref IN SELECT value FROM jsonb_array_elements(p) LOOP
    IF jsonb_typeof(ref) IS DISTINCT FROM 'object' OR NOT(ref ?& ARRAY['artifactId','sha256','byteLength','mediaType'])
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(ref) k WHERE k NOT IN ('artifactId','sha256','byteLength','mediaType'))
      OR jsonb_typeof(ref->'artifactId') IS DISTINCT FROM 'string'
      OR NOT pg_input_is_valid(ref->>'artifactId','uuid')
      OR jsonb_typeof(ref->'sha256') IS DISTINCT FROM 'string' OR ref->>'sha256' !~ '^[0-9a-f]{64}$'
      OR jsonb_typeof(ref->'byteLength') IS DISTINCT FROM 'number' OR ref->>'byteLength' !~ '^[0-9]{1,7}$'
      OR (ref->>'byteLength')::numeric NOT BETWEEN 1 AND 5000000
      OR jsonb_typeof(ref->'mediaType') IS DISTINCT FROM 'string' OR length(ref->>'mediaType')>128
      OR ref->>'mediaType' !~ '^[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+$' THEN
      PERFORM core.fail_closed('validation_failed','stage evidence commitment'); END IF;
    id:=(ref->>'artifactId')::uuid;
    IF id=ANY(ids) THEN PERFORM core.fail_closed('validation_failed','duplicate stage evidence'); END IF;
    ids:=array_append(ids,id); result:=result||jsonb_build_array(ref||jsonb_build_object('artifactId',id));
  END LOOP;
  RETURN COALESCE((SELECT jsonb_agg(value ORDER BY value->>'artifactId') FROM jsonb_array_elements(result)),'[]'::jsonb);
END; $$;
ALTER FUNCTION core.validate_processing_event_evidence(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_processing_event_evidence(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.cmd_record_processing_event(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_exec core.executions; v_attempt core.work_attempts; v_work core.work_items;
  v_run core.runs; v_processing core.processing_items; v_existing core.processing_stage_events;
  v_event uuid:=gen_random_uuid(); v_result jsonb; v_payload jsonb; v_body jsonb;
  v_commitment bytea; v_evidence jsonb; v_ref jsonb; v_artifact core.artifacts;
  v_generation integer; v_order integer; v_stage text; v_status text; v_reason text;
  v_event_key text; v_snapshot uuid;
BEGIN
  PERFORM core.require_scope('worker');
  IF p IS NULL OR jsonb_typeof(p)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k
    WHERE k NOT IN ('executionId','generation','stageKey','stageOrder','status','reasonCode','details','evidence','idempotencyKey'))
    OR NOT(p ?& ARRAY['executionId','generation','stageKey','stageOrder','status']) THEN
    PERFORM core.fail_closed('validation_failed','stage request'); END IF;
  v_generation:=(p->>'generation')::integer; v_order:=(p->>'stageOrder')::integer;
  v_stage:=p->>'stageKey'; v_status:=p->>'status'; v_reason:=p->>'reasonCode';
  IF v_generation IS NULL OR v_generation<1 OR v_order IS NULL OR v_order NOT BETWEEN 1 AND 1000000
    OR v_stage IS NULL OR v_stage !~ '^[a-z][a-z0-9._]{0,127}$'
    OR v_status IS NULL OR v_status NOT IN ('started','completed','failed','recorded')
    OR (p ? 'reasonCode' AND (v_reason IS NULL OR v_reason !~ '^[a-z][a-z0-9._]{0,127}$')) THEN
    PERFORM core.fail_closed('validation_failed','stage identifiers'); END IF;
  SELECT * INTO v_exec FROM core.executions WHERE execution_id=(p->>'executionId')::uuid FOR UPDATE;
  IF v_exec.execution_id IS NULL THEN PERFORM core.fail_closed('not_found','execution'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid()
    AND xact_id=pg_current_xact_id() AND attempt_id=v_exec.attempt_id) THEN
    PERFORM core.fail_closed('stale_attempt','stage execution authority'); END IF;
  v_attempt:=core.require_current_attempt(v_exec.attempt_id,v_generation);
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF v_exec.lifecycle<>'running' THEN PERFORM core.fail_closed('invalid_transition','execution'); END IF;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_exec.tenant_id AND work_item_id=v_exec.work_item_id;
  SELECT * INTO v_run FROM core.runs WHERE tenant_id=v_exec.tenant_id AND run_id=v_work.run_id;
  SELECT * INTO v_processing FROM core.processing_items WHERE tenant_id=v_exec.tenant_id AND work_item_id=v_exec.work_item_id;
  SELECT snapshot_id INTO v_snapshot FROM core.governance_run_snapshots WHERE tenant_id=v_exec.tenant_id AND run_id=v_work.run_id;
  PERFORM core.validate_processing_event_details(COALESCE(p->'details','{}'::jsonb));
  v_evidence:=core.validate_processing_event_evidence(COALESCE(p->'evidence','[]'::jsonb));
  IF jsonb_array_length(v_evidence)>8 THEN PERFORM core.fail_closed('validation_failed','stage evidence bound'); END IF;
  FOR v_ref IN SELECT value FROM jsonb_array_elements(v_evidence) LOOP
    PERFORM core.lock_finalized_artifact(v_exec.tenant_id,(v_ref->>'artifactId')::uuid,core.require_sha256(v_ref->>'sha256'));
    SELECT * INTO v_artifact FROM core.artifacts WHERE tenant_id=v_exec.tenant_id AND artifact_id=(v_ref->>'artifactId')::uuid;
    IF v_artifact.byte_length IS DISTINCT FROM (v_ref->>'byteLength')::bigint
      OR v_artifact.media_type IS DISTINCT FROM v_ref->>'mediaType'
      OR NOT(COALESCE(EXISTS(SELECT 1 FROM core.artifact_links WHERE tenant_id=v_exec.tenant_id
        AND artifact_id=v_artifact.artifact_id AND object_id IN(v_exec.run_id,v_exec.execution_id))
        OR v_artifact.artifact_id=v_processing.source_artifact_id
        OR v_run.input_attachments @> jsonb_build_array(jsonb_build_object('artifactId',v_artifact.artifact_id)),false)) THEN
      PERFORM core.fail_closed('not_found','stage evidence authority'); END IF;
  END LOOP;
  v_result:=core.claim_idempotency(NULL,core.current_principal_id(),'processing.events.record',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  v_body:=p-'idempotencyKey';
  v_commitment:=sha256(convert_to(core.rfc8785_jsonb(v_body),'UTF8'));
  v_event_key:='stage:'||v_exec.execution_id::text||':'||v_stage||':'||v_order::text||':'||v_status;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_exec.tenant_id::text||v_event_key,163));
  SELECT * INTO v_existing FROM core.processing_stage_events WHERE tenant_id=v_exec.tenant_id
    AND execution_id=v_exec.execution_id AND stage_key=v_stage AND stage_order=v_order AND status=v_status;
  IF v_existing.event_id IS NOT NULL THEN
    IF v_existing.request_sha256 IS DISTINCT FROM v_commitment THEN
      PERFORM core.fail_closed('idempotency_conflict','stage identity commitment'); END IF;
    v_result:=jsonb_build_object('eventId',v_existing.event_id,'executionId',v_exec.execution_id,
      'stageKey',v_stage,'stageOrder',v_order,'status',v_status,'replayed',true);
    PERFORM core.finish_idempotency(NULL,core.current_principal_id(),'processing.events.record',p_key,201,v_result,'execution',v_exec.execution_id);
    RETURN v_result;
  END IF;
  v_payload:=jsonb_strip_nulls(jsonb_build_object('executionId',v_exec.execution_id,'attemptId',v_exec.attempt_id,
    'runId',v_work.run_id,'installationId',v_run.installation_id,'processingId',v_processing.processing_id,
    'governanceSnapshotId',v_snapshot,
    'sourceArtifactId',v_processing.source_artifact_id,'configurationSha256',encode(v_processing.configuration_sha256,'hex'),
    'generation',v_generation,'stageKey',v_stage,'stageOrder',v_order,'status',v_status,'reasonCode',v_reason,
    'details',COALESCE(p->'details','{}'::jsonb),'evidence',v_evidence));
  PERFORM core.append_work_shape_attributed_event(v_exec.tenant_id,v_event,'processing.stage',v_payload,
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,v_exec.execution_id,v_event_key,NULL,NULL);
  INSERT INTO core.processing_stage_events VALUES(v_exec.tenant_id,v_exec.execution_id,v_stage,v_order,v_status,v_event,v_commitment);
  v_result:=jsonb_build_object('eventId',v_event,'executionId',v_exec.execution_id,'stageKey',v_stage,
    'stageOrder',v_order,'status',v_status,'replayed',false);
  PERFORM core.finish_idempotency(NULL,core.current_principal_id(),'processing.events.record',p_key,201,v_result,'execution',v_exec.execution_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_record_processing_event(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_processing_event(jsonb,text,bytea) FROM PUBLIC,agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.cmd_record_processing_event(jsonb,text,bytea) TO agentdb_api;
