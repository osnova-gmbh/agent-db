-- Action delivery is a durable transition, separate from work dispatch.
-- The queue job is bound inside the transaction that made an action runnable.
CREATE TABLE core.action_queue_jobs (
  tenant_id uuid NOT NULL,
  action_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('dispatch','reconcile','review')),
  transition_version bigint NOT NULL CHECK (transition_version>=1),
  queue_name text NOT NULL,
  pgboss_job_id uuid,
  queue_transaction_nonce uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,action_id,kind,transition_version),
  UNIQUE (pgboss_job_id),
  FOREIGN KEY (tenant_id,action_id) REFERENCES core.actions(tenant_id,action_id)
);
ALTER TABLE core.action_queue_jobs OWNER TO agentdb_owner;
REVOKE ALL ON core.action_queue_jobs FROM PUBLIC;

CREATE FUNCTION core.capture_action_queue_intent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_kind text; v_nonce text;
BEGIN
  IF TG_OP='UPDATE' AND NEW.lifecycle IS NOT DISTINCT FROM OLD.lifecycle THEN
    RETURN NULL;
  END IF;
  v_kind:=CASE
    WHEN NEW.lifecycle IN ('prepared','approved','retry_authorized') THEN 'dispatch'
    WHEN NEW.lifecycle='reconciliation_required' THEN 'reconcile'
    WHEN NEW.lifecycle='awaiting_approval' THEN 'review'
    ELSE NULL END;
  IF v_kind IS NULL THEN RETURN NULL; END IF;
  v_nonce:=current_setting('agentdb.queue_transaction_nonce',true);
  INSERT INTO core.action_queue_jobs(tenant_id,action_id,kind,transition_version,
    queue_name,queue_transaction_nonce)
  VALUES(NEW.tenant_id,NEW.action_id,v_kind,NEW.version,
    CASE WHEN v_kind='review' THEN 'agentdb.action.review.'||NEW.tenant_id::text
      ELSE 'agentdb.action.'||v_kind END,NULLIF(v_nonce,'')::uuid);
  RETURN NULL;
END; $$;
ALTER FUNCTION core.capture_action_queue_intent() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_action_queue_intent() FROM PUBLIC;
CREATE TRIGGER capture_action_queue_intent AFTER INSERT OR UPDATE OF lifecycle
  ON core.actions FOR EACH ROW EXECUTE FUNCTION core.capture_action_queue_intent();

CREATE FUNCTION core.require_bound_action_queue_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_job core.action_queue_jobs%ROWTYPE; v_lifecycle text; v_enabled boolean;
BEGIN
  SELECT * INTO v_job FROM core.action_queue_jobs WHERE tenant_id=NEW.tenant_id
    AND action_id=NEW.action_id AND kind=NEW.kind
    AND transition_version=NEW.transition_version;
  IF v_job.action_id IS NULL THEN RETURN NULL; END IF;
  SELECT lifecycle INTO v_lifecycle FROM core.actions WHERE tenant_id=NEW.tenant_id
    AND action_id=NEW.action_id;
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  IF v_job.pgboss_job_id IS NULL AND (v_job.queue_transaction_nonce IS NOT NULL OR v_enabled)
    AND ((v_job.kind='dispatch' AND v_lifecycle IN ('prepared','approved','retry_authorized'))
      OR (v_job.kind='reconcile' AND v_lifecycle='reconciliation_required')
      OR (v_job.kind='review' AND v_lifecycle='awaiting_approval')) THEN
    PERFORM core.fail_closed('invalid_transition','action missing queue job');
  END IF;
  RETURN NULL;
END; $$;
ALTER FUNCTION core.require_bound_action_queue_job() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_bound_action_queue_job() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER action_requires_queue_job AFTER INSERT OR UPDATE
  ON core.action_queue_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION core.require_bound_action_queue_job();

CREATE FUNCTION core.queue_action_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid; v_target core.action_queue_jobs%ROWTYPE;
  v_result jsonb:='[]'::jsonb;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','action transaction'); END IF;
  FOR v_target IN SELECT q.* FROM core.action_queue_jobs q
    JOIN core.actions a ON a.tenant_id=q.tenant_id AND a.action_id=q.action_id
    WHERE q.queue_transaction_nonce=v_nonce AND q.pgboss_job_id IS NULL
      AND ((q.kind='dispatch' AND a.lifecycle IN ('prepared','approved','retry_authorized'))
        OR (q.kind='reconcile' AND a.lifecycle='reconciliation_required')
        OR (q.kind='review' AND a.lifecycle='awaiting_approval'))
    ORDER BY q.action_id,q.transition_version FOR UPDATE OF q
  LOOP
    v_result:=v_result || jsonb_build_array(jsonb_build_object(
      'tenantId',v_target.tenant_id,'actionId',v_target.action_id,'kind',v_target.kind,
      'transitionVersion',v_target.transition_version::text,
      'queueName',v_target.queue_name,
      'businessKey','action:'||v_target.action_id::text,
      'retryLimit',2,'retryDelay',60));
  END LOOP;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_action_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_transaction_targets()
  TO agentdb_queue_api,agentdb_queue_coordinator;

CREATE FUNCTION core.queue_bind_action_job(p_tenant uuid,p_action uuid,p_kind text,p_version bigint,p_job uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target core.action_queue_jobs%ROWTYPE; v_nonce uuid;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','action transaction'); END IF;
  SELECT * INTO v_target FROM core.action_queue_jobs
    WHERE tenant_id=p_tenant AND action_id=p_action AND kind=p_kind AND transition_version=p_version
      AND queue_transaction_nonce=v_nonce FOR UPDATE;
  IF v_target.action_id IS NULL OR v_target.pgboss_job_id IS NOT NULL THEN
    PERFORM core.fail_closed('not_found','action transition'); END IF;
  IF NOT EXISTS(SELECT 1 FROM pgboss.job j WHERE j.id=p_job
    AND j.name=v_target.queue_name AND j.state IN ('created','retry')
    AND j.data->>'tenantId'=p_tenant::text
    AND j.data->>'actionId'=p_action::text AND j.data->>'kind'=p_kind
    AND j.data->>'transitionVersion'=p_version::text) THEN
    PERFORM core.fail_closed('not_found','action queue job'); END IF;
  UPDATE core.action_queue_jobs SET pgboss_job_id=p_job,queue_transaction_nonce=NULL
    WHERE tenant_id=v_target.tenant_id AND action_id=p_action AND kind=p_kind
      AND transition_version=p_version;
  WITH retired AS (
    UPDATE core.outbox_messages SET lifecycle='published',updated_at=clock_timestamp(),
      claimed_by=NULL,claim_token_hash=NULL,lease_expires_at=NULL
      WHERE tenant_id=v_target.tenant_id AND lifecycle IN ('pending','publishing')
        AND destination=CASE WHEN p_kind='dispatch' THEN 'action.dispatch'
          WHEN p_kind='reconcile' THEN 'action.reconcile' ELSE 'action.review' END
        AND payload->>'actionId'=p_action::text RETURNING outbox_id
  )
  INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
    SELECT outbox_id,p_job::text FROM retired ON CONFLICT (outbox_id) DO NOTHING;
END; $$;
ALTER FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid)
  TO agentdb_queue_api,agentdb_queue_coordinator;
