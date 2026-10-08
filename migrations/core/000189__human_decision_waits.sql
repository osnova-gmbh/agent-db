-- SR-04: an attempt-bound human request has one immutable decision and one
-- deterministic continuation. The existing queue publication outbox is reused.

ALTER TABLE core.waits ALTER COLUMN case_id DROP NOT NULL;
ALTER TABLE core.waits ADD COLUMN run_id uuid;
ALTER TABLE core.waits ADD CONSTRAINT waits_parent_present_check
  CHECK (case_id IS NOT NULL OR run_id IS NOT NULL);
ALTER TABLE core.waits ADD CONSTRAINT waits_run_fk
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id);
ALTER TABLE core.attention_items ALTER COLUMN case_id DROP NOT NULL;
ALTER TABLE core.attention_items ADD COLUMN run_id uuid;
ALTER TABLE core.attention_items ADD CONSTRAINT attention_parent_present_check
  CHECK (case_id IS NOT NULL OR run_id IS NOT NULL);
ALTER TABLE core.attention_items ADD CONSTRAINT attention_run_fk
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs (tenant_id, run_id);

CREATE TABLE core.human_decision_requests (
  tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
  request_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  continuation_attempt_id uuid NOT NULL,
  continuation_generation integer NOT NULL CHECK (continuation_generation > 0),
  run_id uuid,
  case_id uuid,
  task_id uuid,
  operation_id text NOT NULL CHECK (char_length(operation_id) BETWEEN 1 AND 128),
  stable_key text NOT NULL CHECK (char_length(stable_key) BETWEEN 1 AND 256),
  request_sha256 bytea NOT NULL CHECK (octet_length(request_sha256) = 32),
  payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
  authorized_decider_id uuid NOT NULL REFERENCES core.principals(principal_id),
  expires_at timestamptz NOT NULL,
  installation_id uuid NOT NULL,
  agent_version_id uuid NOT NULL REFERENCES core.agent_versions(version_id),
  agent_manifest_sha256 bytea NOT NULL CHECK (octet_length(agent_manifest_sha256) = 32),
  package_pins jsonb NOT NULL CHECK (jsonb_typeof(package_pins) = 'array'),
  package_pins_sha256 bytea NOT NULL CHECK (octet_length(package_pins_sha256) = 32),
  wait_id uuid NOT NULL,
  attention_id uuid NOT NULL,
  successor_work_item_id uuid NOT NULL,
  successor_dispatch_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','approved','rejected','expired','cancelled','continued')),
  decided_at timestamptz,
  continued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, request_id),
  UNIQUE (tenant_id, work_item_id),
  UNIQUE (tenant_id, work_item_id, operation_id),
  UNIQUE (tenant_id, wait_id),
  UNIQUE (tenant_id, attention_id),
  UNIQUE (tenant_id, successor_work_item_id),
  UNIQUE (tenant_id, successor_dispatch_id),
  FOREIGN KEY (tenant_id, work_item_id) REFERENCES core.work_items(tenant_id, work_item_id),
  FOREIGN KEY (tenant_id, attempt_id) REFERENCES core.work_attempts(tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, continuation_attempt_id)
    REFERENCES core.work_attempts(tenant_id, attempt_id),
  FOREIGN KEY (tenant_id, run_id) REFERENCES core.runs(tenant_id, run_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases(tenant_id, case_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks(tenant_id, task_id),
  FOREIGN KEY (tenant_id, wait_id) REFERENCES core.waits(tenant_id, wait_id),
  FOREIGN KEY (tenant_id, attention_id) REFERENCES core.attention_items(tenant_id, attention_id)
);
ALTER TABLE core.human_decision_requests OWNER TO agentdb_owner;
REVOKE ALL ON core.human_decision_requests FROM PUBLIC;
GRANT SELECT ON core.human_decision_requests TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.human_decision_requests');
CREATE POLICY human_decision_requests_isolation ON core.human_decision_requests
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));

