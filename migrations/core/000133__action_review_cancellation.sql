-- Ordinary authorized approve/reject/cancel commands retire the prior review
-- job through pg-boss in the same transaction. Queue decision handlers settle
-- their own fetched job and are excluded from this cancellation intent.
CREATE TABLE core.action_review_cancellations (
  tenant_id uuid NOT NULL,
  action_id uuid NOT NULL,
  job_id uuid PRIMARY KEY,
  queue_name text NOT NULL,
  queue_transaction_nonce uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id,action_id) REFERENCES core.actions(tenant_id,action_id)
);
ALTER TABLE core.action_review_cancellations OWNER TO agentdb_owner;
REVOKE ALL ON core.action_review_cancellations FROM PUBLIC;

CREATE FUNCTION core.capture_action_review_cancellation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target core.action_queue_jobs%ROWTYPE;
  v_nonce uuid; v_enabled boolean;
BEGIN
  IF OLD.lifecycle<>'awaiting_approval' OR NEW.lifecycle='awaiting_approval' THEN
    RETURN NULL; END IF;
  SELECT * INTO v_target FROM core.action_queue_jobs
    WHERE tenant_id=NEW.tenant_id AND action_id=NEW.action_id
      AND kind='review' AND transition_version=OLD.version;
  IF v_target.pgboss_job_id IS NULL OR
    NULLIF(current_setting('agentdb.review_settlement_job_id',true),'')::uuid
      IS NOT DISTINCT FROM v_target.pgboss_job_id THEN RETURN NULL; END IF;
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  IF v_nonce IS NULL THEN
    IF v_enabled THEN PERFORM core.fail_closed('invalid_transition',
      'review cancellation requires queue transaction'); END IF;
    RETURN NULL;
  END IF;
  INSERT INTO core.action_review_cancellations
    (tenant_id,action_id,job_id,queue_name,queue_transaction_nonce)
  VALUES(NEW.tenant_id,NEW.action_id,v_target.pgboss_job_id,
    v_target.queue_name,v_nonce) ON CONFLICT (job_id) DO NOTHING;
  RETURN NULL;
END; $$;
ALTER FUNCTION core.capture_action_review_cancellation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_action_review_cancellation() FROM PUBLIC;
CREATE TRIGGER capture_action_review_cancellation AFTER UPDATE OF lifecycle
  ON core.actions FOR EACH ROW
  EXECUTE FUNCTION core.capture_action_review_cancellation();

CREATE FUNCTION core.queue_action_review_cancellations() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid; v_result jsonb;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied',
    'review cancellation transaction'); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('jobId',c.job_id,
    'queueName',c.queue_name) ORDER BY c.job_id),'[]'::jsonb)
    INTO v_result FROM core.action_review_cancellations c
    WHERE c.queue_transaction_nonce=v_nonce;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_action_review_cancellations() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_review_cancellations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_review_cancellations()
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_finish_action_review_cancellation(p_job uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied',
    'review cancellation transaction'); END IF;
  DELETE FROM core.action_review_cancellations
    WHERE job_id=p_job AND queue_transaction_nonce=v_nonce;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found',
    'review cancellation intent'); END IF;
END; $$;
ALTER FUNCTION core.queue_finish_action_review_cancellation(uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finish_action_review_cancellation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finish_action_review_cancellation(uuid)
  TO agentdb_queue_api;
