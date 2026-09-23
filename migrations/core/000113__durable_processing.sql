-- Generic content processing state. Existing work attempts remain the only leases.
ALTER TABLE core.queue_dispatches ADD COLUMN eligible_at timestamptz NOT NULL DEFAULT '-infinity';
CREATE UNIQUE INDEX artifacts_tenant_artifact_uidx ON core.artifacts(tenant_id,artifact_id);
CREATE TABLE core.processing_items (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  processing_id uuid NOT NULL DEFAULT gen_random_uuid(),
  namespace text NOT NULL CHECK (length(namespace) BETWEEN 1 AND 128),
  content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256) = 32),
  configuration_sha256 bytea NOT NULL CHECK (octet_length(configuration_sha256) = 32),
  source_artifact_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  run_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  dispatch_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','retry','completed','review_required','paused')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  retry_delay_seconds integer NOT NULL DEFAULT 60 CHECK (retry_delay_seconds BETWEEN 1 AND 86400),
  retry_at timestamptz,
  reason_code text CHECK (length(reason_code) BETWEEN 1 AND 128),
  result_artifact_id uuid,
  awaited_action_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  import_identity text,
  import_commitment bytea,
  PRIMARY KEY (tenant_id, processing_id),
  UNIQUE (tenant_id, namespace, content_sha256),
  UNIQUE (tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, source_artifact_id) REFERENCES core.artifacts(tenant_id, artifact_id),
  FOREIGN KEY (tenant_id, result_artifact_id) REFERENCES core.artifacts(tenant_id, artifact_id),
  FOREIGN KEY (tenant_id, intake_id) REFERENCES core.case_intakes(tenant_id, intake_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs(tenant_id, run_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items(tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, dispatch_id) REFERENCES core.queue_dispatches(tenant_id, dispatch_id)
);
CREATE TABLE core.processing_receipts (
  tenant_id uuid NOT NULL,
  intake_id uuid NOT NULL,
  processing_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, intake_id),
  FOREIGN KEY (tenant_id, intake_id) REFERENCES core.case_intakes(tenant_id, intake_id),
  FOREIGN KEY (tenant_id, processing_id) REFERENCES core.processing_items(tenant_id, processing_id)
);
CREATE TABLE core.discovery_checkpoints (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  namespace text NOT NULL CHECK (length(namespace) BETWEEN 1 AND 128),
  checkpoint_key text NOT NULL CHECK (length(checkpoint_key) BETWEEN 1 AND 256),
  version integer NOT NULL CHECK (version > 0),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object' AND octet_length(state::text) <= 65536),
  PRIMARY KEY (tenant_id, namespace, checkpoint_key)
);
ALTER TABLE core.processing_items OWNER TO agentdb_owner;
ALTER TABLE core.processing_receipts OWNER TO agentdb_owner;
ALTER TABLE core.discovery_checkpoints OWNER TO agentdb_owner;
REVOKE ALL ON core.processing_items, core.processing_receipts, core.discovery_checkpoints FROM PUBLIC;
GRANT SELECT ON core.processing_items, core.processing_receipts, core.discovery_checkpoints TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.processing_items');
SELECT core.apply_forced_rls('core.processing_receipts');
SELECT core.apply_forced_rls('core.discovery_checkpoints');
CREATE POLICY processing_items_isolation ON core.processing_items USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY processing_receipts_isolation ON core.processing_receipts USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE POLICY discovery_checkpoints_isolation ON core.discovery_checkpoints USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

CREATE FUNCTION core.reject_processing_receipt_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN PERFORM core.fail_closed('invalid_transition','processing receipt links are immutable'); RETURN NULL; END; $$;
ALTER FUNCTION core.reject_processing_receipt_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_processing_receipt_mutation() FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE TRIGGER processing_receipts_immutable BEFORE UPDATE OR DELETE ON core.processing_receipts FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();

CREATE FUNCTION core.processing_item_json(p core.processing_items)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('processingId', p.processing_id, 'namespace', p.namespace,
   'contentSha256', encode(p.content_sha256,'hex'), 'configurationSha256',encode(p.configuration_sha256,'hex'), 'sourceArtifactId', p.source_artifact_id,
   'intakeId', p.intake_id, 'runId', p.run_id, 'workItemId', p.work_item_id, 'dispatchId', p.dispatch_id,
   'state', p.state, 'attempts', p.attempts, 'maxAttempts', p.max_attempts,
   'retryDelaySeconds', p.retry_delay_seconds, 'retryAt', p.retry_at, 'reasonCode', p.reason_code,
   'resultArtifactId', p.result_artifact_id, 'awaitedActionId',p.awaited_action_id, 'version', p.version));
$$;

