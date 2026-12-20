CREATE FUNCTION core.resolve_worker_credential(p_digest bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior_scope text := core.current_scope();
  result jsonb;
BEGIN
  PERFORM set_config('agentdb.scope','platform',true);
  result := (SELECT jsonb_build_object('workerPrincipalId',w.principal_id,'tenantId',w.tenant_id,'workerId',w.worker_id,'poolId',w.pool_id)
    FROM core.pool_workers w JOIN core.deployment_pools p USING(tenant_id,pool_id)
    JOIN core.principals a ON a.principal_id=w.principal_id JOIN core.tenants t USING(tenant_id)
    WHERE w.token_sha256=p_digest AND w.status='active' AND w.revoked_at IS NULL
      AND a.status='active' AND p.lifecycle='active' AND t.lifecycle='active'
      AND EXISTS (SELECT FROM core.agent_deployments d WHERE d.tenant_id=w.tenant_id
                  AND d.pool_id=w.pool_id AND d.lifecycle='active'));
  PERFORM set_config('agentdb.scope',coalesce(prior_scope,''),true);
  RETURN result;
END;
$$;
ALTER FUNCTION core.resolve_worker_credential(bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_worker_credential(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.resolve_worker_credential(bytea) TO agentdb_api;

CREATE FUNCTION core.installation_packages(p_tenant uuid, p_inst uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',m.module_key,
      'version',m.module_version,'artifactSha256',m.artifact_sha256) ORDER BY m.module_key),'[]')
    FROM core.agent_installation_modules b JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    WHERE b.tenant_id=p_tenant AND b.installation_id=p_inst AND m.status='active');
END;
$$;
ALTER FUNCTION core.installation_packages(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.installation_packages(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.installation_packages(uuid, uuid) TO agentdb_api;

CREATE FUNCTION core.get_module_readiness(p_inst uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  deployment record;
  failures jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT i.tenant_id,i.version_id,i.lifecycle,d.deployment_id,d.pool_id INTO deployment
    FROM core.agent_installations i JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    JOIN core.deployment_pools p USING(tenant_id,pool_id)
    WHERE i.installation_id=p_inst AND i.lifecycle IN ('active','retained')
      AND d.lifecycle IN ('active','draining') AND p.lifecycle='active'
      AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
      AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id);
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','worker installation'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',module_key,'code','module_inactive',
    'message','Required module is inactive') ORDER BY module_key),'[]') INTO failures
    FROM core.agent_installation_modules JOIN core.tenant_module_installations USING(tenant_id,module_key)
    WHERE tenant_id=deployment.tenant_id AND installation_id=p_inst AND status <> 'active';
  RETURN jsonb_build_object('ready',failures='[]'::jsonb,'installationId',p_inst,
    'agentVersionId',deployment.version_id,'deploymentId',deployment.deployment_id,
    'poolId',deployment.pool_id,'cohortStatus',deployment.lifecycle,
    'runtimeContinuationFormats',jsonb_build_array('cogit.runtime.continuation.v1','cogit.runtime.continuation.v2'),
    'databasePackages',core.installation_packages(deployment.tenant_id,p_inst),'failures',failures);
