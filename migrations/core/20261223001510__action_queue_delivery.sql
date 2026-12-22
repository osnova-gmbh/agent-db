-- Restore the action queue producer and the coordinator action delivery that
-- packages/database/src/action-queue.ts calls (queue_claim_action_delivery,
-- queue_action_delivery_target, queue_record_action_delivery,
-- queue_release_dead_action_delivery). Migration 20261223000900 restored the binding table
-- core.action_queue_jobs with its binder and left the producer to the action commands.
-- Ported from the final pre-baseline definitions (000124 producer and binding constraint,
-- 000125 target-bound provider claims, 000126 claim, 000127 delivery target and provider
-- fence, 000128 settlement, 000129/000134 operator review projection, 000143 recovery
-- fences, 000270 dead delivery release) onto the timestamp baseline:
--   * actions and attempts keep the vocabulary of 20261223000901: an action is
--     'dispatched' while its provider attempt runs (API: dispatching), an approval is
--     'review_required' (API: awaiting_approval), and the operator review a delivery falls
--     into after its retry budget is the new 'operator_review' (API: review_required);
--   * an action attempt is active while its status is 'dispatched'; attempt_number is its
--     generation within its kind, and its settled outcome is recorded in outcome;
--   * coordinator queue transactions carry no request scope: each command reads with a
--     transaction-local platform scope and restores the caller's context before it
--     returns (core.enter_provider_context / core.leave_provider_context);
--   * events are core.events rows (core.record_action_event); no outbox row is written;
--   * baseline processing items never await an action (core.processing_apply_outcome
--     refuses an awaited action), so no processing item is woken or projected.

------------------------------------------------------------------------------
-- 1. Schema
------------------------------------------------------------------------------

ALTER TABLE core.actions ADD COLUMN review_reason text;
ALTER TABLE core.actions DROP CONSTRAINT actions_lifecycle_check;
ALTER TABLE core.actions ADD CONSTRAINT actions_lifecycle_check CHECK (
  lifecycle IN (
    'prepared', 'review_required', 'approved', 'dispatched', 'succeeded', 'failed', 'rejected',
    'cancelled', 'unknown', 'reconciliation_required', 'retry_authorized', 'operator_review'
  )
);
ALTER TABLE core.actions ADD CONSTRAINT actions_review_reason_check CHECK (
  review_reason IS NULL OR review_reason IN ('queue_defer_exhausted',
    'reconciliation_retry_exhausted', 'approval_delivery_exhausted', 'approval_ignored'));

-- 000125: a provider attempt is one fetched pg-boss delivery. Generations are counted per
-- attempt kind (000052 action_attempts_fence_uidx).
ALTER TABLE core.action_attempts ADD COLUMN pgboss_job_id uuid;
ALTER TABLE core.action_attempts ADD COLUMN pgboss_retry_count integer
  CONSTRAINT action_attempt_queue_generation_check
  CHECK (pgboss_retry_count IS NULL OR pgboss_retry_count >= 0);
ALTER TABLE core.action_attempts ADD COLUMN outcome text
  CONSTRAINT action_attempts_outcome_check
  CHECK (outcome IS NULL OR outcome IN ('applied', 'not_applied', 'unknown'));
ALTER TABLE core.action_attempts
  DROP CONSTRAINT action_attempts_tenant_id_action_id_attempt_number_key;
CREATE UNIQUE INDEX action_attempts_fence_uidx
  ON core.action_attempts (tenant_id, action_id, kind, attempt_number);
CREATE UNIQUE INDEX action_attempt_delivery_uidx
  ON core.action_attempts (pgboss_job_id, pgboss_retry_count) WHERE pgboss_job_id IS NOT NULL;
CREATE INDEX action_attempts_active_delivery_idx ON core.action_attempts (started_at)
  WHERE status = 'dispatched' AND pgboss_job_id IS NOT NULL;

-- 000128: the latest reconciliation disposition of an action.
CREATE TABLE core.action_reconciliation_dispositions (
  tenant_id uuid NOT NULL,
  action_id uuid NOT NULL,
  disposition text NOT NULL CHECK (disposition IN ('applied', 'not_applied', 'unknown')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, action_id),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id)
);
ALTER TABLE core.action_reconciliation_dispositions OWNER TO agentdb_owner;
REVOKE ALL ON core.action_reconciliation_dispositions FROM PUBLIC, agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.action_reconciliation_dispositions');
CREATE POLICY action_reconciliation_dispositions_private ON core.action_reconciliation_dispositions
  USING (current_user = 'agentdb_owner') WITH CHECK (current_user = 'agentdb_owner');
-- The tenant purge (20261223000100) needs its read and delete policies on every tenant table.
CREATE POLICY action_reconciliation_dispositions_tenant_purge_read
  ON core.action_reconciliation_dispositions AS PERMISSIVE FOR SELECT TO agentdb_owner
  USING (tenant_id = (SELECT core.tenant_purge_target()));
CREATE POLICY action_reconciliation_dispositions_tenant_purge_delete
  ON core.action_reconciliation_dispositions AS PERMISSIVE FOR DELETE TO agentdb_owner
  USING (tenant_id = (SELECT core.tenant_purge_target()));