CREATE FUNCTION core.get_processing_item(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = core.current_tenant_id() AND processing_id = (p->>'processingId')::uuid;
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
 PERFORM core.require_run_permission(v.run_id,'run.read');
 RETURN core.processing_item_json(v);
END; $$;
CREATE FUNCTION core.lookup_processing_item(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = core.current_tenant_id() AND namespace = p->>'namespace' AND content_sha256 = core.require_sha256(p->>'contentSha256');
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
 PERFORM core.require_run_permission(v.run_id,'run.read');
 RETURN core.processing_item_json(v);
END; $$;
CREATE FUNCTION core.lookup_intake_receipt(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.case_intakes; v_processing uuid; v_run uuid;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 SELECT * INTO v FROM core.case_intakes WHERE tenant_id = core.current_tenant_id() AND source = p->>'source' AND external_event_id = p->>'externalEventId';
 IF v.intake_id IS NULL THEN PERFORM core.fail_closed('not_found','intake receipt'); END IF;
 SELECT processing_id INTO v_processing FROM core.processing_receipts WHERE tenant_id = v.tenant_id AND intake_id = v.intake_id;
 SELECT run_id INTO v_run FROM core.processing_items WHERE tenant_id = v.tenant_id AND processing_id = v_processing;
 IF v_run IS NOT NULL THEN PERFORM core.require_run_permission(v_run,'run.read'); END IF;
 RETURN core.case_intake_json(v) || jsonb_strip_nulls(jsonb_build_object('processingId', v_processing));
END; $$;

CREATE FUNCTION core.cmd_admit_processing_intake(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
 v_replay jsonb; v_intake jsonb := p->'intake'; v_accepted jsonb; v_route jsonb;
 v core.processing_items; v_link uuid; v_receipt uuid; v_attachments jsonb; v_source uuid := (p->>'sourceArtifactId')::uuid;
 v_digest bytea := core.require_sha256(p->>'contentSha256'); v_result jsonb;
 v_max integer := COALESCE((p->>'maxAttempts')::integer,3); v_delay integer := COALESCE((p->>'retryDelaySeconds')::integer,60);
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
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
 -- Transaction lock covers the absent-row race; unique key is the durable invariant.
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

CREATE FUNCTION core.get_discovery_checkpoint(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.discovery_checkpoints;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 SELECT * INTO v FROM core.discovery_checkpoints WHERE tenant_id = core.current_tenant_id() AND namespace = p->>'namespace' AND checkpoint_key = p->>'key';
 IF v.version IS NULL THEN PERFORM core.fail_closed('not_found','discovery checkpoint'); END IF;
 RETURN jsonb_build_object('namespace',v.namespace,'key',v.checkpoint_key,'version',v.version,'state',v.state);
END; $$;
CREATE FUNCTION core.cmd_put_discovery_checkpoint(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id(); v core.discovery_checkpoints; v_result jsonb;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 v_result := core.claim_idempotency(v_tenant,v_actor,'discovery.put',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p->'state')) > 256 THEN PERFORM core.fail_closed('validation_failed','checkpoint properties'); END IF;
 IF (p->>'expectedVersion')::integer = 0 THEN
   INSERT INTO core.discovery_checkpoints VALUES(v_tenant,p->>'namespace',p->>'key',1,p->'state') ON CONFLICT DO NOTHING RETURNING * INTO v;
 ELSE
   UPDATE core.discovery_checkpoints SET version = version + 1,state = p->'state'
   WHERE tenant_id = v_tenant AND namespace = p->>'namespace' AND checkpoint_key = p->>'key' AND version = (p->>'expectedVersion')::integer RETURNING * INTO v;
 END IF;
 IF v.version IS NULL THEN PERFORM core.fail_closed('version_conflict','checkpoint version'); END IF;
 v_result := jsonb_build_object('namespace',v.namespace,'key',v.checkpoint_key,'version',v.version,'state',v.state);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'discovery.put',p_key,200,v_result,'checkpoint',NULL);
 RETURN v_result;
END; $$;

-- All dispatches are created atomically with their outbox message. Delay is checked both
-- by publication and by worker claiming, including an explicit dispatch ID.
CREATE FUNCTION core.processing_schedule(p core.processing_items,p_due timestamptz)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_new uuid := gen_random_uuid(); v_old core.queue_dispatches;
BEGIN
 SELECT * INTO v_old FROM core.queue_dispatches WHERE tenant_id = p.tenant_id AND dispatch_id = p.dispatch_id FOR UPDATE;
 UPDATE core.queue_dispatches SET lifecycle = 'obsolete' WHERE tenant_id = p.tenant_id AND dispatch_id = p.dispatch_id;
 UPDATE core.work_items SET lifecycle = 'queued',settlement_kind = NULL,current_attempt_id = NULL,generation = generation + 1,
   resume_checkpoint_id = NULL,prior_execution_id = NULL,version = version + 1,updated_at = core.now()
   WHERE tenant_id = p.tenant_id AND work_item_id = p.work_item_id;
 UPDATE core.runs SET lifecycle = 'queued',version = version + 1,updated_at = core.now() WHERE tenant_id = p.tenant_id AND run_id = p.run_id;
 INSERT INTO core.queue_dispatches(tenant_id,dispatch_id,work_item_id,queue_name,job_id,generation,lifecycle,supersedes_dispatch_id,eligible_at)
 VALUES(p.tenant_id,v_new,p.work_item_id,v_old.queue_name,core.queue_job_id(v_new),v_old.generation+1,'pending',p.dispatch_id,p_due);
 PERFORM core.write_outbox_dest(p.tenant_id,'queue.publication',jsonb_build_object('kind','queue.publication','dispatchId',v_new,'jobId',core.queue_job_id(v_new),'queueName',v_old.queue_name,'workItemId',p.work_item_id));
 RETURN v_new;
END; $$;

-- Both completion and pause call this fence, closing the completion-before-pause race.
CREATE FUNCTION core.wake_processing_for_action(p_action_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v core.processing_items; v_previous core.processing_items; v_work core.work_items; v_dispatch uuid;
BEGIN
 IF to_regclass('core.action_work_bindings') IS NULL THEN RETURN; END IF;
 FOR v IN SELECT p.* FROM core.processing_items p
   JOIN core.action_work_bindings b USING(tenant_id,work_item_id)
   JOIN core.actions a ON a.tenant_id=b.tenant_id AND a.action_id=b.action_id
   WHERE a.action_id=p_action_id AND a.lifecycle IN ('succeeded','failed','rejected','cancelled')
     AND p.awaited_action_id=a.action_id
     AND ((p.state='paused' AND p.reason_code='awaiting_action')
       OR (p.state='review_required' AND p.reason_code='action_reconciliation_required' AND a.lifecycle='succeeded'))
   FOR UPDATE OF p
 LOOP
   v_previous := v;
   SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id;
   v_dispatch := core.processing_schedule(v,core.now());
   UPDATE core.processing_items SET state='queued',reason_code='action_settled',dispatch_id=v_dispatch,awaited_action_id=NULL,
     retry_at=NULL,version=version+1 WHERE tenant_id=v.tenant_id AND processing_id=v.processing_id RETURNING * INTO v;
   PERFORM core.append_work_shape_attributed_event(v.tenant_id,gen_random_uuid(),'processing.action_resumed',
     jsonb_build_object('actionId',p_action_id,'actorPrincipalId',core.current_principal_id(),
       'previous',core.processing_item_json(v_previous),'current',core.processing_item_json(v)),
     v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
 END LOOP;
END; $$;
ALTER FUNCTION core.wake_processing_for_action(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.wake_processing_for_action(uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;
INSERT INTO core.event_types(type_key,display_name) VALUES('processing.action_resumed','Content processing resumed after action') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES('processing.action_resumed',1,'{"version":1,"typeKey":"processing.action_resumed"}') ON CONFLICT DO NOTHING;

CREATE FUNCTION core.processing_apply_outcome(p_attempt core.work_attempts,p_outcome text,p_reason text,p_artifact uuid,p_expired boolean DEFAULT false,p_awaited_action_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v core.processing_items; v_work core.work_items; v_state text := p_outcome; v_due timestamptz; v_dispatch uuid; v_terminal_action uuid;
BEGIN
 SELECT * INTO v_work FROM core.work_items WHERE tenant_id = p_attempt.tenant_id AND work_item_id = p_attempt.work_item_id FOR UPDATE;
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = p_attempt.tenant_id AND work_item_id = p_attempt.work_item_id FOR UPDATE;
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
 IF v_work.current_attempt_id IS DISTINCT FROM p_attempt.attempt_id OR p_attempt.lifecycle <> 'active' OR v.state <> 'processing' THEN
   PERFORM core.fail_closed('stale_attempt','processing attempt'); END IF;
 IF p_outcome NOT IN ('completed','retry','review_required','paused') OR length(p_reason) NOT BETWEEN 1 AND 128 THEN
   PERFORM core.fail_closed('validation_failed','processing outcome'); END IF;
 IF (p_reason='awaiting_action' AND p_outcome='paused') OR (p_reason='action_reconciliation_required' AND p_outcome='review_required') THEN
   IF p_awaited_action_id IS NULL THEN PERFORM core.fail_closed('validation_failed','awaited action required'); END IF;
 END IF;
 IF p_awaited_action_id IS NOT NULL THEN
   IF p_outcome NOT IN ('paused','review_required') OR to_regclass('core.action_work_bindings') IS NULL THEN
     PERFORM core.fail_closed('validation_failed','invalid awaited action'); END IF;
   IF NOT EXISTS(SELECT 1 FROM core.action_work_bindings WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id AND action_id=p_awaited_action_id) THEN
     PERFORM core.fail_closed('not_found','awaited action'); END IF;
 END IF;
 IF p_artifact IS NOT NULL THEN
   PERFORM core.lock_finalized_artifact(v.tenant_id,p_artifact);
   INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v.tenant_id,gen_random_uuid(),p_artifact,v.run_id,'result');
 END IF;
 IF p_outcome = 'retry' AND v.attempts >= v.max_attempts THEN v_state := 'review_required'; END IF;
 UPDATE core.work_attempts SET lifecycle = CASE WHEN p_expired THEN 'expired' WHEN p_outcome = 'completed' THEN 'succeeded' ELSE 'failed' END,
   version = version + 1,updated_at = core.now() WHERE tenant_id = v.tenant_id AND attempt_id = p_attempt.attempt_id;
 UPDATE core.executions SET lifecycle = 'interrupted',version = version + 1,updated_at = core.now()
   WHERE tenant_id = v.tenant_id AND attempt_id = p_attempt.attempt_id AND lifecycle = 'running';
 v_dispatch := v.dispatch_id;
 IF v_state = 'retry' THEN
   v_due := core.now() + make_interval(secs => v.retry_delay_seconds);
   v_dispatch := core.processing_schedule(v,v_due);
 ELSE
   UPDATE core.work_items SET lifecycle = 'settled',settlement_kind = CASE WHEN v_state = 'completed' THEN 'succeeded' ELSE 'failed' END,
     current_attempt_id = NULL,version = version + 1,updated_at = core.now() WHERE tenant_id = v.tenant_id AND work_item_id = v.work_item_id;
   UPDATE core.queue_dispatches SET lifecycle = 'settled' WHERE tenant_id = v.tenant_id AND dispatch_id = v.dispatch_id;
   UPDATE core.runs SET lifecycle = CASE WHEN v_state = 'completed' THEN 'succeeded' WHEN v_state = 'paused' THEN 'waiting' ELSE 'failed' END,
     result_artifact_id = p_artifact,version = version + 1,updated_at = core.now() WHERE tenant_id = v.tenant_id AND run_id = v.run_id;
 END IF;
 UPDATE core.processing_items SET state = v_state,attempts = attempts - CASE WHEN v_state = 'paused' OR (v_state='review_required' AND p_reason='action_reconciliation_required' AND p_awaited_action_id IS NOT NULL) THEN 1 ELSE 0 END,
   awaited_action_id=p_awaited_action_id,
   retry_at = v_due,dispatch_id = v_dispatch,reason_code = p_reason,result_artifact_id = p_artifact,version = version + 1
   WHERE tenant_id = v.tenant_id AND processing_id = v.processing_id RETURNING * INTO v;
 PERFORM core.append_work_shape_attributed_event(v.tenant_id,gen_random_uuid(),'processing.outcome',
   core.processing_item_json(v) || jsonb_build_object('attemptId',p_attempt.attempt_id,'expired',p_expired),
   v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
 IF v.awaited_action_id IS NOT NULL AND to_regclass('core.action_work_bindings') IS NOT NULL THEN
   SELECT a.action_id INTO v_terminal_action FROM core.action_work_bindings b JOIN core.actions a USING(tenant_id,action_id)
     WHERE b.tenant_id=v.tenant_id AND b.work_item_id=v.work_item_id AND b.action_id=v.awaited_action_id AND a.lifecycle IN ('succeeded','failed','rejected','cancelled') LIMIT 1;
   IF v_terminal_action IS NOT NULL THEN
     PERFORM core.wake_processing_for_action(v_terminal_action);
     SELECT * INTO v FROM core.processing_items WHERE tenant_id=v.tenant_id AND processing_id=v.processing_id;
   END IF;
 END IF;
 RETURN core.processing_item_json(v);
END; $$;

CREATE FUNCTION core.cmd_settle_processing_attempt(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_attempt core.work_attempts; v_result jsonb; v_actor uuid := core.current_principal_id();
BEGIN
 PERFORM core.require_scope('worker');
 v_result := core.claim_idempotency(NULL,v_actor,'processing.outcome',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 v_attempt := core.require_current_attempt((p->>'attemptId')::uuid,(p->>'generation')::integer);
 IF p->>'resultArtifactId' IS NULL THEN PERFORM core.fail_closed('validation_failed','processing evidence required'); END IF;
 IF NOT EXISTS (SELECT 1 FROM core.events e WHERE e.tenant_id = v_attempt.tenant_id AND e.type_key = 'execution.evidence'
   AND e.payload->>'attemptId' = v_attempt.attempt_id::text AND e.payload->>'artifactId' = p->>'resultArtifactId') THEN
   PERFORM core.fail_closed('not_found','attempt result evidence'); END IF;
 v_result := core.processing_apply_outcome(v_attempt,p->>'outcome',p->>'reasonCode',(p->>'resultArtifactId')::uuid,false,(p->>'awaitedActionId')::uuid);
 PERFORM core.finish_idempotency(NULL,v_actor,'processing.outcome',p_key,200,v_result,'attempt',v_attempt.attempt_id);
 RETURN v_result;
END; $$;

CREATE FUNCTION core.cmd_requeue_processing_item(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items; v_previous core.processing_items; v_work core.work_items; v_result jsonb; v_new uuid; v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 v_result := core.claim_idempotency(v_tenant,v_actor,'processing.requeue',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = v_tenant AND processing_id = (p->>'processingId')::uuid FOR UPDATE;
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
 PERFORM core.require_run_permission(v.run_id,'run.cancel');
 v_previous := v;
 IF v.version IS DISTINCT FROM (p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','processing version'); END IF;
 IF v.state NOT IN ('review_required','paused') THEN PERFORM core.fail_closed('invalid_transition','processing requeue'); END IF;
 IF p->>'reasonCode' IS NULL OR length(p->>'reasonCode') NOT BETWEEN 1 AND 128 THEN PERFORM core.fail_closed('validation_failed','reason code'); END IF;
 v_new := core.processing_schedule(v,core.now());
 UPDATE core.processing_items SET state = 'queued',attempts = CASE WHEN v.state = 'paused' THEN attempts ELSE 0 END,
   retry_at = NULL,dispatch_id = v_new,awaited_action_id=NULL,reason_code = p->>'reasonCode',version = version + 1
   WHERE tenant_id = v_tenant AND processing_id = v.processing_id RETURNING * INTO v;
 SELECT * INTO v_work FROM core.work_items WHERE tenant_id = v_tenant AND work_item_id = v.work_item_id;
 PERFORM core.append_work_shape_attributed_event(v_tenant,gen_random_uuid(),'processing.requeued',
   jsonb_build_object('actorPrincipalId',v_actor,'previous',core.processing_item_json(v_previous),'current',core.processing_item_json(v)),
   v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
 v_result := core.processing_item_json(v);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'processing.requeue',p_key,202,v_result,'processing',v.processing_id);
 RETURN v_result;
END; $$;

INSERT INTO core.event_types(type_key,display_name) VALUES('processing.outcome','Content processing outcome') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES('processing.outcome',1,'{"version":1,"typeKey":"processing.outcome"}') ON CONFLICT DO NOTHING;

INSERT INTO core.event_types(type_key,display_name) VALUES('processing.requeued','Content processing requeued'),('processing.imported','Content processing imported') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES('processing.requeued',1,'{"version":1,"typeKey":"processing.requeued"}'),('processing.imported',1,'{"version":1,"typeKey":"processing.imported"}') ON CONFLICT DO NOTHING;

CREATE FUNCTION core.cmd_import_processing_item(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items; v_previous core.processing_items; v_work core.work_items; v_admitted jsonb; v_result jsonb; v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id(); v_commitment bytea;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 IF NOT EXISTS (SELECT 1 FROM core.memberships m WHERE m.tenant_id = v_tenant AND m.principal_id = v_actor
   AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL AND m.valid_from <= core.now() AND (m.valid_until IS NULL OR m.valid_until > core.now())) THEN
   PERFORM core.fail_closed('permission_denied','tenant administrator required'); END IF;
 v_result := core.claim_idempotency(v_tenant,v_actor,'processing.import',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 IF p->>'state' NOT IN ('completed','review_required') OR length(p->>'legacyId') NOT BETWEEN 1 AND 256
   OR length(p->>'reasonCode') NOT BETWEEN 1 AND 128 OR (p->>'attempts')::integer NOT BETWEEN 0 AND 10 THEN
   PERFORM core.fail_closed('validation_failed','processing import'); END IF;
 PERFORM core.lock_finalized_artifact(v_tenant,(p->>'resultArtifactId')::uuid);
 v_admitted := core.cmd_admit_processing_intake(p->'admission',p_key,p_hash);
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = v_tenant AND processing_id = (v_admitted->>'processingId')::uuid FOR UPDATE;
 v_commitment := sha256(convert_to(core.rfc8785_jsonb(p - 'idempotencyKey'),'UTF8'));
 IF v.import_identity IS NOT NULL THEN
   IF v.import_identity <> p->>'legacyId' OR v.import_commitment <> v_commitment THEN PERFORM core.fail_closed('idempotency_conflict','processing import commitment'); END IF;
 ELSIF v.state <> 'queued' OR v.attempts <> 0 OR EXISTS (SELECT 1 FROM core.work_attempts WHERE tenant_id = v_tenant AND work_item_id = v.work_item_id) THEN
   PERFORM core.fail_closed('invalid_transition','processing already started');
 ELSE
   v_previous := v;
   UPDATE core.processing_items SET state = p->>'state',reason_code = p->>'reasonCode',attempts = (p->>'attempts')::integer,
     result_artifact_id = (p->>'resultArtifactId')::uuid,import_identity = p->>'legacyId',import_commitment = v_commitment,version = version + 1
     WHERE tenant_id = v_tenant AND processing_id = v.processing_id RETURNING * INTO v;
   UPDATE core.work_items SET lifecycle = 'settled',settlement_kind = CASE WHEN v.state = 'completed' THEN 'succeeded' ELSE 'failed' END,
     version = version + 1,updated_at = core.now() WHERE tenant_id = v_tenant AND work_item_id = v.work_item_id;
   UPDATE core.queue_dispatches SET lifecycle = 'settled' WHERE tenant_id = v_tenant AND dispatch_id = v.dispatch_id;
   UPDATE core.runs SET lifecycle = CASE WHEN v.state = 'completed' THEN 'succeeded' ELSE 'failed' END,
     result_artifact_id = v.result_artifact_id,version = version + 1,updated_at = core.now() WHERE tenant_id = v_tenant AND run_id = v.run_id;
   INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES(v_tenant,gen_random_uuid(),v.result_artifact_id,v.run_id,'result');
   SELECT * INTO v_work FROM core.work_items WHERE tenant_id = v_tenant AND work_item_id = v.work_item_id;
   PERFORM core.append_work_shape_attributed_event(v_tenant,gen_random_uuid(),'processing.imported',
     jsonb_build_object('actorPrincipalId',v_actor,'legacyId',v.import_identity,'importCommitment',encode(v.import_commitment,'hex'),
       'previous',core.processing_item_json(v_previous),'current',core.processing_item_json(v)),
     v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
 END IF;
 v_result := core.processing_item_json(v);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'processing.import',p_key,201,v_result,'processing',v.processing_id);
 RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_import_processing_item(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_import_processing_item(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_import_processing_item(jsonb,text,bytea) TO agentdb_api;

-- Existing host admission/cancellation may not silently detach managed state.
ALTER FUNCTION core.cmd_admit_case_intake_triage(uuid,uuid,uuid,uuid,uuid,uuid,text,bytea,jsonb) RENAME TO unmanaged_admit_triage;
REVOKE ALL ON FUNCTION core.unmanaged_admit_triage(uuid,uuid,uuid,uuid,uuid,uuid,text,bytea,jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_admit_case_intake_triage(p_intake_id uuid,p_run_id uuid,p_work_item_id uuid,p_dispatch_id uuid,p_grant_id uuid,p_installation_id uuid,p_key text,p_hash bytea,p_attachments jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');
 IF EXISTS (SELECT 1 FROM core.processing_receipts WHERE tenant_id = core.current_tenant_id() AND intake_id = p_intake_id) THEN
   PERFORM core.fail_closed('invalid_transition','processing admission required'); END IF;
 RETURN core.unmanaged_admit_triage(p_intake_id,p_run_id,p_work_item_id,p_dispatch_id,p_grant_id,p_installation_id,p_key,p_hash,p_attachments);
END; $$;
ALTER FUNCTION core.cmd_admit_case_intake_triage(uuid,uuid,uuid,uuid,uuid,uuid,text,bytea,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_admit_case_intake_triage(uuid,uuid,uuid,uuid,uuid,uuid,text,bytea,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_admit_case_intake_triage(uuid,uuid,uuid,uuid,uuid,uuid,text,bytea,jsonb) TO agentdb_api,agentdb_coordinator;
ALTER FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) RENAME TO unmanaged_cancel_run;
REVOKE ALL ON FUNCTION core.unmanaged_cancel_run(uuid,bigint,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_cancel_run(p_run_id uuid,p_version bigint,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');
 PERFORM core.require_run_permission(p_run_id,'run.cancel');
 IF EXISTS (SELECT 1 FROM core.processing_items WHERE tenant_id = core.current_tenant_id() AND run_id = p_run_id) THEN
   PERFORM core.fail_closed('invalid_transition','processing outcome required'); END IF;
 RETURN core.unmanaged_cancel_run(p_run_id,p_version,p_key,p_hash);
END; $$;
ALTER FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) TO agentdb_api,agentdb_coordinator;


CREATE OR REPLACE FUNCTION core.cmd_claim_work(
  p_attempt_id uuid,
  p_dispatch_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_worker uuid := core.current_principal_id();
  v_dispatch core.queue_dispatches%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_current core.work_attempts%ROWTYPE;
  v_token_secret bytea;
  v_tenant uuid;
  v_lifecycle text;
  v_pool uuid;
  v_result jsonb;
  v_lease timestamptz;
  v_target_dispatch uuid;
  v_replay_attempt uuid;
BEGIN
  PERFORM core.require_scope('worker');
  v_replay := core.claim_idempotency(
    NULL, v_worker, 'worker.claims', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    BEGIN
      v_target_dispatch := (v_replay ->> 'dispatchId')::uuid;
      v_replay_attempt := (v_replay ->> 'attemptId')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      PERFORM core.fail_closed('validation_failed', 'claim replay metadata');
    END;
    IF v_target_dispatch IS NULL OR v_replay_attempt IS NULL THEN
      PERFORM core.fail_closed('validation_failed', 'claim replay metadata');
    END IF;
    IF p_dispatch_id IS NOT NULL AND p_dispatch_id IS DISTINCT FROM v_target_dispatch THEN
      PERFORM core.fail_closed('idempotency_conflict', 'claim dispatch changed');
    END IF;
  ELSE
    v_target_dispatch := p_dispatch_id;
  END IF;

  IF v_target_dispatch IS NULL THEN
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w
        ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r
        ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker
       AND pw.status = 'active'
     WHERE d.lifecycle IN ('pending', 'published')
       AND w.lifecycle = 'queued' AND d.eligible_at <= core.now()
     ORDER BY d.created_at, d.dispatch_id
     LIMIT 1
     FOR UPDATE OF d;
  ELSE
    SELECT d.* INTO v_dispatch
      FROM core.queue_dispatches d
      JOIN core.work_items w
        ON w.tenant_id = d.tenant_id AND w.work_item_id = d.work_item_id
      LEFT JOIN core.runs r
        ON r.tenant_id = d.tenant_id AND r.run_id = w.run_id
      JOIN core.pool_workers pw
        ON pw.pool_id = COALESCE(r.pool_id, w.pool_id)
       AND pw.principal_id = v_worker
       AND pw.status = 'active'
     WHERE d.dispatch_id = v_target_dispatch
       AND d.lifecycle IN ('pending', 'published')
       AND w.lifecycle IN ('queued', 'claimed') AND d.eligible_at <= core.now()
     FOR UPDATE OF d;
  END IF;
  IF v_dispatch.dispatch_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;

  v_tenant := v_dispatch.tenant_id;
  SELECT lifecycle INTO v_lifecycle
    FROM core.tenants
   WHERE tenant_id = v_tenant;
  IF v_lifecycle IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied', 'tenant is not active');
  END IF;
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_tenant
     AND work_item_id = v_dispatch.work_item_id
   FOR UPDATE;
  IF v_work.work_item_id IS NULL
     OR v_work.work_item_id IS DISTINCT FROM v_dispatch.work_item_id THEN
    PERFORM core.fail_closed('validation_failed', 'dispatch work mismatch');
  END IF;

  SELECT COALESCE(r.pool_id, v_work.pool_id) INTO v_pool
    FROM core.work_items w
    LEFT JOIN core.runs r
      ON r.tenant_id = w.tenant_id AND r.run_id = w.run_id
   WHERE w.tenant_id = v_tenant
     AND w.work_item_id = v_work.work_item_id;
  IF v_pool IS NULL THEN
    PERFORM core.fail_closed('route_not_found', 'pool');
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM core.pool_workers pw
     WHERE pw.pool_id = v_pool
       AND pw.principal_id = v_worker
       AND pw.status = 'active'
  ) THEN
    PERFORM core.fail_closed('permission_denied', 'pool worker');
  END IF;

  IF v_work.current_attempt_id IS NOT NULL THEN
    SELECT * INTO v_current
      FROM core.work_attempts
     WHERE tenant_id = v_tenant
       AND attempt_id = v_work.current_attempt_id
     FOR UPDATE;
    IF v_current.lifecycle = 'active'
       AND v_current.worker_principal_id IS DISTINCT FROM v_worker THEN
      PERFORM core.fail_closed('invalid_transition', 'already claimed');
    END IF;
    IF v_current.lifecycle = 'active' THEN
      IF v_replay_attempt IS NOT NULL
         AND v_replay_attempt IS DISTINCT FROM v_current.attempt_id THEN
        PERFORM core.fail_closed('stale_attempt', 'claim replay attempt');
      END IF;
      v_result := core.claim_rotate_active_attempt(
        v_tenant, v_work, v_dispatch, v_current, v_worker
      );
      PERFORM core.finish_idempotency(
        NULL, v_worker, 'worker.claims', p_idempotency_key, 200,
        core.claim_redact_for_idempotency(v_result), 'attempt', v_current.attempt_id
      );
      RETURN v_result;
    END IF;
  END IF;
  IF v_replay IS NOT NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'claim attempt is no longer active');
  END IF;
  IF v_work.lifecycle IS DISTINCT FROM 'queued' THEN
    PERFORM core.fail_closed('invalid_transition', v_work.lifecycle);
  END IF;

  IF EXISTS (SELECT 1 FROM core.processing_items WHERE tenant_id = v_tenant AND work_item_id = v_work.work_item_id) THEN
    UPDATE core.processing_items SET attempts = attempts + 1,state = 'processing',retry_at = NULL,version = version + 1
      WHERE tenant_id = v_tenant AND work_item_id = v_work.work_item_id AND state IN ('queued','retry') AND attempts < max_attempts AND dispatch_id = v_dispatch.dispatch_id AND (retry_at IS NULL OR retry_at <= core.now());
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','processing budget or state'); END IF;
  END IF;
  v_lease := core.now() + interval '15 minutes';
  v_token_secret := core.gen_bearer_secret_32();
  v_result := core.claim_assemble_resource(
    v_tenant,
    v_work,
    v_dispatch,
    p_attempt_id,
    v_work.generation,
    encode(v_token_secret, 'hex'),
    v_lease
  );
  INSERT INTO core.work_attempts (
    tenant_id, attempt_id, work_item_id, dispatch_id, worker_principal_id,
    generation, token_hash, lease_expires_at, lifecycle
  ) VALUES (
    v_tenant, p_attempt_id, v_work.work_item_id, v_dispatch.dispatch_id, v_worker,
    v_work.generation, core.hash_attempt_token(v_token_secret), v_lease, 'active'
  );
  UPDATE core.work_items
     SET lifecycle = 'claimed',
         current_attempt_id = p_attempt_id,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant
     AND work_item_id = v_work.work_item_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'running',
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_tenant
       AND run_id = v_work.run_id
       AND lifecycle IN ('accepted', 'queued');
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_tenant,
    gen_random_uuid(),
    'work.claimed',
    jsonb_build_object(
      'workItemId', v_work.work_item_id,
      'dispatchId', v_dispatch.dispatch_id,
      'attemptId', p_attempt_id,
      'generation', v_work.generation
    ),
    v_work.parent_shape,
    v_work.run_id,
    v_work.case_id,
    v_work.task_id,
    NULL,
    p_idempotency_key,
    NULL,
    NULL
  );
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.claims', p_idempotency_key, 201,
    core.claim_redact_for_idempotency(v_result), 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;

ALTER FUNCTION core.claim_assemble_resource(uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz) RENAME TO claim_assemble_without_processing;
CREATE FUNCTION core.claim_assemble_resource(p_tenant uuid,p_work core.work_items,p_dispatch core.queue_dispatches,p_attempt_id uuid,p_generation integer,p_token_hex text,p_lease timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_result jsonb; v core.processing_items;
BEGIN
 v_result := core.claim_assemble_without_processing(p_tenant,p_work,p_dispatch,p_attempt_id,p_generation,p_token_hex,p_lease);
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = p_tenant AND work_item_id = p_work.work_item_id;
 IF v.processing_id IS NOT NULL THEN
   v_result := v_result || jsonb_build_object('processing',jsonb_build_object('processingId',v.processing_id,
     'namespace',v.namespace,'contentSha256',encode(v.content_sha256,'hex'),
     'configurationSha256',encode(v.configuration_sha256,'hex'),'sourceArtifactId',v.source_artifact_id,'attempts',v.attempts,'maxAttempts',v.max_attempts));
 END IF;
 RETURN v_result;
END; $$;

CREATE OR REPLACE FUNCTION core.cmd_expire_stale_work_attempts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_new_dispatch uuid;
  v_source text;
  v_expired_count integer;
  v_expired_event_id uuid;
  v_dead_event_id uuid;
  v_signal_id uuid;
  v_attention_id uuid;
  v_signal_output text;
  v_case_id uuid;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_attempt IN
    SELECT attempt.*
      FROM core.work_attempts attempt
      JOIN core.work_items work
        ON work.tenant_id = attempt.tenant_id
       AND work.work_item_id = attempt.work_item_id
     WHERE attempt.lifecycle = 'active'
       AND attempt.lease_expires_at <= clock_timestamp()
       AND work.current_attempt_id = attempt.attempt_id
     ORDER BY attempt.lease_expires_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
     FOR UPDATE OF attempt SKIP LOCKED
  LOOP
    SELECT work.case_id INTO v_case_id
      FROM core.work_items work
     WHERE work.tenant_id = v_attempt.tenant_id
       AND work.work_item_id = v_attempt.work_item_id;
    IF v_case_id IS NOT NULL THEN
      PERFORM core.lock_case_for_tenant(v_attempt.tenant_id, v_case_id);
    END IF;
    SELECT * INTO v_work
      FROM core.work_items
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id
       AND current_attempt_id = v_attempt.attempt_id
     FOR UPDATE;
    IF v_work.work_item_id IS NULL THEN
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM core.processing_items WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id) THEN
      v_claimed := v_claimed || jsonb_build_array(core.processing_apply_outcome(v_attempt,'retry','lease_expired',NULL,true));
      CONTINUE;
    END IF;
    UPDATE core.executions
       SET lifecycle = 'interrupted',
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'running';
    UPDATE core.work_attempts
       SET lifecycle = 'expired',
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND attempt_id = v_attempt.attempt_id
       AND lifecycle = 'active';
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    SELECT count(*)::integer INTO v_expired_count
      FROM core.work_attempts attempt
      JOIN core.work_items work
        ON work.tenant_id = attempt.tenant_id
       AND work.work_item_id = attempt.work_item_id
     WHERE work.tenant_id = v_work.tenant_id
       AND work.root_work_item_id = v_work.root_work_item_id
       AND attempt.lifecycle = 'expired';
    v_source :=
      'worker:attempt.expired:' || v_attempt.attempt_id::text
      || ':' || v_attempt.generation::text;
    v_expired_event_id := gen_random_uuid();
    IF v_expired_count < 5 THEN
      UPDATE core.work_items
         SET lifecycle = 'queued',
             current_attempt_id = NULL,
             generation = generation + 1,
             version = version + 1,
             updated_at = clock_timestamp()
       WHERE tenant_id = v_attempt.tenant_id
         AND work_item_id = v_attempt.work_item_id
         AND current_attempt_id = v_attempt.attempt_id;
      v_new_dispatch := gen_random_uuid();
      PERFORM core.cmd_replace_dispatch(v_attempt.dispatch_id, v_new_dispatch);
      PERFORM core.append_work_shape_attributed_event(
        v_attempt.tenant_id, v_expired_event_id, 'attempt.expired',
        jsonb_build_object(
          'workItemId', v_work.work_item_id,
          'rootWorkItemId', v_work.root_work_item_id,
          'attemptId', v_attempt.attempt_id,
          'dispatchId', v_attempt.dispatch_id,
          'replacementDispatchId', v_new_dispatch,
          'generation', v_attempt.generation,
          'expirationCount', v_expired_count,
          'retryPolicyVersion', 1
        ),
        v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
        NULL, NULL, v_source, NULL
      );
      v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
        'attemptId', v_attempt.attempt_id,
        'replacementDispatchId', v_new_dispatch
      ));
      CONTINUE;
    END IF;
    UPDATE core.work_items
       SET lifecycle = 'dead',
           current_attempt_id = NULL,
           version = version + 1,
           updated_at = clock_timestamp()
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id
       AND current_attempt_id = v_attempt.attempt_id;
    UPDATE core.queue_dispatches
       SET lifecycle = 'obsolete'
     WHERE tenant_id = v_attempt.tenant_id
       AND dispatch_id = v_attempt.dispatch_id
       AND lifecycle IN ('pending', 'published');
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, v_expired_event_id, 'attempt.expired',
      jsonb_build_object(
        'workItemId', v_work.work_item_id,
        'rootWorkItemId', v_work.root_work_item_id,
        'attemptId', v_attempt.attempt_id,
        'dispatchId', v_attempt.dispatch_id,
        'generation', v_attempt.generation,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1,
        'exhausted', true
      ),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      NULL, NULL, v_source, NULL
    );
    v_dead_event_id := gen_random_uuid();
    PERFORM core.append_work_shape_attributed_event(
      v_attempt.tenant_id, v_dead_event_id, 'work.dead',
      jsonb_build_object(
        'workItemId', v_work.work_item_id,
        'rootWorkItemId', v_work.root_work_item_id,
        'attemptId', v_attempt.attempt_id,
        'dispatchId', v_attempt.dispatch_id,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1,
        'recoverability', 'requires_operator'
      ),
      v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
      NULL, NULL, 'work:dead:' || v_work.work_item_id::text, v_expired_event_id
    );
    v_signal_id := gen_random_uuid();
    v_signal_output := encode(sha256(convert_to(core.rfc8785_jsonb(
      jsonb_build_object(
        'rootWorkItemId', v_work.root_work_item_id,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1,
        'recoverability', 'requires_operator'
      )
    ), 'UTF8')), 'hex');
    PERFORM core.record_normalized_signal(
      v_work.tenant_id,
      v_signal_id,
      'work:exhausted:' || v_work.root_work_item_id::text || ':policy:1',
      'work.exhausted',
      1,
      'high',
      'requires_operator',
      jsonb_build_array(jsonb_build_object(
        'objectId', v_work.work_item_id,
        'roleName', 'affected'
      )),
      jsonb_strip_nulls(jsonb_build_object(
        'caseId', v_work.case_id,
        'taskId', v_work.task_id,
        'attemptId', v_attempt.attempt_id
      )),
      jsonb_build_object('eventId', v_expired_event_id),
      'WORK_RETRY_BUDGET_EXHAUSTED',
      jsonb_build_object(
        'rootWorkItemId', v_work.root_work_item_id,
        'expirationCount', v_expired_count,
        'retryPolicyVersion', 1
      ),
      jsonb_build_object(
        'sourceInputHash', v_signal_output,
        'normalizerKey', 'agentdb.work.exhaustion',
        'normalizerVersion', 1,
        'normalizerDigest', repeat('0', 64),
        'configurationDigest', repeat('0', 64),
        'outputHash', v_signal_output
      ),
      'internal',
      jsonb_build_object(
        'registryVersion', 1,
        'profileVersion', 1
      ),
      clock_timestamp()
    );
    IF v_work.case_id IS NOT NULL THEN
      v_attention_id := v_work.work_item_id;
      INSERT INTO core.attention_items (
        tenant_id, attention_id, case_id, reason, lifecycle
      ) VALUES (
        v_work.tenant_id, v_attention_id, v_work.case_id,
        'Dead work requires authorized redrive: ' || v_work.work_item_id::text,
        'open'
      )
      ON CONFLICT (tenant_id, attention_id) DO NOTHING;
      IF FOUND THEN
        PERFORM core.append_case_attributed_event(
          v_work.tenant_id, gen_random_uuid(), 'attention.requested',
          jsonb_build_object(
            'attentionId', v_attention_id,
            'workItemId', v_work.work_item_id,
            'reasonCode', 'dead_work'
          ),
          v_work.case_id, NULL,
          'work:dead:attention:' || v_work.work_item_id::text,
          v_dead_event_id
        );
      END IF;
    END IF;
    IF v_work.task_id IS NOT NULL THEN
      PERFORM core.evaluate_task_settlement_v1(
        v_work.tenant_id, v_work.task_id, v_work.work_item_id, v_dead_event_id
      );
    END IF;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'attemptId', v_attempt.attempt_id,
      'deadWorkItemId', v_work.work_item_id,
      'expirationCount', v_expired_count
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_claim_queue_outbox(
  p_limit integer,
  p_claimed_by text,
  p_token_hash bytea,
  p_lease_seconds integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_claimed_by IS NULL OR length(btrim(p_claimed_by)) = 0 OR length(p_claimed_by) > 128
     OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
    PERFORM core.fail_closed('validation_failed', 'outbox claim');
  END IF;
  WITH candidates AS (
    SELECT o.outbox_id
      FROM core.outbox_messages o
     WHERE o.destination = 'queue.publication'
       AND EXISTS (SELECT 1 FROM core.queue_dispatches d WHERE d.tenant_id = o.tenant_id
         AND d.dispatch_id = (o.payload->>'dispatchId')::uuid
         AND d.lifecycle IN ('pending','published') AND d.eligible_at <= core.now())
       AND (
         o.lifecycle = 'pending'
         OR (o.lifecycle = 'publishing' AND o.lease_expires_at <= clock_timestamp())
       )
     ORDER BY o.created_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 100)
     FOR UPDATE SKIP LOCKED
  ),
  updated AS (
    UPDATE core.outbox_messages o
       SET lifecycle = 'publishing',
           generation = o.generation + 1,
           claimed_by = p_claimed_by,
           claim_token_hash = p_token_hash,
           lease_expires_at = clock_timestamp()
             + make_interval(secs => LEAST(GREATEST(p_lease_seconds, 5), 3600)),
           updated_at = clock_timestamp()
      FROM candidates c
     WHERE o.outbox_id = c.outbox_id
       AND (
         o.lifecycle = 'pending'
         OR (o.lifecycle = 'publishing' AND o.lease_expires_at <= clock_timestamp())
       )
    RETURNING o.outbox_id, o.tenant_id, o.payload, o.generation
  )
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object(
      'outboxId', u.outbox_id,
      'tenantId', u.tenant_id,
      'payload', u.payload,
      'generation', u.generation
    )),
    '[]'::jsonb
  )
    INTO v_claimed
    FROM updated u;
  RETURN v_claimed;
END;
$$;

CREATE FUNCTION core.require_unmanaged_attempt(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM core.work_attempts a JOIN core.processing_items p USING(tenant_id,work_item_id) WHERE a.attempt_id = p_id) THEN
   PERFORM core.fail_closed('invalid_transition','processing outcome required'); END IF;
END; $$;

ALTER FUNCTION core.cmd_complete_attempt(uuid,integer,text,text,bytea) RENAME TO unmanaged_complete_attempt;
REVOKE ALL ON FUNCTION core.unmanaged_complete_attempt(uuid,integer,text,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_complete_attempt(p_id uuid,p_generation integer,p_sha text,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN PERFORM core.require_unmanaged_attempt(p_id); RETURN core.unmanaged_complete_attempt(p_id,p_generation,p_sha,p_key,p_hash); END; $$;
ALTER FUNCTION core.cmd_complete_attempt(uuid,integer,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_attempt(uuid,integer,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_attempt(uuid,integer,text,text,bytea) TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.cmd_fail_attempt(uuid,integer,text,bytea) RENAME TO unmanaged_fail_attempt;
REVOKE ALL ON FUNCTION core.unmanaged_fail_attempt(uuid,integer,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_fail_attempt(p_id uuid,p_generation integer,p_key text,p_hash bytea) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN PERFORM core.require_unmanaged_attempt(p_id); RETURN core.unmanaged_fail_attempt(p_id,p_generation,p_key,p_hash); END; $$;
ALTER FUNCTION core.cmd_fail_attempt(uuid,integer,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid,integer,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid,integer,text,bytea) TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.cmd_park_attempt(uuid,integer) RENAME TO unmanaged_park_attempt;
REVOKE ALL ON FUNCTION core.unmanaged_park_attempt(uuid,integer) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_park_attempt(p_id uuid,p_generation integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN PERFORM core.require_unmanaged_attempt(p_id); RETURN core.unmanaged_park_attempt(p_id,p_generation); END; $$;
ALTER FUNCTION core.cmd_park_attempt(uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid,integer) TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.processing_item_json(core.processing_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_item_json(core.processing_items) FROM PUBLIC,agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.processing_schedule(core.processing_items,timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_schedule(core.processing_items,timestamptz) FROM PUBLIC,agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.processing_apply_outcome(core.work_attempts,text,text,uuid,boolean,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_apply_outcome(core.work_attempts,text,text,uuid,boolean,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.require_unmanaged_attempt(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_unmanaged_attempt(uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.claim_assemble_resource(uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_assemble_resource(uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz) FROM PUBLIC,agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.get_processing_item(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_processing_item(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_processing_item(jsonb) TO agentdb_api;

ALTER FUNCTION core.lookup_processing_item(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lookup_processing_item(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lookup_processing_item(jsonb) TO agentdb_api;

ALTER FUNCTION core.lookup_intake_receipt(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lookup_intake_receipt(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lookup_intake_receipt(jsonb) TO agentdb_api;

ALTER FUNCTION core.get_discovery_checkpoint(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_discovery_checkpoint(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_discovery_checkpoint(jsonb) TO agentdb_api;

ALTER FUNCTION core.cmd_admit_processing_intake(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_admit_processing_intake(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_admit_processing_intake(jsonb,text,bytea) TO agentdb_api;

ALTER FUNCTION core.cmd_settle_processing_attempt(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_settle_processing_attempt(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_settle_processing_attempt(jsonb,text,bytea) TO agentdb_api;

ALTER FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) TO agentdb_api;

ALTER FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_put_discovery_checkpoint(jsonb,text,bytea) TO agentdb_api;

UPDATE core.component_versions SET version = '000113__durable_processing',recorded_at=now() WHERE component='schema';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
 SELECT jsonb_build_object('productVersion','0.1.0','apiVersion','0.1.0','schemaSurface','000113__durable_processing','queueSurface','12.27.0/37','sdkSurface','1/0.1.0','claimPayloadVersion',1);
$$;

UPDATE core.component_versions SET version = '0beefb8b2ecdf8686c71a4017cc275beef4b0e892edf3c140600c74251a84d1b',recorded_at=now() WHERE component='openapi';

-- Reconciliation replacements preserve managed scheduling and canonical lookup.
CREATE OR REPLACE FUNCTION core.cmd_replace_dispatch(p_old uuid, p_new uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_old core.queue_dispatches%ROWTYPE;
  v_existing core.queue_dispatches%ROWTYPE;
  v_job text;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  SELECT * INTO v_old FROM core.queue_dispatches WHERE dispatch_id = p_old FOR UPDATE;
  IF v_old.dispatch_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  IF v_old.lifecycle = 'obsolete' THEN
    SELECT * INTO v_existing
      FROM core.queue_dispatches
     WHERE supersedes_dispatch_id = p_old
       AND lifecycle IN ('pending', 'published')
     ORDER BY created_at DESC
     LIMIT 1;
    IF v_existing.dispatch_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'dispatchId', v_existing.dispatch_id,
        'supersedesDispatchId', p_old,
        'jobId', v_existing.job_id,
        'idempotent', true
      );
    END IF;
    PERFORM core.fail_closed('invalid_transition', 'dispatch already replaced');
  END IF;
  IF v_old.lifecycle NOT IN ('pending', 'published') THEN
    PERFORM core.fail_closed('invalid_transition', v_old.lifecycle);
  END IF;
  UPDATE core.queue_dispatches
     SET lifecycle = 'obsolete'
   WHERE tenant_id = v_old.tenant_id AND dispatch_id = p_old
     AND lifecycle IN ('pending', 'published');
  IF NOT FOUND THEN
    PERFORM core.fail_closed('conflict', 'dispatch replace race');
  END IF;
  v_job := core.queue_job_id(p_new);
  INSERT INTO core.queue_dispatches (
    tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle,
    supersedes_dispatch_id, eligible_at
  ) VALUES (
    v_old.tenant_id, p_new, v_old.work_item_id, v_old.queue_name, v_job, v_old.generation + 1,
    'pending', p_old, v_old.eligible_at
  );
  UPDATE core.processing_items SET dispatch_id = p_new, version = version + 1 WHERE tenant_id = v_old.tenant_id AND dispatch_id = p_old AND state IN ('queued','retry');
  PERFORM core.write_outbox_dest(
    v_old.tenant_id, 'queue.publication',
    jsonb_build_object(
      'kind', 'queue.publication', 'dispatchId', p_new, 'jobId', v_job,
      'queueName', v_old.queue_name, 'workItemId', v_old.work_item_id
    )
  );
  RETURN jsonb_build_object(
    'dispatchId', p_new, 'supersedesDispatchId', p_old, 'jobId', v_job
  );
END;
$$;
