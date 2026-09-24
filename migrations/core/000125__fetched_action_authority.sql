-- A provider attempt is one fetched pg-boss delivery, not an SQL-polled row.
ALTER TABLE core.action_attempts ADD COLUMN pgboss_job_id uuid;
ALTER TABLE core.action_attempts ADD COLUMN pgboss_retry_count integer;
ALTER TABLE core.action_attempts ADD CONSTRAINT action_attempt_queue_generation_check
  CHECK (pgboss_retry_count IS NULL OR pgboss_retry_count>=0);
CREATE UNIQUE INDEX action_attempt_delivery_uidx ON core.action_attempts
  (pgboss_job_id,pgboss_retry_count) WHERE pgboss_job_id IS NOT NULL;

-- The two legacy claim bodies below retain their provider ownership checks,
-- but only consider the exact action selected by a fetched queue job.

CREATE OR REPLACE FUNCTION core.cmd_claim_action_dispatch(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_action core.actions%ROWTYPE;
  v_attempt uuid;
  v_generation integer;
  v_resource text; v_token text;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_action IN
    SELECT a.*
      FROM core.actions a
     WHERE a.tenant_id=NULLIF(current_setting('agentdb.action_target_tenant',true),'')::uuid
       AND a.action_id=NULLIF(current_setting('agentdb.action_target_id',true),'')::uuid
       AND a.lifecycle IN ('prepared', 'approved', 'retry_authorized')
       AND ((a.input_artifact_id IS NULL AND NOT EXISTS(SELECT 1 FROM core.provider_account_resources c WHERE c.tenant_id=a.tenant_id AND c.provider=a.provider AND c.credential_account=a.credential_account))
         OR (a.input_artifact_id IS NOT NULL AND EXISTS(SELECT 1 FROM core.provider_account_resources c WHERE c.tenant_id=a.tenant_id AND c.provider=a.provider AND c.credential_account=a.credential_account AND NOT EXISTS(SELECT 1 FROM core.provider_resource_ownership r WHERE r.resource_key=c.resource_key))))
     ORDER BY a.created_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    v_resource:=NULL; v_token:=NULL;
    IF v_action.input_artifact_id IS NOT NULL THEN
      SELECT resource_key INTO v_resource FROM core.provider_account_resources WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider AND credential_account=v_action.credential_account;
      IF v_resource IS NULL THEN CONTINUE; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(v_resource,2));
      IF EXISTS(SELECT 1 FROM core.provider_resource_ownership WHERE resource_key=v_resource) THEN CONTINUE; END IF;
    ELSIF EXISTS(SELECT 1 FROM core.provider_account_resources WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider AND credential_account=v_action.credential_account) THEN CONTINUE; END IF;
    SELECT COALESCE(MAX(generation), 0) + 1 INTO v_generation
      FROM core.action_attempts
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id AND kind = 'dispatch';
    v_attempt := gen_random_uuid();
    INSERT INTO core.action_attempts (
      tenant_id, attempt_id, action_id, kind, generation, lifecycle
    ) VALUES (
      v_action.tenant_id, v_attempt, v_action.action_id, 'dispatch', v_generation, 'active'
    );
    UPDATE core.actions
       SET lifecycle = 'dispatching', current_attempt_id = v_attempt,
           version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id;
    IF v_resource IS NOT NULL THEN
      v_token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
      INSERT INTO core.provider_dispatch_authorities(tenant_id,attempt_id,token_hash,resource_key,expires_at) VALUES(v_action.tenant_id,v_attempt,sha256(convert_to(v_token,'UTF8')),v_resource,clock_timestamp()+interval '5 minutes');
      INSERT INTO core.provider_resource_ownership VALUES(v_resource,v_action.tenant_id,v_action.action_id,v_attempt,false);
    END IF;
    PERFORM core.append_action_attributed_event(
      v_action.tenant_id, gen_random_uuid(), 'action.dispatching',
      jsonb_build_object(
        'actionId', v_action.action_id, 'attemptId', v_attempt, 'generation', v_generation
      ),
      v_action.action_id, '[]'::jsonb, 'internal', 1, NULL, NULL,
      'action:dispatch:' || v_action.action_id::text || ':' || v_generation::text, NULL
    );
    UPDATE core.outbox_messages
       SET lifecycle = 'published', updated_at = core.now()
     WHERE destination = 'action.dispatch'
       AND tenant_id = v_action.tenant_id
       AND lifecycle IN ('pending', 'publishing')
       AND payload ->> 'actionId' = v_action.action_id::text;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'actionId', v_action.action_id,
      'tenantId', v_action.tenant_id,
      'attemptId', v_attempt,
      'generation', v_generation,
      'provider', v_action.provider,
      'operation', v_action.operation,
      'credentialAccount', v_action.credential_account,
      'idempotencyKey', v_action.idempotency_key,
      'inputSha256', encode(v_action.input_sha256, 'hex'), 'dispatchToken',v_token
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_action_dispatch(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_dispatch(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_dispatch(integer)
  TO agentdb_api, agentdb_coordinator;


CREATE OR REPLACE FUNCTION core.cmd_claim_action_reconcile(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
  v_action core.actions%ROWTYPE;
  v_attempt uuid;
  v_generation integer;
  v_resource text; v_token text;
BEGIN
  PERFORM core.adopt_system_context();
  PERFORM core.require_recovery_active();
  FOR v_action IN
    SELECT a.* FROM core.actions a
     WHERE a.tenant_id=NULLIF(current_setting('agentdb.action_target_tenant',true),'')::uuid
       AND a.action_id=NULLIF(current_setting('agentdb.action_target_id',true),'')::uuid
       AND a.lifecycle = 'reconciliation_required'
       AND (a.input_artifact_id IS NULL OR EXISTS(SELECT 1 FROM core.provider_account_resources c WHERE c.tenant_id=a.tenant_id AND c.provider=a.provider AND c.credential_account=a.credential_account AND NOT EXISTS(SELECT 1 FROM core.provider_resource_ownership r WHERE r.resource_key=c.resource_key AND (r.tenant_id<>a.tenant_id OR r.action_id<>a.action_id))))
       AND NOT EXISTS(SELECT 1 FROM core.action_attempts current WHERE current.tenant_id=a.tenant_id AND current.attempt_id=a.current_attempt_id AND current.lifecycle='active')
     ORDER BY a.updated_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    v_resource:=NULL; v_token:=NULL;
    IF v_action.input_artifact_id IS NOT NULL THEN
      SELECT resource_key INTO v_resource FROM core.provider_account_resources WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider AND credential_account=v_action.credential_account;
      IF v_resource IS NULL THEN CONTINUE; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended(v_resource,2));
      IF EXISTS(SELECT 1 FROM core.provider_resource_ownership WHERE resource_key=v_resource AND (tenant_id<>v_action.tenant_id OR action_id<>v_action.action_id)) THEN CONTINUE; END IF;
    END IF;
    SELECT COALESCE(MAX(generation), 0) + 1 INTO v_generation
      FROM core.action_attempts
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id
       AND kind = 'reconciliation';
    v_attempt := gen_random_uuid();
    INSERT INTO core.action_attempts (
      tenant_id, attempt_id, action_id, kind, generation, lifecycle
    ) VALUES (
      v_action.tenant_id, v_attempt, v_action.action_id, 'reconciliation', v_generation, 'active'
    );
    UPDATE core.actions
       SET current_attempt_id = v_attempt, version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id;
    IF v_resource IS NOT NULL THEN
      v_token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
      INSERT INTO core.provider_dispatch_authorities(tenant_id,attempt_id,token_hash,resource_key,expires_at) VALUES(v_action.tenant_id,v_attempt,sha256(convert_to(v_token,'UTF8')),v_resource,clock_timestamp()+interval '5 minutes');
      INSERT INTO core.provider_resource_ownership VALUES(v_resource,v_action.tenant_id,v_action.action_id,v_attempt,false) ON CONFLICT DO NOTHING;
    END IF;
    v_claimed := v_claimed || jsonb_build_array(jsonb_build_object(
      'actionId', v_action.action_id,
      'tenantId', v_action.tenant_id,
      'attemptId', v_attempt,
      'generation', v_generation,
      'provider', v_action.provider,
      'operation', v_action.operation,
      'credentialAccount', v_action.credential_account,
      'idempotencyKey', v_action.idempotency_key,'inputSha256',encode(v_action.input_sha256,'hex'),'dispatchToken',v_token
    ));
  END LOOP;
  RETURN v_claimed;
END;
$$;
ALTER FUNCTION core.cmd_claim_action_reconcile(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_action_reconcile(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_action_reconcile(integer)
  TO agentdb_api, agentdb_coordinator;


REVOKE EXECUTE ON FUNCTION core.cmd_claim_action_dispatch(integer),
  core.cmd_claim_action_reconcile(integer) FROM agentdb_api,agentdb_coordinator;