-- API vocabulary: the operator review state is review_required on the wire.
CREATE OR REPLACE FUNCTION core.action_api_lifecycle(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE p WHEN 'review_required' THEN 'awaiting_approval' WHEN 'dispatched' THEN 'dispatching'
    WHEN 'operator_review' THEN 'review_required' ELSE p END;
$$;

------------------------------------------------------------------------------
-- 2. Producer (000124): the transaction that makes an action runnable records its job
------------------------------------------------------------------------------

-- Runnable lifecycles per job kind (20261223000900 had no reconciliation or retry state).
CREATE OR REPLACE FUNCTION core.action_queue_runnable(p_kind text, p_lifecycle text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT (p_kind = 'dispatch' AND p_lifecycle IN ('prepared', 'approved', 'retry_authorized'))
      OR (p_kind = 'reconcile' AND p_lifecycle = 'reconciliation_required')
      OR (p_kind = 'review' AND p_lifecycle = 'review_required');
$$;

CREATE FUNCTION core.capture_action_queue_intent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_kind text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.lifecycle IS NOT DISTINCT FROM OLD.lifecycle THEN RETURN NULL; END IF;
  v_kind := CASE
    WHEN NEW.lifecycle IN ('prepared', 'approved', 'retry_authorized') THEN 'dispatch'
    WHEN NEW.lifecycle = 'reconciliation_required' THEN 'reconcile'
    WHEN NEW.lifecycle = 'review_required' THEN 'review'
    ELSE NULL END;
  IF v_kind IS NULL THEN RETURN NULL; END IF;
  INSERT INTO core.action_queue_jobs (tenant_id, action_id, kind, transition_version, queue_name,
    queue_transaction_nonce)
  VALUES (NEW.tenant_id, NEW.action_id, v_kind, NEW.version,
    CASE WHEN v_kind = 'review' THEN 'agentdb.action.review.' || NEW.tenant_id::text
      ELSE 'agentdb.action.' || v_kind END,
    nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid);
  RETURN NULL;
END $$;
CREATE TRIGGER capture_action_queue_intent AFTER INSERT OR UPDATE OF lifecycle
  ON core.actions FOR EACH ROW EXECUTE FUNCTION core.capture_action_queue_intent();

-- A runnable transition made inside a queue transaction (or after the queue cutover) must
-- have its pg-boss job bound before the transaction commits.
CREATE FUNCTION core.require_bound_action_queue_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_job core.action_queue_jobs; v_lifecycle text; v_enabled boolean;
BEGIN
  SELECT * INTO v_job FROM core.action_queue_jobs WHERE tenant_id = NEW.tenant_id
    AND action_id = NEW.action_id AND kind = NEW.kind AND transition_version = NEW.transition_version;
  IF v_job.action_id IS NULL THEN RETURN NULL; END IF;
  SELECT lifecycle INTO v_lifecycle FROM core.actions WHERE tenant_id = NEW.tenant_id
    AND action_id = NEW.action_id;
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  IF v_job.pgboss_job_id IS NULL AND (v_job.queue_transaction_nonce IS NOT NULL OR v_enabled)
     AND core.action_queue_runnable(v_job.kind, v_lifecycle) THEN
    PERFORM core.fail_closed('invalid_transition', 'action missing queue job');
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER action_requires_queue_job AFTER INSERT OR UPDATE
  ON core.action_queue_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION core.require_bound_action_queue_job();

------------------------------------------------------------------------------
-- 3. Provider claims (000125): mint the attempt of the exact action a fetched job selected
------------------------------------------------------------------------------

-- Returns the claim, or NULL while the provider resource is busy or unconfigured.
CREATE FUNCTION core.claim_action_attempt(p_tenant uuid, p_action uuid, p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_action core.actions; v_attempt uuid := gen_random_uuid(); v_generation integer;
  v_resource text; v_token text; v_bound boolean; v_attempt_kind text;
BEGIN
  v_attempt_kind := CASE WHEN p_kind = 'reconcile' THEN 'reconciliation' ELSE 'dispatch' END;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = p_tenant AND action_id = p_action
    AND lifecycle = ANY (CASE WHEN p_kind = 'dispatch'
      THEN ARRAY['prepared', 'approved', 'retry_authorized'] ELSE ARRAY['reconciliation_required'] END)
    FOR UPDATE;
  IF v_action.action_id IS NULL THEN RETURN NULL; END IF;
  IF p_kind = 'reconcile' AND EXISTS (SELECT FROM core.action_attempts c WHERE c.tenant_id = p_tenant
      AND c.action_attempt_id = v_action.current_attempt_id AND c.status = 'dispatched') THEN
    RETURN NULL;
  END IF;
  v_bound := v_action.intent ? 'inputArtifactId';
  SELECT resource_key INTO v_resource FROM core.provider_account_resources
   WHERE tenant_id = p_tenant AND provider = v_action.intent ->> 'provider'
     AND credential_account = v_action.intent ->> 'credentialAccount';
  IF v_bound THEN
    IF v_resource IS NULL THEN RETURN NULL; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_resource, 2));
    IF EXISTS (SELECT FROM core.provider_resource_ownership WHERE resource_key = v_resource
        AND (p_kind = 'dispatch' OR tenant_id <> p_tenant OR action_id <> p_action)) THEN
      RETURN NULL;
    END IF;
  ELSIF p_kind = 'dispatch' AND v_resource IS NOT NULL THEN
    -- An account with a configured resource only accepts manifest-bound actions.
    RETURN NULL;
  ELSE
    v_resource := NULL;
  END IF;
  SELECT COALESCE(max(attempt_number), 0) + 1 INTO v_generation FROM core.action_attempts
   WHERE tenant_id = p_tenant AND action_id = p_action AND kind = v_attempt_kind;
  INSERT INTO core.action_attempts (tenant_id, action_attempt_id, action_id, attempt_number,
    dispatcher_id, status, kind)
  VALUES (p_tenant, v_attempt, p_action, v_generation, 'coordinator', 'dispatched', v_attempt_kind);
  IF p_kind = 'dispatch' THEN
    UPDATE core.actions SET lifecycle = 'dispatched', current_attempt_id = v_attempt,
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_id = p_action;
  ELSE
    UPDATE core.actions SET current_attempt_id = v_attempt, version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_id = p_action;
  END IF;
  IF v_resource IS NOT NULL THEN
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    INSERT INTO core.provider_dispatch_authorities (tenant_id, attempt_id, token_hash, resource_key,
      expires_at)
    VALUES (p_tenant, v_attempt, sha256(convert_to(v_token, 'UTF8')), v_resource,
      clock_timestamp() + interval '5 minutes');
    INSERT INTO core.provider_resource_ownership VALUES (v_resource, p_tenant, p_action, v_attempt, false)
      ON CONFLICT DO NOTHING;
  END IF;
  IF p_kind = 'dispatch' THEN
    PERFORM core.record_action_event(p_tenant, 'action.dispatching', jsonb_build_object(
      'actionId', p_action, 'attemptId', v_attempt, 'generation', v_generation),
      p_action, v_action.case_id, v_action.run_id);
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('actionId', p_action, 'tenantId', p_tenant,
    'attemptId', v_attempt, 'generation', v_generation,
    'provider', v_action.intent ->> 'provider', 'operation', v_action.intent ->> 'operation',
    'credentialAccount', v_action.intent ->> 'credentialAccount',
    'idempotencyKey', v_action.idempotency_key, 'inputSha256', encode(v_action.intent_sha256, 'hex'),
    'dispatchToken', v_token));