END;
$$;
ALTER FUNCTION core.get_module_readiness(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_readiness(uuid) TO agentdb_api;

CREATE FUNCTION core.get_module_dependencies(p_attempt uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT jsonb_build_object('agentVersionId',r.version_id,'runId',r.run_id,'installationId',r.installation_id,
    'databasePackages',core.installation_packages(r.tenant_id,r.installation_id)) INTO result
    FROM core.work_attempts a JOIN core.runs r USING(tenant_id,run_id)
    WHERE a.tenant_id=core.current_tenant_id() AND a.attempt_id=p_attempt;
  RETURN result;
END;
$$;
ALTER FUNCTION core.get_module_dependencies(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_dependencies(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_dependencies(uuid, text) TO agentdb_api;

CREATE FUNCTION core.worker_queue_names(p_pool uuid)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  names text[];
BEGIN
  PERFORM core.require_scope('worker');
  SELECT array_agg(DISTINCT d.queue_name ORDER BY d.queue_name) INTO names
    FROM core.pool_workers w JOIN core.agent_deployments d USING(tenant_id,pool_id)
    JOIN core.deployment_pools p USING(tenant_id,pool_id)
    WHERE w.pool_id=p_pool AND w.principal_id=core.current_principal_id()
      AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id)
      AND w.status='active' AND w.revoked_at IS NULL AND p.lifecycle='active' AND d.lifecycle='active';
  IF names IS NULL THEN PERFORM core.fail_closed('permission_denied','pool membership'); END IF;
  RETURN names;
END;
$$;
ALTER FUNCTION core.worker_queue_names(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_queue_names(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.worker_queue_names(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_replay_claim(p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  replay core.idempotency_records%ROWTYPE;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO replay FROM core.idempotency_records
    WHERE tenant_id=core.current_tenant_id() AND principal_id=core.current_principal_id()
      AND operation='queue_claim' AND idempotency_key=p_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF replay.request_sha256 <> p_hash THEN PERFORM core.fail_closed('idempotency_conflict','claim'); END IF;
  -- Keep bearer material out of idempotency records. Reissue only for the
  -- same active lease and worker, invalidating the previous attempt bearer.
  IF replay.status <> 'completed' THEN PERFORM core.fail_closed('conflict','claim in progress'); END IF;
  DECLARE
    token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  BEGIN
    UPDATE core.work_attempts SET attempt_token_sha256=sha256(convert_to(token,'UTF8'))
      WHERE tenant_id=replay.tenant_id AND attempt_id=replay.resource_id AND lifecycle='active'
        AND lease_expires_at>clock_timestamp() AND worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid;
    IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','claim expired'); END IF;
    RETURN jsonb_set(replay.response,'{token}',to_jsonb(token)) ||
      CASE WHEN replay.response ? 'delivery' THEN
        jsonb_build_object('delivery',(replay.response->'delivery')||jsonb_build_object('token',token))
      ELSE '{}'::jsonb END;
  END;
END;
$$;
ALTER FUNCTION core.queue_replay_claim(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_claim(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_claim(text, bytea) TO agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.verify_worker_attempt(
  p_attempt_id uuid,
  p_attempt_token_sha256 bytea,
  p_worker_principal_id uuid,
  p_bind_tenant boolean
)
RETURNS TABLE (
  tenant_id uuid,
  attempt_id uuid,
  work_item_id uuid,
  run_id uuid,
  generation integer,
  lease_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row record;
BEGIN
  SELECT wa.tenant_id, wa.attempt_id, wa.work_item_id, wa.run_id, wa.generation,
         wa.lease_expires_at
    INTO v_row
    FROM core.work_attempts wa
    LEFT JOIN core.pool_workers pw
      ON pw.tenant_id = wa.tenant_id AND pw.worker_id = wa.worker_id
   WHERE wa.attempt_id = p_attempt_id
     AND wa.attempt_token_sha256 = p_attempt_token_sha256
     AND (nullif(current_setting('agentdb.worker_id',true),'') IS NULL
          OR wa.worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid)
     AND wa.lifecycle = 'active'
     AND wa.lease_expires_at > clock_timestamp()
     AND (
       wa.worker_id IS NULL
       OR (
         p_worker_principal_id IS NOT NULL
         AND pw.principal_id = p_worker_principal_id
         AND pw.revoked_at IS NULL
         AND pw.status <> 'revoked'
       )
     );
  IF NOT FOUND THEN
    RETURN;
  END IF;
  PERFORM set_config('agentdb.attempt_id',p_attempt_id::text,true);
  IF p_bind_tenant THEN
    PERFORM set_config('agentdb.scope', 'worker', true);
    PERFORM set_config('agentdb.tenant_id', v_row.tenant_id::text, true);
  END IF;
  tenant_id := v_row.tenant_id;
  attempt_id := v_row.attempt_id;
  work_item_id := v_row.work_item_id;
  run_id := v_row.run_id;
  generation := v_row.generation;
  lease_expires_at := v_row.lease_expires_at;
  RETURN NEXT;
END;
$$;

CREATE FUNCTION core.recovery_mode()
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  RETURN (SELECT mode FROM core.recovery_state WHERE state_key='singleton');
END;
$$;
ALTER FUNCTION core.recovery_mode() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.recovery_mode() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.recovery_mode() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_read_recovery_mode()
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  RETURN core.recovery_mode();
END;
$$;
ALTER FUNCTION core.cmd_read_recovery_mode() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_read_recovery_mode() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_read_recovery_mode() TO agentdb_coordinator;

CREATE FUNCTION core.queue_require_recovery_active()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.recovery_mode() IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied','recovery freeze');
  END IF;
END;
$$;
ALTER FUNCTION core.queue_require_recovery_active() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_require_recovery_active() FROM PUBLIC;
GRANT USAGE ON SCHEMA core TO agentdb_queue_coordinator;
GRANT EXECUTE ON FUNCTION core.queue_require_recovery_active() TO agentdb_api, agentdb_queue_api, agentdb_queue_coordinator;

CREATE FUNCTION core.live_worker_attempt(p_attempt uuid, p_generation integer)
RETURNS core.work_attempts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT wa.* INTO a FROM core.work_attempts wa JOIN core.pool_workers w USING(tenant_id,worker_id)
   WHERE wa.tenant_id=core.current_tenant_id() AND wa.attempt_id=p_attempt
     AND wa.attempt_id=nullif(current_setting('agentdb.attempt_id',true),'')::uuid
     AND wa.generation=p_generation AND wa.lifecycle='active' AND wa.lease_expires_at>clock_timestamp()
     AND w.principal_id=core.current_principal_id() AND w.revoked_at IS NULL AND w.status='active'
     AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id)
   FOR UPDATE OF wa;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','worker lease'); END IF;
  RETURN a;
END;
$$;
ALTER FUNCTION core.live_worker_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.live_worker_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.live_worker_attempt(uuid, integer) TO agentdb_owner;

CREATE FUNCTION core.cmd_heartbeat_attempt(p_attempt uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt,p_generation);
BEGIN
  UPDATE core.work_attempts SET heartbeat_at=clock_timestamp(),lease_expires_at=clock_timestamp()+interval '60 seconds'
   WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
  RETURN jsonb_build_object('attemptId',p_attempt,'generation',p_generation,'lifecycle','active','alive',true);
END;
$$;
ALTER FUNCTION core.cmd_heartbeat_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_heartbeat_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_heartbeat_attempt(uuid, integer) TO agentdb_api, agentdb_queue_api;

CREATE FUNCTION core.cmd_start_execution(p_execution uuid, p_attempt uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt,p_generation);
BEGIN
  IF EXISTS(SELECT FROM core.executions WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt AND status='running') THEN
    PERFORM core.fail_closed('invalid_transition','execution already running');
  END IF;
  INSERT INTO core.executions(tenant_id,execution_id,run_id,work_item_id,attempt_id,generation,config_fingerprint)
    SELECT a.tenant_id,p_execution,a.run_id,a.work_item_id,p_attempt,p_generation,config_fingerprint
      FROM core.runs WHERE tenant_id=a.tenant_id AND run_id=a.run_id;
  RETURN jsonb_build_object('executionId',p_execution,'attemptId',p_attempt,'lifecycle','running');
END;
$$;
ALTER FUNCTION core.cmd_start_execution(uuid, uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_start_execution(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_start_execution(uuid, uuid, integer) TO agentdb_api;

CREATE FUNCTION core.live_worker_execution(p_execution uuid, p_generation integer)
RETURNS core.executions
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id=core.current_tenant_id()
    AND execution_id=p_execution AND generation=p_generation AND status='running';
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','execution'); END IF;
  PERFORM core.live_worker_attempt(e.attempt_id,p_generation);
  RETURN e;
END;
$$;
ALTER FUNCTION core.live_worker_execution(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.live_worker_execution(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.live_worker_execution(uuid, integer) TO agentdb_owner;

CREATE FUNCTION core.cmd_finish_execution(p_execution uuid, p_generation integer, p_state text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution,p_generation);
BEGIN
  IF p_state NOT IN ('succeeded','failed','interrupted') THEN PERFORM core.fail_closed('validation_failed','lifecycle'); END IF;
  UPDATE core.executions SET status=CASE WHEN p_state='interrupted' THEN 'cancelled' ELSE p_state END,finished_at=clock_timestamp()
    WHERE tenant_id=e.tenant_id AND execution_id=p_execution AND status='running';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','execution'); END IF;
  RETURN jsonb_build_object('executionId',p_execution,'attemptId',e.attempt_id,'lifecycle',p_state);
END;
$$;
ALTER FUNCTION core.cmd_finish_execution(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_execution(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_execution(uuid, integer, text) TO agentdb_api;

CREATE FUNCTION core.cmd_record_evidence(p_execution uuid, p_generation integer, p_sha text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution,p_generation);
  result jsonb;
BEGIN
  SELECT jsonb_build_object('executionId',p_execution,'artifactId',artifact_id,'sha256',p_sha) INTO result
    FROM core.artifacts WHERE tenant_id=e.tenant_id AND work_item_id=e.work_item_id
      AND content_sha256=core.require_sha256(p_sha) AND status='finalized' AND metadata->>'executionId'=p_execution::text
    ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','evidence artifact'); END IF;
  PERFORM core.record_tenant_event(e.tenant_id,'execution.evidence',result);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_record_evidence(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_evidence(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_evidence(uuid, integer, text) TO agentdb_api;

CREATE FUNCTION core.cmd_create_checkpoint(p_id uuid, p_execution uuid, p_generation integer, p_state jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution,p_generation);
BEGIN
  INSERT INTO core.checkpoints(tenant_id,checkpoint_id,run_id,work_item_id,attempt_id,generation,state,state_sha256)
    VALUES(e.tenant_id,p_id,e.run_id,e.work_item_id,e.attempt_id,p_generation,p_state,sha256(convert_to(p_state::text,'UTF8')));
  RETURN jsonb_build_object('checkpointId',p_id,'executionId',p_execution,'format','agentdb.checkpoint.v2');
END;
$$;
ALTER FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) TO agentdb_api;

CREATE FUNCTION core.cmd_complete_attempt(p_attempt uuid, p_generation integer, p_sha text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt,p_generation);
  result jsonb;
BEGIN
  PERFORM core.require_sha256(p_sha);
  result := core.claim_idempotency(a.tenant_id,core.current_principal_id(),'attempt.completed',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  UPDATE core.work_attempts SET lifecycle='completed',finished_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
  UPDATE core.work_items SET lifecycle='settled',settlement_kind='completed',updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id;
  UPDATE core.runs SET lifecycle='succeeded',finished_at=clock_timestamp(),
    version=version+1,updated_at=clock_timestamp(),output=jsonb_build_object('sha256',p_sha)
    WHERE tenant_id=a.tenant_id AND run_id=a.run_id;
  result:=jsonb_build_object('attemptId',p_attempt,'generation',p_generation,'lifecycle','completed','runId',a.run_id);
  PERFORM core.record_tenant_event(a.tenant_id,'attempt.completed',result);
  PERFORM core.finish_idempotency(a.tenant_id,core.current_principal_id(),'attempt.completed',p_key,200,result,'attempt',p_attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) TO agentdb_api, agentdb_queue_api;

CREATE FUNCTION core.cmd_fail_attempt(p_attempt uuid, p_generation integer, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt,p_generation);
  result jsonb;
BEGIN

  result := core.claim_idempotency(a.tenant_id,core.current_principal_id(),'attempt.failed',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  UPDATE core.work_attempts SET lifecycle='failed',finished_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
  UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed',updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id;
  UPDATE core.runs SET lifecycle='failed',finished_at=clock_timestamp(),
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND run_id=a.run_id;
  result:=jsonb_build_object('attemptId',p_attempt,'generation',p_generation,'lifecycle','failed','runId',a.run_id);
  PERFORM core.record_tenant_event(a.tenant_id,'attempt.failed',result);
  PERFORM core.finish_idempotency(a.tenant_id,core.current_principal_id(),'attempt.failed',p_key,200,result,'attempt',p_attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_park_attempt(p_attempt uuid, p_generation integer, p_checkpoint uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt,p_generation);
  prior_id uuid;
BEGIN
  SELECT e.execution_id INTO prior_id FROM core.checkpoints c JOIN core.executions e USING(tenant_id,attempt_id,generation)
    WHERE c.tenant_id=a.tenant_id AND c.attempt_id=p_attempt AND c.checkpoint_id=p_checkpoint
    ORDER BY e.started_at DESC LIMIT 1;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','checkpoint'); END IF;
  UPDATE core.work_attempts SET lifecycle='parked',finished_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
  UPDATE core.work_items SET lifecycle='parked',updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id;
  UPDATE core.runs SET lifecycle='waiting',version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND run_id=a.run_id;
  RETURN jsonb_build_object('attemptId',p_attempt,'lifecycle','parked','checkpointId',p_checkpoint,
    'priorExecutionId',prior_id,'waiting',true);
END;
$$;
ALTER FUNCTION core.cmd_park_attempt(uuid, integer, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid, integer, uuid) TO agentdb_api;

CREATE FUNCTION core.queue_park_attempt(p_attempt uuid, p_generation integer, p_token text, p_checkpoint uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  RETURN core.cmd_park_attempt(p_attempt,p_generation,p_checkpoint);
END;
$$;
ALTER FUNCTION core.queue_park_attempt(uuid, integer, text, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_park_attempt(uuid, integer, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_park_attempt(uuid, integer, text, uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_fail_attempt(p_attempt uuid, p_generation integer, p_token text, p_reason text, p_artifact uuid, p_retry boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  a core.work_attempts;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  a := core.live_worker_attempt(p_attempt,p_generation);
  IF p_artifact IS NOT NULL AND NOT EXISTS(SELECT FROM core.artifacts WHERE tenant_id=a.tenant_id
      AND artifact_id=p_artifact AND work_item_id=a.work_item_id AND status='finalized') THEN
    PERFORM core.fail_closed('not_found','result artifact');
  END IF;
  UPDATE core.work_attempts SET error_code=p_reason WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
  IF p_retry THEN
    UPDATE core.work_items SET lifecycle='queued',generation=generation+1,updated_at=clock_timestamp()
      WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id AND attempt_count<max_attempts;
    IF FOUND THEN
      UPDATE core.work_attempts SET lifecycle='failed',finished_at=clock_timestamp()
        WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
      RETURN jsonb_build_object('attemptId',p_attempt,'lifecycle','failed','generation',p_generation);
    END IF;
  END IF;
  RETURN core.cmd_fail_attempt(p_attempt,p_generation,p_attempt::text,sha256(uuid_send(p_attempt)));
END;
$$;
ALTER FUNCTION core.queue_fail_attempt(uuid, integer, text, text, uuid, boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fail_attempt(uuid, integer, text, text, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_fail_attempt(uuid, integer, text, text, uuid, boolean) TO agentdb_queue_api;

CREATE FUNCTION core.cmd_get_claim_artifact(p_attempt uuid, p_artifact uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT core.artifact_resource(ar)||jsonb_build_object('handle',ar.storage_handle) INTO result
    FROM core.artifacts ar JOIN core.work_attempts wa USING(tenant_id,work_item_id,run_id)
    WHERE wa.tenant_id=core.current_tenant_id() AND wa.attempt_id=p_attempt AND ar.artifact_id=p_artifact
      AND ar.status='finalized' AND wa.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,wa.worker_id);
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','claim artifact'); END IF;
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) TO agentdb_api;

CREATE FUNCTION core.cmd_allocate_execution_artifact(p_execution uuid, p_generation integer, p_media text, p_sha text, p_size bigint, p_key text, p_hash bytea, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
  result jsonb;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id=core.current_tenant_id() AND execution_id=p_execution;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','execution'); END IF;
  PERFORM core.bind_worker_attempt(e.attempt_id,p_token);
  PERFORM core.live_worker_execution(p_execution,p_generation);

  PERFORM set_config('agentdb.scope','tenant',true);
  result := core.cmd_allocate_artifact_upload(gen_random_uuid(),p_media,'internal',p_sha,p_size,p_key,p_hash);
  PERFORM set_config('agentdb.scope','worker',true);
  UPDATE core.artifacts SET work_item_id=e.work_item_id,run_id=e.run_id,
    metadata=metadata||jsonb_build_object('executionId',p_execution)
    WHERE tenant_id=e.tenant_id AND artifact_id=(result->>'uploadId')::uuid
      AND coalesce(metadata->>'executionId',p_execution::text)=p_execution::text;
  IF NOT FOUND THEN PERFORM core.fail_closed('idempotency_conflict','execution'); END IF;
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) TO agentdb_api;

CREATE FUNCTION core.cmd_finalize_execution_artifact(p_execution uuid, p_generation integer, p_upload uuid, p_sha text, p_size bigint, p_key text, p_hash bytea, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
  result jsonb;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id=core.current_tenant_id() AND execution_id=p_execution;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','execution'); END IF;
  PERFORM core.bind_worker_attempt(e.attempt_id,p_token);
  PERFORM core.live_worker_execution(p_execution,p_generation);
  IF NOT EXISTS(SELECT FROM core.artifacts WHERE tenant_id=e.tenant_id AND artifact_id=p_upload
      AND metadata->>'executionId'=p_execution::text) THEN PERFORM core.fail_closed('not_found','execution upload'); END IF;
  PERFORM set_config('agentdb.scope','tenant',true);
  result := core.cmd_finalize_artifact_upload(p_upload,p_upload,p_sha,p_size,p_key,p_hash);
  PERFORM set_config('agentdb.scope','worker',true);

  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) TO agentdb_api;

CREATE FUNCTION core.cmd_get_execution_artifact_upload(p_execution uuid, p_upload uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  e core.executions;
  result jsonb;
BEGIN
  SELECT * INTO e FROM core.executions WHERE tenant_id=core.current_tenant_id() AND execution_id=p_execution;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','execution'); END IF;
  PERFORM core.bind_worker_attempt(e.attempt_id,p_token);
  PERFORM core.live_worker_execution(p_execution,e.generation);
  IF NOT EXISTS(SELECT FROM core.artifacts WHERE tenant_id=e.tenant_id AND artifact_id=p_upload
      AND metadata->>'executionId'=p_execution::text) THEN PERFORM core.fail_closed('not_found','execution upload'); END IF;
  PERFORM set_config('agentdb.scope','tenant',true);
  result := core.get_artifact_upload(p_upload);
  PERFORM set_config('agentdb.scope','worker',true);

  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) TO agentdb_api;


ALTER TABLE core.work_items ADD COLUMN job_id uuid;
ALTER TABLE core.work_attempts ADD COLUMN delivery_generation integer;
CREATE FUNCTION core.queue_bind_job(p_dispatch uuid, p_job uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  UPDATE core.work_items SET job_id=p_job WHERE tenant_id=core.current_tenant_id() AND work_item_id=p_dispatch
    AND lifecycle='queued' AND job_id IS NULL;
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','dispatch'); END IF;
END;
$$;
ALTER FUNCTION core.queue_bind_job(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_job(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_job(uuid, uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_admission_target(p_dispatch uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  item core.work_items;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO item FROM core.work_items WHERE tenant_id=core.current_tenant_id() AND work_item_id=p_dispatch FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','dispatch'); END IF;
  IF item.lifecycle<>'queued' THEN PERFORM core.fail_closed('invalid_transition','settled dispatch'); END IF;
  RETURN jsonb_build_object('queueName',item.queue_name,'dispatchId',p_dispatch,'businessKey',p_dispatch::text,
     'jobId',item.job_id,'retryLimit',item.max_attempts-1,'retryDelay',1);
END;
$$;
ALTER FUNCTION core.queue_admission_target(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_admission_target(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_admission_target(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.cmd_claim_work(p_attempt uuid, p_dispatch uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id',true),'')::uuid;
  item core.work_items;
  route jsonb;
  result jsonb;
  token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  deadline timestamptz := clock_timestamp()+interval '60 seconds';
BEGIN
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  SELECT wi.* INTO item FROM core.work_items wi JOIN core.runs r USING(tenant_id,run_id,definition_id)
    JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id,queue_name)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    WHERE wi.tenant_id=t AND w.worker_id=worker AND w.principal_id=actor AND w.status='active'
      AND w.revoked_at IS NULL AND d.lifecycle='active' AND wi.lifecycle='queued'
      AND wi.available_at<=clock_timestamp() AND wi.attempt_count<wi.max_attempts
      AND (wi.work_item_id=p_dispatch OR (p_dispatch IS NULL AND wi.job_id IS NULL))
    ORDER BY wi.priority DESC,wi.available_at,wi.created_at LIMIT 1 FOR UPDATE OF wi SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('installationId',i.installation_id,'definitionId',i.definition_id,'versionId',i.version_id,
      'deploymentId',d.deployment_id,'poolId',d.pool_id,'agentPrincipalId',i.principal_id,
      'executableSha256',encode(v.artifact_digest,'hex'),'manifestSha256',v.config_fingerprint->>'manifestSha256') INTO route
    FROM core.runs r JOIN core.agent_installations i USING(tenant_id,definition_id,installation_id,version_id)
    JOIN core.agent_versions v USING(tenant_id,definition_id,version_id)
    JOIN core.agent_deployments d USING(tenant_id,definition_id,installation_id)
    WHERE r.tenant_id=t AND r.run_id=item.run_id AND d.lifecycle='active' AND i.lifecycle='active';
  IF route IS NULL THEN PERFORM core.fail_closed('invalid_transition','cohort'); END IF;
  result := core.claim_idempotency(t,actor,'queue_claim',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.work_attempts(tenant_id,attempt_id,work_item_id,run_id,worker_id,generation,attempt_token_sha256,lease_expires_at)
    VALUES(t,p_attempt,item.work_item_id,item.run_id,worker,item.generation,sha256(convert_to(token,'UTF8')),deadline);
  UPDATE core.work_items SET lifecycle='claimed',attempt_count=attempt_count+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND work_item_id=item.work_item_id;
  UPDATE core.runs SET lifecycle='running',started_at=coalesce(started_at,clock_timestamp()),updated_at=clock_timestamp()
    WHERE tenant_id=t AND run_id=item.run_id;
  result := jsonb_build_object('contractVersion','agentdb.claim-resource.v2','tenantId',t,'tenantDerived',true,
    'principalId',route->'agentPrincipalId','effectiveCapabilities','[]'::jsonb,'route',route,
    'workItemId',item.work_item_id,'dispatchId',item.work_item_id,'attemptId',p_attempt,'generation',item.generation,
    'token',token,'leaseExpiresAt',deadline,'runId',item.run_id,'parentShape','run',
    'parents',jsonb_build_object('parentShape','run','runId',item.run_id),
    'input',item.payload->'input','context',item.payload->'context','release',item.payload->'release');
  PERFORM core.finish_idempotency(t,actor,'queue_claim',p_key,201,result-'token','attempt',p_attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_work(uuid, uuid, text, bytea) TO agentdb_api;

CREATE FUNCTION core.queue_claim_delivery(p_dispatch uuid, p_job uuid, p_retry integer, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  attempt uuid := gen_random_uuid();
  result jsonb;
BEGIN
  IF NOT EXISTS(SELECT FROM core.work_items WHERE tenant_id=t AND work_item_id=p_dispatch AND job_id=p_job) THEN
    PERFORM core.fail_closed('not_found','job');
  END IF;
  result := core.cmd_claim_work(attempt,p_dispatch,p_key,p_hash);
  IF result IS NULL THEN PERFORM core.fail_closed('stale_attempt','delivery'); END IF;
  UPDATE core.work_attempts SET delivery_generation=p_retry WHERE tenant_id=t AND attempt_id=attempt;
  result := result||jsonb_build_object('delivery',jsonb_build_object('contractVersion','pgboss-1','jobId',p_job,
    'deliveryGeneration',p_retry,'businessKey',p_dispatch::text,'attemptId',attempt,'token',result->'token'));
  PERFORM core.finish_idempotency(t,core.current_principal_id(),'queue_claim',p_key,201,
    (result-'token')#-'{delivery,token}','attempt',attempt);
  RETURN result;
END;
$$;
ALTER FUNCTION core.queue_claim_delivery(uuid, uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_delivery(uuid, uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_delivery(uuid, uuid, integer, text, bytea) TO agentdb_queue_api;

CREATE FUNCTION core.queue_delivery_target(p_attempt uuid, p_principal uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  target jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT jsonb_build_object('queueName',wi.queue_name,'jobId',wi.job_id,'attemptGeneration',wa.generation,
    'expirationDeadline',wa.lease_expires_at,'heartbeatDeadline',wa.lease_expires_at) INTO target
    FROM core.work_attempts wa JOIN core.work_items wi USING(tenant_id,work_item_id)
    WHERE wa.tenant_id=core.current_tenant_id() AND wa.attempt_id=p_attempt
      AND core.current_principal_id()=p_principal AND wi.job_id IS NOT NULL;
  RETURN target;
END;
$$;
ALTER FUNCTION core.queue_delivery_target(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_delivery_target(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_delivery_target(uuid, uuid, text) TO agentdb_queue_api;