CREATE TABLE core.human_decision_receipts (
  tenant_id uuid NOT NULL,
  request_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject')),
  decision_key text NOT NULL CHECK (char_length(decision_key) BETWEEN 1 AND 256),
  decision_sha256 bytea NOT NULL CHECK (octet_length(decision_sha256) = 32),
  payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
  decider_id uuid NOT NULL REFERENCES core.principals(principal_id),
  agent_version_id uuid NOT NULL REFERENCES core.agent_versions(version_id),
  package_pins_sha256 bytea NOT NULL CHECK (octet_length(package_pins_sha256) = 32),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, request_id),
  FOREIGN KEY (tenant_id, request_id)
    REFERENCES core.human_decision_requests(tenant_id, request_id)
);
ALTER TABLE core.human_decision_receipts OWNER TO agentdb_owner;
REVOKE ALL ON core.human_decision_receipts FROM PUBLIC;
GRANT SELECT ON core.human_decision_receipts TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.human_decision_receipts');
CREATE POLICY human_decision_receipts_isolation ON core.human_decision_receipts
  USING (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user = 'agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER human_decision_receipts_immutable
  BEFORE UPDATE OR DELETE ON core.human_decision_receipts
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

CREATE FUNCTION core.human_decider_authorized(p_tenant uuid, p_decider uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
   SELECT 1 FROM core.principals principal
   JOIN core.memberships member ON member.principal_id=principal.principal_id
     AND member.tenant_id=p_tenant
   JOIN core.capability_grants grant_row ON grant_row.principal_id=principal.principal_id
     AND grant_row.tenant_id=p_tenant
   WHERE principal.principal_id=p_decider AND principal.status='active'
     AND member.revoked_at IS NULL AND member.valid_from<=core.now()
     AND (member.valid_until IS NULL OR member.valid_until>core.now())
     AND grant_row.revoked_at IS NULL AND grant_row.capability='human.decide'
     AND grant_row.scope='{}'::jsonb
 );
$$;
ALTER FUNCTION core.human_decider_authorized(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.human_decider_authorized(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.human_decision_json(p_request core.human_decision_requests)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object(
   'requestId',p_request.request_id,'workItemId',p_request.work_item_id,
   'attemptId',p_request.attempt_id,'generation',p_request.generation,
   'runId',p_request.run_id,'caseId',p_request.case_id,'taskId',p_request.task_id,
   'operationId',p_request.operation_id,'payloadSha256',encode(p_request.payload_sha256,'hex'),
   'authorizedDeciderId',p_request.authorized_decider_id,
   'expiresAt',p_request.expires_at,'agentVersionId',p_request.agent_version_id,
   'agentManifestSha256',encode(p_request.agent_manifest_sha256,'hex'),
   'packagePins',p_request.package_pins,
   'packagePinsSha256',encode(p_request.package_pins_sha256,'hex'),
   'waitId',p_request.wait_id,'attentionId',p_request.attention_id,
   'state',p_request.state,'successorWorkItemId',p_request.successor_work_item_id,
   'successorDispatchId',p_request.successor_dispatch_id));
$$;
ALTER FUNCTION core.human_decision_json(core.human_decision_requests) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.human_decision_json(core.human_decision_requests) FROM PUBLIC;

-- Close the owned wait and attention together when the decision cannot create a
-- continuation. The origin request and an existing immutable receipt remain.
CREATE FUNCTION core.close_human_decision(p_tenant uuid,p_request uuid,p_reason text)
RETURNS core.human_decision_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE request core.human_decision_requests%ROWTYPE;
BEGIN
  IF p_reason NOT IN ('rejected','expired','cancelled') THEN
    PERFORM core.fail_closed('validation_failed','human decision close reason');
  END IF;
  SELECT * INTO request FROM core.human_decision_requests
   WHERE tenant_id=p_tenant AND request_id=p_request FOR UPDATE;
  IF request.request_id IS NULL THEN PERFORM core.fail_closed('not_found','human decision'); END IF;
  IF request.state='continued' THEN RETURN request; END IF;
  IF p_reason='cancelled' AND request.state IN ('pending','approved') THEN
    UPDATE core.human_decision_requests SET state='cancelled'
     WHERE tenant_id=p_tenant AND request_id=p_request RETURNING * INTO request;
  ELSIF p_reason='expired' AND request.state='pending' THEN
    UPDATE core.human_decision_requests SET state='expired'
     WHERE tenant_id=p_tenant AND request_id=p_request RETURNING * INTO request;
  END IF;
  UPDATE core.waits SET lifecycle=CASE WHEN request.state='expired' THEN 'expired'
      ELSE 'cancelled' END,version=version+1,updated_at=core.now()
   WHERE tenant_id=p_tenant AND wait_id=request.wait_id AND lifecycle='pending';
  UPDATE core.attention_items SET lifecycle='resolved',version=version+1,updated_at=core.now()
   WHERE tenant_id=p_tenant AND attention_id=request.attention_id AND lifecycle='open';
  RETURN request;
END $$;
ALTER FUNCTION core.close_human_decision(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.close_human_decision(uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION core.cmd_request_human_decision(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_actor uuid:=core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE;
  v_origin core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_run core.runs%ROWTYPE;
  v_installation uuid;
  v_version uuid;
  v_manifest bytea;
  v_packages jsonb;
  v_request core.human_decision_requests%ROWTYPE;
  v_decider uuid;
  v_expiry timestamptz;
  v_payload bytea;
  v_replay jsonb;
  v_result jsonb;
  v_routes integer;
  v_route record;
  v_expected_manifest bytea;
BEGIN
  PERFORM core.require_scope('worker');
  IF jsonb_typeof(p)<>'object' OR p->>'operationId' !~ '^[a-z][a-z0-9._-]{1,127}$'
     OR p->>'payloadSha256' !~ '^[0-9a-f]{64}$'
     OR p->>'authorizedDeciderId' !~ '^[0-9a-f-]{36}$'
     OR p->>'expiresAt' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','human decision request');
  END IF;
  v_decider:=(p->>'authorizedDeciderId')::uuid;
  v_expiry:=(p->>'expiresAt')::timestamptz;
  v_payload:=decode(p->>'payloadSha256','hex');
  IF v_expiry>core.now()+interval '30 days' THEN
    PERFORM core.fail_closed('validation_failed','human decision expiry');
  END IF;
  v_attempt:=core.require_current_attempt(
    (p->>'attemptId')::uuid,(p->>'generation')::integer);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id
   FOR UPDATE;
  IF v_work.lifecycle<>'claimed' OR v_work.current_attempt_id IS DISTINCT FROM v_attempt.attempt_id
     OR v_work.case_id IS NULL AND v_work.run_id IS NULL THEN
    PERFORM core.fail_closed('stale_attempt','human decision work');
  END IF;
  IF EXISTS(SELECT 1 FROM core.processing_items WHERE tenant_id=v_work.tenant_id
      AND work_item_id=v_work.work_item_id) THEN
    PERFORM core.fail_closed('invalid_transition','processing requires outcome');
  END IF;
  IF NOT core.human_decider_authorized(v_attempt.tenant_id,v_decider)
     OR v_decider=v_actor THEN
    PERFORM core.fail_closed('permission_denied','human decider');
  END IF;
  IF v_work.run_id IS NOT NULL THEN
    SELECT * INTO v_run FROM core.runs
     WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id FOR SHARE NOWAIT;
    IF v_run.run_id IS NULL OR v_run.lifecycle NOT IN ('accepted','queued','running','waiting') THEN
      PERFORM core.fail_closed('invalid_transition','terminal run');
    END IF;
    v_installation:=v_run.installation_id;
    v_version:=v_run.version_id;
  ELSE
    v_routes:=0;
    FOR v_route IN
      SELECT installation.installation_id,installation.version_id,
        installation.manifest_sha256
      FROM core.agent_deployments deployment
      JOIN core.agent_installations installation
        ON installation.tenant_id=deployment.tenant_id
       AND installation.installation_id=deployment.installation_id
      JOIN core.deployment_pools pool ON pool.pool_id=deployment.pool_id
      JOIN core.pool_workers worker ON worker.pool_id=deployment.pool_id
      WHERE deployment.tenant_id=v_work.tenant_id
        AND deployment.pool_id=v_work.pool_id
        AND deployment.status='active' AND installation.status='active'
        AND pool.status='active' AND worker.status='active'
        AND worker.principal_id=v_actor
        AND deployment.version_id=installation.version_id
        AND pool.version_id=installation.version_id
        AND deployment.definition_id=installation.definition_id
        AND pool.definition_id=installation.definition_id
        AND pool.executable_sha256=installation.executable_sha256
        AND pool.manifest_sha256=installation.manifest_sha256
      FOR SHARE OF deployment,installation,pool,worker NOWAIT
    LOOP
      v_routes:=v_routes+1;
      v_installation:=v_route.installation_id;
      v_version:=v_route.version_id;
      v_expected_manifest:=v_route.manifest_sha256;
    END LOOP;
    IF v_routes IS DISTINCT FROM 1 THEN
      PERFORM core.fail_closed('ambiguous_route','human decision task cohort');
    END IF;
  END IF;
  SELECT manifest_sha256 INTO v_manifest FROM core.agent_versions
   WHERE version_id=v_version AND status='published';
  IF v_manifest IS NULL OR
     (v_expected_manifest IS NOT NULL AND v_manifest IS DISTINCT FROM v_expected_manifest) THEN
    PERFORM core.fail_closed('version_conflict','human decision agent pin');
  END IF;
  IF v_work.run_id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,
      'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.run_module_dependencies
     WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id;
  ELSE
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,
      'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.agent_installation_modules
     WHERE tenant_id=v_work.tenant_id AND installation_id=v_installation;
  END IF;
  IF v_work.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.cases WHERE tenant_id=v_work.tenant_id
      AND case_id=v_work.case_id AND lifecycle IN ('open','waiting') FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal case'); END IF;
    IF v_work.task_id IS NOT NULL THEN
      PERFORM 1 FROM core.tasks WHERE tenant_id=v_work.tenant_id
        AND task_id=v_work.task_id AND lifecycle IN ('ready','in_progress','waiting')
        FOR UPDATE NOWAIT;
      IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal task'); END IF;
    END IF;
  END IF;
  v_replay:=core.claim_idempotency(NULL,v_actor,'human.decision.request',p_key,p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id FOR UPDATE;
  IF v_request.request_id IS NOT NULL THEN
    IF v_request.operation_id IS DISTINCT FROM p->>'operationId'
       OR v_request.payload_sha256 IS DISTINCT FROM v_payload
       OR v_request.authorized_decider_id IS DISTINCT FROM v_decider
       OR v_request.expires_at IS DISTINCT FROM v_expiry
       OR v_request.installation_id IS DISTINCT FROM v_installation
       OR v_request.agent_version_id IS DISTINCT FROM v_version
       OR v_request.agent_manifest_sha256 IS DISTINCT FROM v_manifest
       OR v_request.package_pins IS DISTINCT FROM v_packages THEN
      PERFORM core.fail_closed('idempotency_conflict','human decision identity');
    END IF;
    IF v_request.attempt_id = v_attempt.attempt_id THEN
      IF v_request.stable_key IS DISTINCT FROM p_key
         OR v_request.request_sha256 IS DISTINCT FROM p_hash THEN
        PERFORM core.fail_closed('idempotency_conflict','human decision origin key');
      END IF;
    ELSE
      IF v_request.state IN ('continued','cancelled') THEN
        PERFORM core.fail_closed('invalid_transition','human decision closed');
      END IF;
      SELECT * INTO v_origin FROM core.work_attempts
       WHERE tenant_id=v_request.tenant_id AND attempt_id=v_request.attempt_id;
      IF v_origin.lifecycle IS DISTINCT FROM 'expired'
         OR v_origin.work_item_id IS DISTINCT FROM v_attempt.work_item_id
         OR v_origin.dispatch_id IS DISTINCT FROM v_attempt.dispatch_id
         OR v_origin.pgboss_job_id IS NULL
         OR v_origin.pgboss_retry_count IS NULL
         OR v_attempt.pgboss_job_id IS NULL
         OR v_attempt.pgboss_retry_count IS NULL
         OR v_origin.pgboss_job_id IS DISTINCT FROM v_attempt.pgboss_job_id
         OR v_origin.pgboss_retry_count >= v_attempt.pgboss_retry_count
         OR v_request.generation >= v_attempt.generation THEN
        PERFORM core.fail_closed('stale_attempt','human decision replacement');
      END IF;
      UPDATE core.human_decision_requests
         SET continuation_attempt_id=v_attempt.attempt_id,
             continuation_generation=v_attempt.generation
       WHERE tenant_id=v_request.tenant_id AND request_id=v_request.request_id
       RETURNING * INTO v_request;
    END IF;
  ELSE
    IF v_expiry<=core.now() THEN
      PERFORM core.fail_closed('validation_failed','human decision expiry');
    END IF;
    v_request.tenant_id:=v_work.tenant_id;
    v_request.request_id:=gen_random_uuid();
    v_request.work_item_id:=v_work.work_item_id;
    v_request.attempt_id:=v_attempt.attempt_id;
    v_request.generation:=v_attempt.generation;
    v_request.continuation_attempt_id:=v_attempt.attempt_id;
    v_request.continuation_generation:=v_attempt.generation;
    v_request.run_id:=v_work.run_id;
    v_request.case_id:=v_work.case_id;
    v_request.task_id:=v_work.task_id;
    v_request.operation_id:=p->>'operationId';
    v_request.stable_key:=p_key;
    v_request.request_sha256:=p_hash;
    v_request.payload_sha256:=v_payload;
    v_request.authorized_decider_id:=v_decider;
    v_request.expires_at:=v_expiry;
    v_request.installation_id:=v_installation;
    v_request.agent_version_id:=v_version;
    v_request.agent_manifest_sha256:=v_manifest;
    v_request.package_pins:=v_packages;
    v_request.package_pins_sha256:=sha256(convert_to(v_packages::text,'UTF8'));
    v_request.wait_id:=gen_random_uuid();
    v_request.attention_id:=gen_random_uuid();
    v_request.successor_work_item_id:=gen_random_uuid();
    v_request.successor_dispatch_id:=gen_random_uuid();
    INSERT INTO core.waits(tenant_id,wait_id,case_id,task_id,run_id,kind,
      due_at,mandatory,lifecycle)
    VALUES(v_work.tenant_id,v_request.wait_id,v_work.case_id,v_work.task_id,
      v_work.run_id,'human',v_expiry,true,'pending');
    INSERT INTO core.attention_items(tenant_id,attention_id,case_id,run_id,reason,lifecycle)
    VALUES(v_work.tenant_id,v_request.attention_id,v_work.case_id,v_work.run_id,
      'human decision: '||v_request.operation_id,'open');
    INSERT INTO core.human_decision_requests(
      tenant_id,request_id,work_item_id,attempt_id,generation,
      continuation_attempt_id,continuation_generation,run_id,case_id,
      task_id,operation_id,stable_key,request_sha256,payload_sha256,
      authorized_decider_id,expires_at,installation_id,agent_version_id,
      agent_manifest_sha256,package_pins,package_pins_sha256,wait_id,attention_id,
      successor_work_item_id,successor_dispatch_id
    ) VALUES (
      v_request.tenant_id,v_request.request_id,v_request.work_item_id,
      v_request.attempt_id,v_request.generation,
      v_request.continuation_attempt_id,v_request.continuation_generation,v_request.run_id,
      v_request.case_id,v_request.task_id,v_request.operation_id,
      v_request.stable_key,v_request.request_sha256,v_request.payload_sha256,
      v_request.authorized_decider_id,v_request.expires_at,v_request.installation_id,
      v_request.agent_version_id,v_request.agent_manifest_sha256,
      v_request.package_pins,v_request.package_pins_sha256,v_request.wait_id,
      v_request.attention_id,v_request.successor_work_item_id,
      v_request.successor_dispatch_id
    ) RETURNING * INTO v_request;
    IF v_work.case_id IS NOT NULL THEN
      UPDATE core.cases SET lifecycle='waiting',version=version+1,updated_at=core.now()
       WHERE tenant_id=v_work.tenant_id AND case_id=v_work.case_id AND lifecycle='open';
      UPDATE core.tasks SET lifecycle='waiting',version=version+1,updated_at=core.now()
       WHERE tenant_id=v_work.tenant_id AND task_id=v_work.task_id
         AND lifecycle='in_progress';
    END IF;
  END IF;
  v_result:=core.human_decision_json(v_request);
  PERFORM core.finish_idempotency(NULL,v_actor,'human.decision.request',p_key,
    201,v_result,'human-decision',v_request.request_id);
  RETURN v_result;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','human decision parent changing');
END $$;
ALTER FUNCTION core.cmd_request_human_decision(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_request_human_decision(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_request_human_decision(jsonb,text,bytea) TO agentdb_api;

-- Both the decider and the park path call this in their own SQL transaction.
-- Work is locked before the request in both paths; parent locks never wait.
CREATE FUNCTION core.wake_human_decision(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_request core.human_decision_requests%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_dispatch core.queue_dispatches%ROWTYPE;
  v_run core.runs%ROWTYPE;
  v_version uuid;
  v_manifest bytea;
  v_packages jsonb;
  v_created jsonb;
BEGIN
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE request_id=p_request_id;
  IF v_request.request_id IS NULL THEN
    PERFORM core.fail_closed('not_found','human decision');
  END IF;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v_request.tenant_id AND work_item_id=v_request.work_item_id
   FOR UPDATE NOWAIT;
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=v_request.tenant_id AND request_id=p_request_id FOR UPDATE;
  IF v_work.work_item_id IS NULL OR v_work.run_id IS DISTINCT FROM v_request.run_id
     OR v_work.case_id IS DISTINCT FROM v_request.case_id
     OR v_work.task_id IS DISTINCT FROM v_request.task_id THEN
    PERFORM core.fail_closed('version_conflict','human decision lineage');
  END IF;
  IF v_request.state='continued' THEN
    RETURN core.human_decision_json(v_request);
  END IF;
  IF v_work.lifecycle IN ('dead','settled') OR EXISTS(
      SELECT 1 FROM core.runs WHERE tenant_id=v_request.tenant_id
        AND run_id=v_request.run_id AND lifecycle='cancelled') THEN
    v_request:=core.close_human_decision(v_request.tenant_id,v_request.request_id,'cancelled');
    RETURN core.human_decision_json(v_request);
  END IF;
  IF v_request.state='pending' AND v_request.expires_at<=core.now() THEN
    UPDATE core.human_decision_requests SET state='expired'
     WHERE tenant_id=v_request.tenant_id AND request_id=p_request_id
     RETURNING * INTO v_request;
  END IF;
  IF v_work.lifecycle<>'parked' THEN
    RETURN core.human_decision_json(v_request);
  END IF;
  IF v_work.generation IS DISTINCT FROM v_request.continuation_generation THEN
    PERFORM core.fail_closed('version_conflict','human decision continuation generation');
  END IF;
  IF v_request.state IN ('rejected','expired','cancelled') THEN
    v_request:=core.close_human_decision(v_request.tenant_id,v_request.request_id,v_request.state);
    UPDATE core.work_items SET lifecycle='dead',current_attempt_id=NULL,
      version=version+1,updated_at=core.now()
     WHERE tenant_id=v_request.tenant_id AND work_item_id=v_work.work_item_id
       AND lifecycle='parked';
    UPDATE core.runs SET lifecycle='failed',version=version+1,updated_at=core.now()
     WHERE tenant_id=v_request.tenant_id AND run_id=v_request.run_id
       AND lifecycle IN ('accepted','queued','running','waiting');
    UPDATE core.tasks SET lifecycle='failed',version=version+1,updated_at=core.now()
     WHERE tenant_id=v_request.tenant_id AND task_id=v_request.task_id
       AND lifecycle IN ('ready','in_progress','waiting');
    IF v_request.case_id IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM core.waits WHERE tenant_id=v_request.tenant_id
          AND case_id=v_request.case_id AND lifecycle='pending') THEN
      UPDATE core.cases SET lifecycle='open',version=version+1,updated_at=core.now()
       WHERE tenant_id=v_request.tenant_id AND case_id=v_request.case_id
         AND lifecycle='waiting';
    END IF;
    RETURN core.human_decision_json(v_request);
  END IF;
  IF v_request.state<>'approved' THEN
    RETURN core.human_decision_json(v_request);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM core.human_decision_receipts receipt
      WHERE receipt.tenant_id=v_request.tenant_id
        AND receipt.request_id=v_request.request_id AND receipt.decision='approve'
        AND receipt.payload_sha256=v_request.payload_sha256
        AND receipt.agent_version_id=v_request.agent_version_id
        AND receipt.package_pins_sha256=v_request.package_pins_sha256
        AND receipt.decider_id=v_request.authorized_decider_id) THEN
    PERFORM core.fail_closed('permission_denied','human decision receipt');
  END IF;
  IF v_request.run_id IS NOT NULL THEN
    SELECT * INTO v_run FROM core.runs WHERE tenant_id=v_request.tenant_id
      AND run_id=v_request.run_id FOR SHARE NOWAIT;
    IF v_run.run_id IS NULL OR v_run.lifecycle NOT IN
      ('accepted','queued','running','waiting') THEN
      PERFORM core.fail_closed('invalid_transition','terminal run');
    END IF;
    v_version:=v_run.version_id;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,
      'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.run_module_dependencies
     WHERE tenant_id=v_request.tenant_id AND run_id=v_request.run_id;
  ELSE
    SELECT version_id INTO v_version FROM core.agent_installations
     WHERE tenant_id=v_request.tenant_id
       AND installation_id=v_request.installation_id
       AND status IN ('active','retained');
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,
      'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.agent_installation_modules
     WHERE tenant_id=v_request.tenant_id
       AND installation_id=v_request.installation_id;
  END IF;
  SELECT manifest_sha256 INTO v_manifest FROM core.agent_versions
   WHERE version_id=v_version;
  IF v_version IS DISTINCT FROM v_request.agent_version_id
     OR v_manifest IS DISTINCT FROM v_request.agent_manifest_sha256
     OR v_packages IS DISTINCT FROM v_request.package_pins THEN
    PERFORM core.fail_closed('version_conflict','human decision pins');
  END IF;
  IF v_request.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.cases WHERE tenant_id=v_request.tenant_id
      AND case_id=v_request.case_id AND lifecycle IN ('open','waiting')
      FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal case'); END IF;
    IF v_request.task_id IS NOT NULL THEN
      PERFORM 1 FROM core.tasks WHERE tenant_id=v_request.tenant_id
        AND task_id=v_request.task_id AND lifecycle IN ('ready','in_progress','waiting')
        FOR UPDATE NOWAIT;
      IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal task'); END IF;
    END IF;
  END IF;
  SELECT * INTO v_attempt FROM core.work_attempts
   WHERE tenant_id=v_request.tenant_id AND attempt_id=v_request.continuation_attempt_id
     AND work_item_id=v_request.work_item_id AND generation=v_request.continuation_generation
     AND lifecycle='parked';
  SELECT * INTO v_checkpoint FROM core.checkpoints
   WHERE tenant_id=v_request.tenant_id
     AND checkpoint_id=v_work.resume_checkpoint_id
     AND attempt_id=v_attempt.attempt_id AND format_version=2
     AND payload->>'format'='agentdb.checkpoint.v2';
  IF v_attempt.attempt_id IS NULL OR v_checkpoint.checkpoint_id IS NULL
     OR v_work.prior_execution_id IS DISTINCT FROM v_checkpoint.execution_id
     OR v_checkpoint.execution_id IS DISTINCT FROM
       core.latest_attempt_execution_id(v_request.tenant_id,v_attempt.attempt_id) THEN
    PERFORM core.fail_closed('completion_requirements_unmet','human decision checkpoint');
  END IF;
  PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
  SELECT * INTO v_dispatch FROM core.queue_dispatches
   WHERE tenant_id=v_request.tenant_id AND dispatch_id=v_attempt.dispatch_id
     AND work_item_id=v_work.work_item_id FOR UPDATE NOWAIT;
  IF v_dispatch.dispatch_id IS NULL OR v_dispatch.lifecycle<>'obsolete' THEN
    PERFORM core.fail_closed('completion_requirements_unmet','human decision dispatch');
  END IF;
  UPDATE core.waits SET lifecycle='satisfied',version=version+1,updated_at=core.now()
   WHERE tenant_id=v_request.tenant_id AND wait_id=v_request.wait_id
     AND lifecycle='pending';
  IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM core.waits
      WHERE tenant_id=v_request.tenant_id AND wait_id=v_request.wait_id
        AND lifecycle='satisfied') THEN
    PERFORM core.fail_closed('version_conflict','human wait'); END IF;
  UPDATE core.attention_items SET lifecycle='resolved',version=version+1,
    updated_at=core.now()
   WHERE tenant_id=v_request.tenant_id AND attention_id=v_request.attention_id
     AND lifecycle='open';
  IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM core.attention_items
      WHERE tenant_id=v_request.tenant_id AND attention_id=v_request.attention_id
        AND lifecycle='resolved') THEN
    PERFORM core.fail_closed('version_conflict','human attention'); END IF;
  IF EXISTS(SELECT 1 FROM core.waits w WHERE w.tenant_id=v_request.tenant_id
      AND w.lifecycle='pending' AND w.mandatory
      AND (v_request.case_id IS NOT NULL AND w.case_id=v_request.case_id
        AND (w.task_id IS NULL OR w.task_id=v_request.task_id)
        OR v_request.case_id IS NULL AND w.run_id=v_request.run_id)) THEN
    -- The approval and its receipt are durable even while another wait holds
    -- the parked work. The authorized decider can repeat wake after that wait.
    RETURN core.human_decision_json(v_request);
  END IF;
  IF v_request.case_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM core.waits WHERE tenant_id=v_request.tenant_id
      AND case_id=v_request.case_id AND lifecycle='pending') THEN
    UPDATE core.cases SET lifecycle='open',version=version+1,updated_at=core.now()
     WHERE tenant_id=v_request.tenant_id AND case_id=v_request.case_id
       AND lifecycle='waiting';
  END IF;
  v_created:=core.create_work_with_dispatch(
    v_request.tenant_id,v_request.successor_work_item_id,
    v_request.successor_dispatch_id,v_work.parent_shape,v_work.run_id,
    v_work.case_id,v_work.task_id,v_work.pool_id,v_work.generation+1,
    v_work.root_work_item_id,v_work.work_item_id,v_dispatch.dispatch_id,
    v_checkpoint.checkpoint_id,v_checkpoint.execution_id,
    jsonb_strip_nulls(jsonb_build_object('runId',v_work.run_id,
      'taskId',v_work.task_id,'humanDecisionId',v_request.request_id)),
    'parked');
  PERFORM core.append_work_shape_attributed_event(
    v_request.tenant_id,gen_random_uuid(),'work.resumed',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId',v_request.successor_work_item_id,
      'dispatchId',v_request.successor_dispatch_id,
      'checkpointId',v_checkpoint.checkpoint_id,
      'rootWorkItemId',v_created->>'rootWorkItemId',
      'supersedesWorkItemId',v_work.work_item_id,
      'priorExecutionId',v_checkpoint.execution_id,
      'humanDecisionId',v_request.request_id)),
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,
    NULL,'human-decision:'||v_request.request_id::text,NULL,NULL);
  UPDATE core.human_decision_requests SET state='continued',
    continued_at=core.now()
   WHERE tenant_id=v_request.tenant_id AND request_id=v_request.request_id
   RETURNING * INTO v_request;
  RETURN core.human_decision_json(v_request);
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','human decision changing');
END $$;
ALTER FUNCTION core.wake_human_decision(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.wake_human_decision(uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_decide_human(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_tenant uuid:=core.current_tenant_id();
  v_actor uuid:=core.current_principal_id();
  v_request core.human_decision_requests%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_receipt core.human_decision_receipts%ROWTYPE;
  v_replay jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay:=core.claim_idempotency(v_tenant,v_actor,'human.decision.record',p_key,p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF jsonb_typeof(p)<>'object' OR p->>'decision' NOT IN ('approve','reject')
     OR p->>'operationId' IS NULL
     OR p->>'payloadSha256' !~ '^[0-9a-f]{64}$'
     OR p->>'agentVersionId' !~ '^[0-9a-f-]{36}$'
     OR p->>'packagePinsSha256' !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('validation_failed','human decision');
  END IF;
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=v_tenant AND request_id=(p->>'requestId')::uuid;
  IF v_request.request_id IS NULL THEN PERFORM core.fail_closed('not_found','human decision'); END IF;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v_tenant AND work_item_id=v_request.work_item_id FOR UPDATE NOWAIT;
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=v_tenant AND request_id=v_request.request_id FOR UPDATE;
  IF v_actor IS DISTINCT FROM v_request.authorized_decider_id
     OR NOT core.human_decider_authorized(v_tenant,v_actor) THEN
    PERFORM core.fail_closed('permission_denied','human decider');
  END IF;
  IF p->>'operationId' IS DISTINCT FROM v_request.operation_id
     OR decode(p->>'payloadSha256','hex') IS DISTINCT FROM v_request.payload_sha256
     OR (p->>'agentVersionId')::uuid IS DISTINCT FROM v_request.agent_version_id
     OR decode(p->>'packagePinsSha256','hex') IS DISTINCT FROM v_request.package_pins_sha256 THEN
    PERFORM core.fail_closed('version_conflict','human decision pins or payload');
  END IF;
  SELECT * INTO v_receipt FROM core.human_decision_receipts
   WHERE tenant_id=v_tenant AND request_id=v_request.request_id;
  IF v_receipt.request_id IS NOT NULL THEN
    IF v_receipt.decision IS DISTINCT FROM p->>'decision'
       OR v_receipt.decision_key IS DISTINCT FROM p_key
       OR v_receipt.decision_sha256 IS DISTINCT FROM p_hash
       OR v_receipt.decider_id IS DISTINCT FROM v_actor THEN
      PERFORM core.fail_closed('idempotency_conflict','human decision receipt');
    END IF;
    v_result:=core.human_decision_json(v_request)||
      jsonb_build_object('decision',v_receipt.decision);
    PERFORM core.finish_idempotency(v_tenant,v_actor,'human.decision.record',p_key,
      200,v_result,'human-decision',v_request.request_id);
    RETURN v_result;
  END IF;
  IF v_request.state<>'pending' OR v_request.expires_at<=core.now() THEN
    PERFORM core.fail_closed('invalid_transition','human decision closed or expired');
  END IF;
  IF v_work.lifecycle NOT IN ('claimed','parked') THEN
    PERFORM core.fail_closed('invalid_transition','human decision work terminal');
  END IF;
  IF v_request.run_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM core.runs WHERE tenant_id=v_tenant AND run_id=v_request.run_id
        AND lifecycle IN ('accepted','queued','running','waiting')) THEN
    PERFORM core.fail_closed('invalid_transition','human decision run terminal');
  END IF;
  IF v_request.case_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM core.cases WHERE tenant_id=v_tenant AND case_id=v_request.case_id
        AND lifecycle IN ('open','waiting')) THEN
    PERFORM core.fail_closed('invalid_transition','human decision case terminal');
  END IF;
  IF v_request.task_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM core.tasks WHERE tenant_id=v_tenant AND task_id=v_request.task_id
        AND lifecycle IN ('ready','in_progress','waiting')) THEN
    PERFORM core.fail_closed('invalid_transition','human decision task terminal');
  END IF;
  INSERT INTO core.human_decision_receipts(tenant_id,request_id,decision,
    decision_key,decision_sha256,payload_sha256,decider_id,agent_version_id,
    package_pins_sha256)
  VALUES(v_tenant,v_request.request_id,p->>'decision',p_key,p_hash,
    v_request.payload_sha256,v_actor,v_request.agent_version_id,
    v_request.package_pins_sha256);
  UPDATE core.human_decision_requests SET
    state=CASE WHEN p->>'decision'='approve' THEN 'approved' ELSE 'rejected' END,
    decided_at=core.now()
   WHERE tenant_id=v_tenant AND request_id=v_request.request_id;
  v_result:=core.wake_human_decision(v_request.request_id)||
    jsonb_build_object('decision',p->>'decision');
  PERFORM core.finish_idempotency(v_tenant,v_actor,'human.decision.record',p_key,
    200,v_result,'human-decision',v_request.request_id);
  RETURN v_result;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','human decision changing');
END $$;
ALTER FUNCTION core.cmd_decide_human(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_decide_human(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_decide_human(jsonb,text,bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_wake_human_decision(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_request core.human_decision_requests%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=core.current_tenant_id() AND request_id=p_request_id;
  IF v_request.request_id IS NULL THEN PERFORM core.fail_closed('not_found','human decision'); END IF;
  -- Match decide/wake's work-then-request lock order. Authorization must use
  -- the locked state, or a concurrent approval could follow an admin check.
  PERFORM 1 FROM core.work_items WHERE tenant_id=v_request.tenant_id
    AND work_item_id=v_request.work_item_id FOR UPDATE NOWAIT;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','human decision work'); END IF;
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=core.current_tenant_id() AND request_id=p_request_id FOR UPDATE;
  IF NOT (
    (core.current_principal_id() = v_request.authorized_decider_id
      AND core.human_decider_authorized(v_request.tenant_id,core.current_principal_id()))
    OR (v_request.state IN ('pending','expired') AND v_request.expires_at<=core.now()
      AND EXISTS(SELECT 1 FROM core.memberships member
        WHERE member.tenant_id=v_request.tenant_id
          AND member.principal_id=core.current_principal_id()
          AND member.role_name='tenant_admin' AND member.revoked_at IS NULL
          AND member.valid_from<=core.now()
          AND (member.valid_until IS NULL OR member.valid_until>core.now())))
  ) THEN
    PERFORM core.fail_closed('permission_denied','human decider');
  END IF;
  RETURN core.wake_human_decision(p_request_id);
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','human decision changing');
END $$;
ALTER FUNCTION core.cmd_wake_human_decision(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_wake_human_decision(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_wake_human_decision(uuid) TO agentdb_api;

-- Existing generic completion endpoints cannot satisfy a decision-bound wait,
-- resolve its attention, or resume its parked predecessor without a receipt.
ALTER FUNCTION core.cmd_finish_wait(uuid,text,text,bytea)
  RENAME TO cmd_finish_wait_before_human_decision;
REVOKE ALL ON FUNCTION core.cmd_finish_wait_before_human_decision(uuid,text,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_finish_wait(p_wait uuid,p_lifecycle text,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM core.human_decision_requests
      WHERE wait_id=p_wait) THEN
    PERFORM core.fail_closed('permission_denied','decision-bound wait');
  END IF;
  RETURN core.cmd_finish_wait_before_human_decision(p_wait,p_lifecycle,p_key,p_hash);
END $$;
ALTER FUNCTION core.cmd_finish_wait(uuid,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_wait(uuid,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_wait(uuid,text,text,bytea)
  TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.cmd_resolve_attention(uuid,text,bytea)
  RENAME TO cmd_resolve_attention_before_human_decision;
REVOKE ALL ON FUNCTION core.cmd_resolve_attention_before_human_decision(uuid,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_resolve_attention(p_attention uuid,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM core.human_decision_requests
      WHERE attention_id=p_attention) THEN
    PERFORM core.fail_closed('permission_denied','decision-bound attention');
  END IF;
  RETURN core.cmd_resolve_attention_before_human_decision(p_attention,p_key,p_hash);
END $$;
ALTER FUNCTION core.cmd_resolve_attention(uuid,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resolve_attention(uuid,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resolve_attention(uuid,text,bytea)
  TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea)
  RENAME TO cmd_resume_task_before_human_decision;
REVOKE ALL ON FUNCTION core.cmd_resume_task_before_human_decision(uuid,uuid,uuid,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_resume_task(p_work uuid,p_dispatch uuid,p_task uuid,
  p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM core.human_decision_requests request
      WHERE request.tenant_id=core.current_tenant_id()
        AND request.task_id=p_task AND request.state<>'continued') THEN
    PERFORM core.fail_closed('permission_denied','decision-bound continuation');
  END IF;
  RETURN core.cmd_resume_task_before_human_decision(
    p_work,p_dispatch,p_task,p_key,p_hash);
END $$;
ALTER FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea)
  TO agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.guard_human_decision_attempt_success() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.lifecycle='succeeded' AND OLD.lifecycle IS DISTINCT FROM 'succeeded'
     AND EXISTS(SELECT 1 FROM core.human_decision_requests request
       WHERE request.tenant_id=OLD.tenant_id
         AND request.work_item_id=OLD.work_item_id
         AND request.state<>'continued') THEN
    PERFORM core.fail_closed('completion_requirements_unmet','human decision pending continuation');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_human_decision_attempt_success() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_human_decision_attempt_success() FROM PUBLIC;
CREATE TRIGGER work_attempt_human_decision_success_guard
  BEFORE UPDATE OF lifecycle ON core.work_attempts
  FOR EACH ROW EXECUTE FUNCTION core.guard_human_decision_attempt_success();

CREATE FUNCTION core.human_decision_for_park(p_attempt uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE request core.human_decision_requests%ROWTYPE;
BEGIN
  SELECT request_row.* INTO request FROM core.work_attempts attempt
    JOIN core.human_decision_requests request_row
      ON request_row.tenant_id=attempt.tenant_id
     AND request_row.work_item_id=attempt.work_item_id
   WHERE attempt.attempt_id=p_attempt FOR UPDATE OF request_row;
  IF request.request_id IS NULL THEN RETURN NULL; END IF;
  IF request.continuation_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt','human decision reassertion required');
  END IF;
  RETURN request.request_id;
END $$;
ALTER FUNCTION core.human_decision_for_park(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.human_decision_for_park(uuid) FROM PUBLIC;

-- The established park predicate only sees case/task waits. A run-shaped
-- human request has no case, so include its own pending run wait.
CREATE OR REPLACE FUNCTION core.unmanaged_park_attempt(
  p_attempt_id uuid,p_generation integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_waiting boolean:=false;
  v_execution_id uuid;
BEGIN
  v_attempt:=core.require_current_attempt(p_attempt_id,p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id FOR UPDATE;
  SELECT c.* INTO v_checkpoint FROM core.checkpoints c
   WHERE c.tenant_id=v_attempt.tenant_id AND c.attempt_id=p_attempt_id
     AND c.format_version=2 AND c.payload->>'format'='agentdb.checkpoint.v2'
   ORDER BY c.created_at DESC,c.checkpoint_id DESC LIMIT 1;
  IF v_checkpoint.checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('completion_requirements_unmet','checkpoint v2 required');
  END IF;
  v_execution_id:=core.latest_attempt_execution_id(v_attempt.tenant_id,p_attempt_id);
  IF v_execution_id IS NULL OR v_checkpoint.execution_id IS DISTINCT FROM v_execution_id THEN
    PERFORM core.fail_closed('completion_requirements_unmet','current checkpoint v2 required');
  END IF;
  SELECT EXISTS(SELECT 1 FROM core.waits wait_row
   WHERE wait_row.tenant_id=v_work.tenant_id AND wait_row.lifecycle='pending'
     AND ((v_work.case_id IS NOT NULL AND
       (wait_row.case_id=v_work.case_id OR wait_row.task_id=v_work.task_id))
       OR (v_work.case_id IS NULL AND wait_row.kind='human'
         AND wait_row.run_id=v_work.run_id))) INTO v_waiting;
  UPDATE core.work_attempts SET lifecycle='parked',version=version+1,updated_at=core.now()
   WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt_id;
  IF v_waiting THEN
    UPDATE core.work_items SET lifecycle='parked',current_attempt_id=NULL,
      version=version+1,updated_at=core.now()
     WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id;
    UPDATE core.queue_dispatches SET lifecycle='obsolete'
     WHERE tenant_id=v_attempt.tenant_id AND dispatch_id=v_attempt.dispatch_id;
  ELSE
    UPDATE core.work_items SET lifecycle='queued',current_attempt_id=NULL,
      generation=generation+1,version=version+1,updated_at=core.now()
     WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id;
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id,gen_random_uuid(),'work.parked',
    jsonb_strip_nulls(jsonb_build_object('workItemId',v_work.work_item_id,
      'dispatchId',v_attempt.dispatch_id,'attemptId',p_attempt_id,
      'checkpointId',v_checkpoint.checkpoint_id,'waiting',v_waiting,
      'executionId',v_execution_id)),
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,
    v_execution_id,NULL,NULL,NULL);
  RETURN jsonb_build_object('attemptId',p_attempt_id,'lifecycle','parked',
    'checkpointId',v_checkpoint.checkpoint_id,'waiting',v_waiting);
END $$;
ALTER FUNCTION core.unmanaged_park_attempt(uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.unmanaged_park_attempt(uuid,integer)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- The park transaction itself wakes an earlier approval after the exact v2
-- checkpoint has been bound. A later approval uses the same wake function.
ALTER FUNCTION core.cmd_park_attempt(uuid,integer,uuid)
  RENAME TO cmd_park_attempt_before_human_decision;
REVOKE ALL ON FUNCTION core.cmd_park_attempt_before_human_decision(uuid,integer,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_park_attempt(p_attempt uuid,p_generation integer,p_checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb; v_request uuid;
BEGIN
  v_result:=core.cmd_park_attempt_before_human_decision(
    p_attempt,p_generation,p_checkpoint);
  v_request:=core.human_decision_for_park(p_attempt);
  IF v_request IS NOT NULL THEN
    v_result:=v_result||jsonb_build_object('humanDecision',
      core.wake_human_decision(v_request));
  END IF;
  RETURN v_result;
END $$;
ALTER FUNCTION core.cmd_park_attempt(uuid,integer,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid,integer,uuid)
  TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.queue_park_attempt(uuid,integer,text,uuid)
  RENAME TO queue_park_attempt_before_human_decision;
REVOKE ALL ON FUNCTION core.queue_park_attempt_before_human_decision(uuid,integer,text,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.queue_park_attempt(p_attempt uuid,p_generation integer,
  p_token text,p_checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb; v_request uuid;
BEGIN
  v_result:=core.queue_park_attempt_before_human_decision(
    p_attempt,p_generation,p_token,p_checkpoint);
  v_request:=core.human_decision_for_park(p_attempt);
  IF v_request IS NOT NULL THEN
    v_result:=v_result||jsonb_build_object('humanDecision',
      core.wake_human_decision(v_request));
  END IF;
  RETURN v_result;
END $$;
ALTER FUNCTION core.queue_park_attempt(uuid,integer,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_park_attempt(uuid,integer,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_park_attempt(uuid,integer,text,uuid)
  TO agentdb_queue_api;

-- Run cancellation is finalized only after the fetched queue jobs are settled.
-- Close the decision's owned wait/attention in that same transaction.
ALTER FUNCTION core.queue_finalize_run_cancel(uuid)
  RENAME TO queue_finalize_run_cancel_before_human_decision;
REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel_before_human_decision(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_finalize_run_cancel(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE request record;
BEGIN
  PERFORM core.queue_finalize_run_cancel_before_human_decision(p_run);
  FOR request IN SELECT tenant_id,request_id FROM core.human_decision_requests
    WHERE run_id=p_run AND state<>'continued' ORDER BY request_id LOOP
    PERFORM core.close_human_decision(request.tenant_id,request.request_id,'cancelled');
  END LOOP;
END $$;
ALTER FUNCTION core.queue_finalize_run_cancel(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finalize_run_cancel(uuid) TO agentdb_queue_api;

UPDATE core.component_versions SET version='000189__human_decision_waits',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions
  SET version='68491961d1f64352fa5c440f92f89b2b298ecac67ea8b48c9b735b983b95ae4d',
      recorded_at=clock_timestamp() WHERE component='openapi';
UPDATE core.component_versions SET version='1/0.1.8',
  recorded_at=clock_timestamp() WHERE component='sdk';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('productVersion','0.1.0','apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37','sdkSurface','1/0.1.8',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