END $$;

-- 000129 + 000134: a delivery that cannot finish within its retry budget becomes an explicit
-- operator review; an uncertain result never becomes a proven failure.
CREATE FUNCTION core.queue_project_action_review(p_tenant uuid, p_action uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_action core.actions;
BEGIN
  IF p_reason NOT IN ('queue_defer_exhausted', 'reconciliation_retry_exhausted',
      'approval_delivery_exhausted', 'approval_ignored') THEN
    PERFORM core.fail_closed('validation_failed', 'review reason');
  END IF;
  UPDATE core.actions SET lifecycle = 'operator_review', review_reason = p_reason,
      current_attempt_id = NULL, version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant AND action_id = p_action RETURNING * INTO v_action;
  PERFORM core.record_action_event(p_tenant, 'action.review_required',
    jsonb_build_object('actionId', p_action, 'reason', p_reason), p_action, v_action.case_id,
    v_action.run_id);
END $$;

------------------------------------------------------------------------------
-- 4. Coordinator delivery (000126, 000127, 000128, 000143, 000270)
------------------------------------------------------------------------------

-- Only a fetched, locked job may choose the exact action and mint a provider attempt.
CREATE FUNCTION core.queue_claim_action_delivery(p_tenant uuid, p_action uuid, p_kind text,
  p_version bigint, p_job uuid, p_retry integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[]; v_target core.action_queue_jobs; v_action core.actions;
  v_prior core.action_attempts; v_job record; v_item jsonb; v_out jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF p_kind IS NULL OR p_kind NOT IN ('dispatch', 'reconcile') OR p_retry IS NULL OR p_retry < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'action delivery');
  END IF;
  v_ctx := core.enter_provider_context();
  SELECT * INTO v_target FROM core.action_queue_jobs WHERE tenant_id = p_tenant
    AND action_id = p_action AND kind = p_kind AND transition_version = p_version FOR UPDATE;
  IF v_target.action_id IS NULL OR v_target.pgboss_job_id IS DISTINCT FROM p_job
     OR v_target.queue_name IS DISTINCT FROM 'agentdb.action.' || p_kind THEN
    PERFORM core.fail_closed('not_found', 'bound action job');
  END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE name = v_target.queue_name AND id = p_job FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state <> 'active' OR v_job.retry_count IS DISTINCT FROM p_retry
     OR v_job.data ->> 'tenantId' IS DISTINCT FROM p_tenant::text
     OR v_job.data ->> 'actionId' IS DISTINCT FROM p_action::text
     OR v_job.data ->> 'kind' IS DISTINCT FROM p_kind
     OR v_job.data ->> 'transitionVersion' IS DISTINCT FROM p_version::text
     OR clock_timestamp() >= v_job.started_on + v_job.expire_seconds * interval '1 second'
     OR (v_job.heartbeat_seconds IS NOT NULL AND
       clock_timestamp() >= v_job.heartbeat_on + v_job.heartbeat_seconds * interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt', 'action queue delivery');
  END IF;
  PERFORM core.require_active_tenant(p_tenant);
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = p_tenant AND action_id = p_action FOR UPDATE;
  IF v_action.action_id IS NULL THEN PERFORM core.fail_closed('not_found', 'action'); END IF;
  IF v_action.lifecycle IN ('succeeded', 'failed', 'rejected', 'cancelled') THEN
    PERFORM core.leave_provider_context(v_ctx);
    RETURN jsonb_build_object('disposition', 'settled');
  END IF;
  SELECT * INTO v_prior FROM core.action_attempts WHERE tenant_id = p_tenant AND action_id = p_action
    AND pgboss_job_id = p_job ORDER BY started_at DESC LIMIT 1 FOR UPDATE;
  -- A redelivered dispatch may already have reached the provider: reconcile, never resend.
  IF p_kind = 'dispatch' AND (v_action.lifecycle IN ('dispatched', 'unknown')
      OR v_prior.action_attempt_id IS NOT NULL) THEN
    UPDATE core.action_attempts SET status = 'uncertain', outcome = 'unknown',
        finished_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_id = p_action AND status = 'dispatched' AND kind = 'dispatch';
    UPDATE core.provider_resource_ownership SET quarantined = true
     WHERE tenant_id = p_tenant AND action_id = p_action;
    UPDATE core.actions SET lifecycle = 'reconciliation_required', current_attempt_id = NULL,
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_id = p_action;
    PERFORM core.record_action_event(p_tenant, 'action.reconciliation_required',
      jsonb_build_object('actionId', p_action, 'reason', 'queue_redelivery'), p_action,
      v_action.case_id, v_action.run_id);
    PERFORM core.leave_provider_context(v_ctx);
    RETURN jsonb_build_object('disposition', 'reconcile');
  END IF;
  IF NOT core.action_queue_runnable(p_kind, v_action.lifecycle) THEN
    PERFORM core.leave_provider_context(v_ctx);
    RETURN jsonb_build_object('disposition', 'settled');
  END IF;
  IF p_kind = 'reconcile' AND v_prior.action_attempt_id IS NOT NULL THEN
    UPDATE core.action_attempts SET status = 'uncertain', outcome = 'unknown',
        finished_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_attempt_id = v_prior.action_attempt_id
       AND status = 'dispatched';
    UPDATE core.actions SET current_attempt_id = NULL WHERE tenant_id = p_tenant AND action_id = p_action;
  END IF;
  v_item := core.claim_action_attempt(p_tenant, p_action, p_kind);
  IF v_item IS NULL THEN
    IF v_job.retry_count >= v_job.retry_limit THEN
      PERFORM core.queue_project_action_review(p_tenant, p_action, 'queue_defer_exhausted');
      v_out := jsonb_build_object('disposition', 'settled');
    ELSE
      v_out := jsonb_build_object('disposition', 'defer');
    END IF;
    PERFORM core.leave_provider_context(v_ctx);
    RETURN v_out;
  END IF;
  UPDATE core.action_attempts SET pgboss_job_id = p_job, pgboss_retry_count = p_retry
   WHERE tenant_id = p_tenant AND action_attempt_id = (v_item ->> 'attemptId')::uuid;
  v_out := v_item || jsonb_build_object('disposition', 'claimed', 'jobId', p_job,
    'deliveryGeneration', p_retry, 'queueName', v_target.queue_name);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

-- Every provider entry point and coordinator heartbeat or settlement is fenced on the live
-- fetched delivery of the attempt. Lock order: binding, pg-boss job, action, attempt.
CREATE FUNCTION core.queue_action_delivery_target(p_attempt uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[]; v_attempt core.action_attempts; v_action core.actions;
  v_target core.action_queue_jobs; v_job record; v_out jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  v_ctx := core.enter_provider_context();
  SELECT * INTO v_attempt FROM core.action_attempts WHERE action_attempt_id = p_attempt;
  IF v_attempt.action_attempt_id IS NULL OR v_attempt.pgboss_job_id IS NULL
     OR v_attempt.pgboss_retry_count IS NULL OR v_attempt.status <> 'dispatched' THEN
    PERFORM core.fail_closed('stale_attempt', 'action queue attempt');
  END IF;
  SELECT * INTO v_target FROM core.action_queue_jobs WHERE tenant_id = v_attempt.tenant_id
    AND action_id = v_attempt.action_id
    AND kind = CASE WHEN v_attempt.kind = 'reconciliation' THEN 'reconcile' ELSE 'dispatch' END
    AND pgboss_job_id = v_attempt.pgboss_job_id FOR UPDATE;
  IF v_target.action_id IS NULL THEN PERFORM core.fail_closed('stale_attempt', 'action queue binding'); END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE name = v_target.queue_name
    AND id = v_attempt.pgboss_job_id FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state <> 'active'
     OR v_job.retry_count IS DISTINCT FROM v_attempt.pgboss_retry_count
     OR v_job.data ->> 'tenantId' IS DISTINCT FROM v_attempt.tenant_id::text
     OR v_job.data ->> 'actionId' IS DISTINCT FROM v_attempt.action_id::text
     OR v_job.data ->> 'kind' IS DISTINCT FROM v_target.kind
     OR v_job.data ->> 'transitionVersion' IS DISTINCT FROM v_target.transition_version::text
     OR clock_timestamp() >= v_job.started_on + v_job.expire_seconds * interval '1 second'
     OR (v_job.heartbeat_seconds IS NOT NULL AND
       clock_timestamp() >= v_job.heartbeat_on + v_job.heartbeat_seconds * interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt', 'action queue delivery');
  END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id
    AND action_id = v_attempt.action_id FOR UPDATE;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE tenant_id = v_attempt.tenant_id
    AND action_attempt_id = p_attempt FOR UPDATE;
  IF v_attempt.status <> 'dispatched' OR v_attempt.pgboss_job_id IS DISTINCT FROM v_job.id
     OR v_attempt.pgboss_retry_count IS DISTINCT FROM v_job.retry_count THEN
    PERFORM core.fail_closed('stale_attempt', 'action queue attempt');
  END IF;
  IF v_action.current_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt', 'action current attempt');
  END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  v_out := jsonb_build_object('queueName', v_target.queue_name, 'jobId', v_attempt.pgboss_job_id,
    'retryCount', v_attempt.pgboss_retry_count,
    'expirationDeadline', v_job.started_on + v_job.expire_seconds * interval '1 second',
    'heartbeatDeadline', CASE WHEN v_job.heartbeat_seconds IS NULL THEN NULL
      ELSE v_job.heartbeat_on + v_job.heartbeat_seconds * interval '1 second' END);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

-- 000127 (as scoped by 000182): the dispatch token is honoured only while its fetched queue
-- delivery is live.
CREATE OR REPLACE FUNCTION core.require_provider_authority(p_attempt uuid, p_token text)
RETURNS core.action_attempts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[] := core.enter_provider_context();
  v_auth core.provider_dispatch_authorities; v_attempt core.action_attempts; v_action core.actions;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('authentication_required', 'provider authority');
  END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE action_attempt_id = p_attempt;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id
    AND action_id = v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id = v_attempt.tenant_id
    AND attempt_id = p_attempt FOR UPDATE;
  IF v_auth.attempt_id IS NULL OR v_auth.token_hash <> sha256(convert_to(p_token, 'UTF8')) THEN
    PERFORM core.fail_closed('authentication_required', 'provider authority');
  END IF;
  IF v_attempt.status <> 'dispatched' OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
     OR v_auth.expires_at <= clock_timestamp()
     OR v_action.lifecycle NOT IN ('dispatched', 'reconciliation_required') THEN
    PERFORM core.fail_closed('stale_attempt', 'provider authority');
  END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS (SELECT FROM core.principals WHERE principal_id = (v_action.intent ->> 'actorPrincipalId')::uuid
      AND status = 'active') THEN
    PERFORM core.fail_closed('permission_denied', 'provider principal');
  END IF;
  IF NOT EXISTS (SELECT FROM core.capability_grants WHERE tenant_id = v_action.tenant_id
      AND principal_id = (v_action.intent ->> 'actorPrincipalId')::uuid AND NOT (scope ? 'moduleKey')
      AND capability = 'action.execute' AND revoked_at IS NULL) THEN
    PERFORM core.fail_closed('permission_denied', 'provider capability');
  END IF;
  PERFORM core.queue_action_delivery_target(p_attempt);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_attempt;
END $$;

-- 000128: settle the fetched delivery's attempt. Bound actions need consumed authority and
-- recorded evidence before a result can be proven.
CREATE FUNCTION core.queue_record_action_delivery(p_tenant uuid, p_action uuid, p_attempt uuid,
  p_generation integer, p_kind text, p_result text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[]; v_attempt core.action_attempts; v_action core.actions;
  v_auth core.provider_dispatch_authorities; v_result text := p_result; v_lifecycle text;
  v_event text; v_dispatch_count integer; v_bound boolean; v_out jsonb;
BEGIN
  PERFORM core.queue_action_delivery_target(p_attempt);
  v_ctx := core.enter_provider_context();
  SELECT * INTO v_attempt FROM core.action_attempts WHERE tenant_id = p_tenant
    AND action_attempt_id = p_attempt FOR UPDATE;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = p_tenant AND action_id = p_action FOR UPDATE;
  IF v_attempt.action_id IS DISTINCT FROM p_action OR v_attempt.attempt_number IS DISTINCT FROM p_generation
     OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
     OR p_kind IS NULL OR p_kind NOT IN ('dispatch', 'reconcile')
     OR (p_kind = 'dispatch' AND v_attempt.kind <> 'dispatch')
     OR (p_kind = 'reconcile' AND v_attempt.kind <> 'reconciliation') THEN
    PERFORM core.fail_closed('stale_attempt', 'action settlement');
  END IF;
  v_bound := v_action.intent ? 'inputArtifactId';
  IF p_kind = 'dispatch' THEN
    IF v_result IS NULL OR v_result NOT IN ('succeeded', 'failed', 'unknown')
       OR v_action.lifecycle <> 'dispatched' THEN
      PERFORM core.fail_closed('validation_failed', 'dispatch result');
    END IF;
    IF v_bound THEN
      SELECT * INTO v_auth FROM core.provider_dispatch_authorities WHERE tenant_id = p_tenant
        AND attempt_id = p_attempt FOR UPDATE;
      IF v_auth.attempt_id IS NULL THEN PERFORM core.fail_closed('stale_attempt', 'provider dispatch'); END IF;
      IF v_result = 'succeeded' AND v_auth.consumed_at IS NULL THEN v_result := 'unknown'; END IF;
      IF v_result IN ('succeeded', 'failed') AND NOT EXISTS (SELECT FROM core.action_evidence_artifacts
          WHERE tenant_id = p_tenant AND action_id = p_action AND attempt_id = p_attempt) THEN
        v_result := 'unknown';
      END IF;
    END IF;
    UPDATE core.action_attempts SET status = CASE v_result WHEN 'succeeded' THEN 'succeeded'
          WHEN 'failed' THEN 'failed' ELSE 'uncertain' END,
        outcome = CASE v_result WHEN 'succeeded' THEN 'applied' WHEN 'failed' THEN 'not_applied'
          ELSE 'unknown' END,
        finished_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_attempt_id = p_attempt;
    UPDATE core.actions SET lifecycle = v_result, version = version + 1, updated_at = clock_timestamp(),
        settled_at = CASE WHEN v_result IN ('succeeded', 'failed') THEN clock_timestamp() END
     WHERE tenant_id = p_tenant AND action_id = p_action RETURNING * INTO v_action;
    PERFORM core.record_action_event(p_tenant, 'action.' || v_result, jsonb_build_object(
      'actionId', p_action, 'attemptId', p_attempt, 'generation', p_generation),
      p_action, v_action.case_id, v_action.run_id);
    IF v_result = 'unknown' THEN
      UPDATE core.actions SET lifecycle = 'reconciliation_required', current_attempt_id = NULL,
          version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = p_tenant AND action_id = p_action RETURNING * INTO v_action;
      PERFORM core.record_action_event(p_tenant, 'action.reconciliation_required',
        jsonb_build_object('actionId', p_action, 'reason', 'unknown_dispatch'), p_action,
        v_action.case_id, v_action.run_id);
    ELSIF v_bound THEN
      DELETE FROM core.provider_resource_ownership WHERE tenant_id = p_tenant
        AND action_id = p_action AND attempt_id = p_attempt;
    END IF;
  ELSE
    IF v_result IS NULL OR v_result NOT IN ('applied', 'not_applied', 'unknown')
       OR v_action.lifecycle <> 'reconciliation_required' THEN
      PERFORM core.fail_closed('validation_failed', 'reconciliation result');
    END IF;
    IF v_bound THEN
      IF v_result IN ('applied', 'not_applied') AND NOT EXISTS (SELECT FROM core.action_evidence_artifacts
          WHERE tenant_id = p_tenant AND action_id = p_action AND attempt_id = p_attempt) THEN
        v_result := 'unknown';
      END IF;
      -- Readback alone cannot prove that an old consumed executor can no longer write.
      IF v_result = 'not_applied' AND EXISTS (SELECT FROM core.provider_resource_ownership
          WHERE tenant_id = p_tenant AND action_id = p_action AND quarantined) THEN
        v_result := 'unknown';
      END IF;
    END IF;
    SELECT count(*) INTO v_dispatch_count FROM core.action_attempts
     WHERE tenant_id = p_tenant AND action_id = p_action AND kind = 'dispatch';
    v_lifecycle := CASE v_result WHEN 'applied' THEN 'succeeded'
      WHEN 'not_applied' THEN CASE WHEN v_dispatch_count >= 3 THEN 'failed' ELSE 'retry_authorized' END
      ELSE 'reconciliation_required' END;
    v_event := CASE v_lifecycle WHEN 'succeeded' THEN 'action.succeeded'
      WHEN 'retry_authorized' THEN 'action.retry_authorized' WHEN 'failed' THEN 'action.failed'
      ELSE 'action.unknown' END;
    UPDATE core.action_attempts SET status = 'succeeded', outcome = v_result, finished_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND action_attempt_id = p_attempt;
    UPDATE core.actions SET lifecycle = v_lifecycle, current_attempt_id = NULL, version = version + 1,
        updated_at = clock_timestamp(),
        settled_at = CASE WHEN v_lifecycle IN ('succeeded', 'failed') THEN clock_timestamp() END
     WHERE tenant_id = p_tenant AND action_id = p_action RETURNING * INTO v_action;
    PERFORM core.record_action_event(p_tenant, v_event, jsonb_build_object('actionId', p_action,
      'attemptId', p_attempt, 'outcome', v_result, 'generation', p_generation),
      p_action, v_action.case_id, v_action.run_id);
    INSERT INTO core.action_reconciliation_dispositions (tenant_id, action_id, disposition)
    VALUES (p_tenant, p_action, v_result)
    ON CONFLICT (tenant_id, action_id) DO UPDATE SET disposition = EXCLUDED.disposition,
      recorded_at = clock_timestamp();
    IF v_result = 'unknown' AND EXISTS (SELECT FROM pgboss.job j WHERE j.id = v_attempt.pgboss_job_id
        AND j.retry_count >= j.retry_limit) THEN
      PERFORM core.queue_project_action_review(p_tenant, p_action, 'reconciliation_retry_exhausted');
      SELECT * INTO v_action FROM core.actions WHERE tenant_id = p_tenant AND action_id = p_action;
    END IF;
    DELETE FROM core.provider_resource_ownership WHERE tenant_id = p_tenant AND action_id = p_action
      AND NOT quarantined;
  END IF;
  v_out := core.action_json(v_action) || jsonb_build_object('queueOutcome', v_result);
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_out;
END $$;

-- 000270: close an attempt whose pg-boss delivery is dead (terminal, missing, or expired at
-- its last retry) the way an operator would: outcome unknown, so nothing is sent again.
-- Returns NULL when the attempt is closed already or its delivery is still live.
CREATE FUNCTION core.release_dead_action_attempt(p_attempt uuid, p_source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_attempt core.action_attempts; v_action core.actions; v_kind text; v_queue text;
  v_job record; v_death text; v_resource text; v_owner core.provider_resource_ownership;
  v_current boolean; v_released boolean := false; v_woken integer := 0; v_payload jsonb;
BEGIN
  IF p_source IS NULL OR p_source NOT IN ('coordinator', 'maintenance') THEN
    PERFORM core.fail_closed('validation_failed', 'dead attempt source');
  END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE action_attempt_id = p_attempt;
  IF v_attempt.action_attempt_id IS NULL OR v_attempt.status <> 'dispatched'
     OR v_attempt.pgboss_job_id IS NULL THEN
    RETURN NULL;
  END IF;
  v_kind := CASE WHEN v_attempt.kind = 'reconciliation' THEN 'reconcile' ELSE 'dispatch' END;
  v_queue := 'agentdb.action.' || v_kind;
  PERFORM 1 FROM core.action_queue_jobs WHERE tenant_id = v_attempt.tenant_id
    AND action_id = v_attempt.action_id AND kind = v_kind AND pgboss_job_id = v_attempt.pgboss_job_id
    FOR UPDATE;
  SELECT id, state::text AS state, retry_count, retry_limit, started_on, expire_seconds,
      heartbeat_on, heartbeat_seconds INTO v_job
    FROM pgboss.job WHERE name = v_queue AND id = v_attempt.pgboss_job_id FOR UPDATE;
  IF v_job.id IS NULL THEN
    -- pg-boss fails a job by deleting and re-inserting its row; read the committed row again.
    SELECT id, state::text AS state, retry_count, retry_limit, started_on, expire_seconds,
        heartbeat_on, heartbeat_seconds INTO v_job
      FROM pgboss.job WHERE name = v_queue AND id = v_attempt.pgboss_job_id FOR UPDATE;
  END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id = v_attempt.tenant_id
    AND action_id = v_attempt.action_id FOR UPDATE;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE tenant_id = v_attempt.tenant_id
    AND action_attempt_id = p_attempt FOR UPDATE;
  IF v_attempt.status <> 'dispatched' THEN RETURN NULL; END IF;
  v_death := CASE
    WHEN v_job.id IS NULL THEN 'missing'
    WHEN v_job.state IN ('failed', 'completed', 'cancelled') THEN v_job.state
    WHEN v_job.state = 'active' AND v_job.retry_count >= v_job.retry_limit AND (
      clock_timestamp() >= v_job.started_on + v_job.expire_seconds * interval '1 second'
      OR (v_job.heartbeat_seconds IS NOT NULL AND
        clock_timestamp() >= v_job.heartbeat_on + v_job.heartbeat_seconds * interval '1 second'))
      THEN 'expired'
    ELSE NULL END;
  IF v_death IS NULL THEN RETURN NULL; END IF;
  UPDATE core.action_attempts SET status = 'uncertain', outcome = 'unknown', finished_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND action_attempt_id = p_attempt;
  v_current := v_action.current_attempt_id IS NOT DISTINCT FROM p_attempt
    AND v_action.lifecycle IN ('dispatched', 'reconciliation_required');
  SELECT resource_key INTO v_resource FROM core.provider_account_resources
   WHERE tenant_id = v_action.tenant_id AND provider = v_action.intent ->> 'provider'
     AND credential_account = v_action.intent ->> 'credentialAccount'
     AND v_action.intent ? 'inputArtifactId';
  IF v_current THEN
    UPDATE core.actions SET lifecycle = 'unknown', current_attempt_id = NULL, version = version + 1,
        updated_at = clock_timestamp()
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id RETURNING * INTO v_action;
    -- A consumed authority quarantined the lock; it stays until an operator attests the stop.
    SELECT * INTO v_owner FROM core.provider_resource_ownership
     WHERE tenant_id = v_action.tenant_id AND action_id = v_action.action_id FOR UPDATE;
    IF v_owner.resource_key IS NOT NULL AND NOT v_owner.quarantined THEN
      DELETE FROM core.provider_resource_ownership WHERE resource_key = v_owner.resource_key
        AND tenant_id = v_action.tenant_id AND action_id = v_action.action_id AND NOT quarantined;
      v_released := true;
      v_resource := v_owner.resource_key;
    END IF;
  END IF;
  v_payload := jsonb_build_object('actionId', v_action.action_id, 'attemptId', p_attempt,
    'kind', v_attempt.kind, 'generation', v_attempt.attempt_number,
    'jobId', v_attempt.pgboss_job_id, 'deliveryGeneration', v_attempt.pgboss_retry_count,
    'jobState', v_death, 'retryCount', v_job.retry_count, 'retryLimit', v_job.retry_limit,
    'outcome', 'unknown', 'actionLifecycle', core.action_api_lifecycle(v_action.lifecycle),
    'resourceKey', v_resource, 'released', v_released,
    'quarantinedHeld', COALESCE(v_owner.quarantined, false), 'source', p_source);
  IF v_current THEN
    PERFORM core.record_action_event(v_action.tenant_id, 'action.unknown', jsonb_build_object(
      'actionId', v_action.action_id, 'attemptId', p_attempt, 'outcome', 'unknown',
      'generation', v_attempt.attempt_number, 'reason', 'queue_delivery_dead'),
      v_action.action_id, v_action.case_id, v_action.run_id);
  END IF;
  PERFORM core.record_action_event(v_action.tenant_id, 'action.attempt_abandoned', v_payload,
    v_action.action_id, v_action.case_id, v_action.run_id);
  IF v_released THEN
    -- Wake actions deferred on this resource now instead of after their retry delay.
    UPDATE pgboss.job j SET start_after = clock_timestamp()
     WHERE j.id IN (
       SELECT q.pgboss_job_id FROM core.action_queue_jobs q
         JOIN core.actions a ON a.tenant_id = q.tenant_id AND a.action_id = q.action_id
         JOIN core.provider_account_resources c ON c.tenant_id = a.tenant_id
           AND c.provider = a.intent ->> 'provider' AND c.credential_account = a.intent ->> 'credentialAccount'
        WHERE c.resource_key = v_resource AND q.pgboss_job_id IS NOT NULL
          AND a.action_id <> v_action.action_id AND q.kind IN ('dispatch', 'reconcile')
          AND core.action_queue_runnable(q.kind, a.lifecycle)
        LIMIT 100)
       AND j.name IN ('agentdb.action.dispatch', 'agentdb.action.reconcile')
       AND j.state::text IN ('created', 'retry') AND j.start_after > clock_timestamp();
    GET DIAGNOSTICS v_woken = ROW_COUNT;
  END IF;
  RETURN v_payload || jsonb_build_object('wokenJobs', v_woken);
END $$;

-- The coordinator names only the delivery it fetched; a live delivery is left alone.
CREATE FUNCTION core.queue_release_dead_action_delivery(p_attempt uuid, p_job uuid, p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_ctx text[]; v_attempt core.action_attempts; v_released jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  v_ctx := core.enter_provider_context();
  SELECT * INTO v_attempt FROM core.action_attempts WHERE action_attempt_id = p_attempt;
  IF v_attempt.action_attempt_id IS NULL OR v_attempt.pgboss_job_id IS DISTINCT FROM p_job
     OR v_attempt.pgboss_retry_count IS DISTINCT FROM p_retry THEN
    PERFORM core.fail_closed('stale_attempt', 'action queue release');
  END IF;
  v_released := core.release_dead_action_attempt(p_attempt, 'coordinator');
  PERFORM core.leave_provider_context(v_ctx);
  RETURN COALESCE(v_released, jsonb_build_object('attemptId', p_attempt))
    || jsonb_build_object('disposition', CASE WHEN v_released IS NULL THEN 'not_dead' ELSE 'released' END);
END $$;

-- 000270 sweep for the failed-work maintenance job, replacing the empty sweep of
-- 20261223000900 now that attempts are bound to deliveries.
CREATE OR REPLACE FUNCTION core.queue_release_dead_action_attempts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE v_ctx text[]; v_row record; v_released jsonb; v_result jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF p_limit IS NOT NULL AND p_limit < 0 THEN PERFORM core.fail_closed('validation_failed', 'limit'); END IF;
  v_ctx := core.enter_provider_context();
  FOR v_row IN SELECT t.action_attempt_id FROM core.action_attempts t
      LEFT JOIN pgboss.job j ON j.id = t.pgboss_job_id
        AND j.name = 'agentdb.action.' || CASE WHEN t.kind = 'reconciliation' THEN 'reconcile' ELSE 'dispatch' END
     WHERE t.status = 'dispatched' AND t.pgboss_job_id IS NOT NULL
       AND (j.id IS NULL OR j.state::text IN ('failed', 'completed', 'cancelled')
         OR (j.state::text = 'active' AND j.retry_count >= j.retry_limit AND (
           clock_timestamp() >= j.started_on + j.expire_seconds * interval '1 second'
           OR (j.heartbeat_seconds IS NOT NULL AND
             clock_timestamp() >= j.heartbeat_on + j.heartbeat_seconds * interval '1 second'))))
     ORDER BY t.started_at, t.action_attempt_id
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
  LOOP
    v_released := core.release_dead_action_attempt(v_row.action_attempt_id, 'maintenance');
    IF v_released IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_released); END IF;
  END LOOP;
  PERFORM core.leave_provider_context(v_ctx);
  RETURN v_result;
END;
$$;

------------------------------------------------------------------------------
-- 5. Transition (20261223000901): the 000130 tenant administrator resolution applies to
-- the operator review state, not to an approval; review_reason is cleared with it.
------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION core.cmd_transition_action(p_action uuid, p_version bigint, p_lifecycle text,
  p_key text, p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
  v_row core.actions; v_replay jsonb; v_result jsonb; v_event text; v_payload jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  IF p_lifecycle IN ('approved', 'rejected') AND NOT EXISTS (SELECT FROM core.principals p
      JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = v_tenant
      JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = v_tenant
     WHERE p.principal_id = v_actor AND p.status = 'active' AND m.revoked_at IS NULL
       AND m.valid_from <= core.now_utc() AND (m.valid_until IS NULL OR m.valid_until > core.now_utc())
       AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND g.capability = 'action.approve') THEN
    PERFORM core.fail_closed('permission_denied', 'action approver');
  END IF;
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'actions.transition', p_key, p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_row := core.lock_tenant_action(p_action);
  IF p_lifecycle = 'reconciliation_required' AND v_row.lifecycle = 'operator_review' THEN
    -- 000130: an explicit tenant administrator may restart read-only reconciliation.
    IF NOT EXISTS (SELECT FROM core.memberships m WHERE m.tenant_id = v_tenant
        AND m.principal_id = v_actor AND m.role_name = 'tenant_admin' AND m.revoked_at IS NULL
        AND m.valid_from <= core.now_utc() AND (m.valid_until IS NULL OR m.valid_until > core.now_utc())) THEN
      PERFORM core.fail_closed('permission_denied', 'tenant administrator required');
    END IF;
    IF v_row.version IS DISTINCT FROM p_version THEN
      PERFORM core.fail_closed('version_conflict', 'review resolution');
    END IF;
    v_event := 'action.reconciliation_required';
    v_payload := jsonb_build_object('actionId', p_action, 'lifecycle', 'reconciliation_required',
      'reason', 'authorized_review_resolution');
  ELSE
    IF v_row.version IS DISTINCT FROM p_version THEN
      PERFORM core.fail_closed('version_conflict', 'action version');
    END IF;
    IF p_lifecycle = 'approved' AND v_row.lifecycle = 'review_required' THEN
      v_event := 'action.approved';
    ELSIF p_lifecycle = 'rejected' AND v_row.lifecycle = 'review_required' THEN
      v_event := 'action.rejected';
    ELSIF p_lifecycle = 'cancelled'
      AND v_row.lifecycle IN ('prepared', 'review_required', 'approved', 'retry_authorized') THEN
      v_event := 'action.cancelled';
    ELSIF p_lifecycle = 'reconciliation_required' AND v_row.lifecycle = 'unknown' THEN
      v_event := 'action.reconciliation_required';
    ELSE
      PERFORM core.fail_closed('invalid_transition', core.action_api_lifecycle(v_row.lifecycle));
    END IF;
    v_payload := jsonb_build_object('actionId', p_action, 'lifecycle', p_lifecycle);
  END IF;
  UPDATE core.actions SET lifecycle = p_lifecycle, version = version + 1, updated_at = clock_timestamp(),
      review_reason = NULL,
      settled_at = CASE WHEN p_lifecycle IN ('rejected', 'cancelled') THEN clock_timestamp() END
   WHERE tenant_id = v_tenant AND action_id = p_action RETURNING * INTO v_row;
  PERFORM core.record_action_event(v_tenant, v_event, v_payload, p_action, v_row.case_id, v_row.run_id);
  v_result := core.action_json(v_row);
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'actions.transition', p_key, 200, v_result,
    'action', p_action);
  RETURN v_result;
END $$;

------------------------------------------------------------------------------
-- 6. Owners and privileges: helpers stay private; the delivery functions are the queue
-- coordinator role's entry points (packages/database/src/action-queue.ts).
------------------------------------------------------------------------------

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'core'::regnamespace
    AND p.proname IN ('capture_action_queue_intent', 'require_bound_action_queue_job',
      'claim_action_attempt', 'queue_project_action_review', 'queue_claim_action_delivery',
      'queue_action_delivery_target', 'queue_record_action_delivery', 'release_dead_action_attempt',
      'queue_release_dead_action_delivery') LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner', f);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION
  core.queue_claim_action_delivery(uuid, uuid, text, bigint, uuid, integer),
  core.queue_action_delivery_target(uuid),
  core.queue_record_action_delivery(uuid, uuid, uuid, integer, text, text),
  core.queue_release_dead_action_delivery(uuid, uuid, integer)
  TO agentdb_queue_coordinator;
