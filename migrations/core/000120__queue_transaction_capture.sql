-- Tag dispatches created by a trusted API/coordinator transaction. The tag
-- survives nested functions and SAVEPOINTs, unlike comparing tuple xmin.
ALTER TABLE core.queue_dispatches ADD COLUMN queue_transaction_nonce uuid;
CREATE INDEX queue_dispatches_transaction_nonce_idx
  ON core.queue_dispatches(queue_transaction_nonce)
  WHERE queue_transaction_nonce IS NOT NULL;

CREATE FUNCTION core.capture_queue_transaction_nonce() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce text := current_setting('agentdb.queue_transaction_nonce',true);
BEGIN
  IF v_nonce IS NOT NULL AND v_nonce<>'' THEN
    NEW.queue_transaction_nonce:=v_nonce::uuid;
  END IF;
  RETURN NEW;
END; $$;
ALTER FUNCTION core.capture_queue_transaction_nonce() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_queue_transaction_nonce() FROM PUBLIC;
CREATE TRIGGER capture_queue_transaction_nonce BEFORE INSERT ON core.queue_dispatches
  FOR EACH ROW EXECUTE FUNCTION core.capture_queue_transaction_nonce();

-- C1 enables this only after historical unbound work has been drained/fenced.
CREATE TABLE core.queue_cutover_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
ALTER TABLE core.queue_cutover_state OWNER TO agentdb_owner;
REVOKE ALL ON core.queue_cutover_state FROM PUBLIC;
INSERT INTO core.queue_cutover_state(singleton,enabled) VALUES(true,false);

CREATE FUNCTION core.require_bound_queue_dispatch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_job uuid; v_nonce uuid; v_enabled boolean; v_lifecycle text;
BEGIN
  SELECT pgboss_job_id,queue_transaction_nonce,lifecycle INTO v_job,v_nonce,v_lifecycle
    FROM core.queue_dispatches WHERE tenant_id=NEW.tenant_id
      AND dispatch_id=NEW.dispatch_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  IF v_job IS NULL AND v_lifecycle IN ('pending','published')
    AND (v_nonce IS NOT NULL OR v_enabled) THEN
    PERFORM core.fail_closed('invalid_transition','dispatch missing queue job');
  END IF;
  RETURN NULL;
END; $$;
ALTER FUNCTION core.require_bound_queue_dispatch() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_bound_queue_dispatch() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER queue_dispatch_requires_job
  AFTER INSERT OR UPDATE ON core.queue_dispatches
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION core.require_bound_queue_dispatch();

CREATE FUNCTION core.queue_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid; v_dispatch core.queue_dispatches%ROWTYPE;
  v_pool uuid; v_name text; v_max integer; v_delay integer; v_base integer;
  v_targets jsonb:='[]'::jsonb;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','queue transaction'); END IF;
  FOR v_dispatch IN SELECT * FROM core.queue_dispatches
    WHERE queue_transaction_nonce=v_nonce AND pgboss_job_id IS NULL
      AND lifecycle IN ('pending','published') ORDER BY dispatch_id FOR UPDATE
  LOOP
    SELECT COALESCE(r.pool_id,w.pool_id) INTO v_pool FROM core.work_items w
      LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
      WHERE w.tenant_id=v_dispatch.tenant_id AND w.work_item_id=v_dispatch.work_item_id;
    IF v_pool IS NULL THEN PERFORM core.fail_closed('route_not_found','queue pool'); END IF;
    v_name:=core.queue_name_for_pool(v_pool);
    SELECT p.max_attempts,p.retry_delay_seconds,p.attempts INTO v_max,v_delay,v_base
      FROM core.processing_items p WHERE p.tenant_id=v_dispatch.tenant_id
        AND p.dispatch_id=v_dispatch.dispatch_id;
    v_max:=COALESCE(v_max,3); v_delay:=COALESCE(v_delay,60);
    v_base:=COALESCE(v_base,0);
    IF v_base>=v_max THEN PERFORM core.fail_closed('invalid_transition','attempt budget'); END IF;
    IF v_dispatch.eligible_at='infinity'::timestamptz THEN
      PERFORM core.fail_closed('invalid_transition','dispatch due time'); END IF;
    UPDATE core.queue_dispatches SET queue_name=v_name,pgboss_attempt_base=v_base
      WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=v_dispatch.dispatch_id;
    v_targets:=v_targets || jsonb_build_array(jsonb_build_object(
      'dispatchId',v_dispatch.dispatch_id,'queueName',v_name,
      'businessKey',v_dispatch.business_key,'retryLimit',v_max-v_base-1,
      'retryDelay',v_delay,'startAfter',CASE
        WHEN v_dispatch.eligible_at<=clock_timestamp() THEN NULL
        ELSE v_dispatch.eligible_at END));
  END LOOP;
  RETURN v_targets;
END; $$;
ALTER FUNCTION core.queue_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_transaction_targets()
  TO agentdb_queue_api,agentdb_queue_coordinator;

CREATE FUNCTION core.queue_bind_transaction_job(p_dispatch uuid,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_dispatch core.queue_dispatches%ROWTYPE; v_nonce uuid;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','queue transaction'); END IF;
  SELECT * INTO v_dispatch FROM core.queue_dispatches
    WHERE dispatch_id=p_dispatch AND queue_transaction_nonce=v_nonce FOR UPDATE;
  IF v_dispatch.dispatch_id IS NULL OR v_dispatch.pgboss_job_id IS NOT NULL THEN
    PERFORM core.fail_closed('not_found','new dispatch'); END IF;
  IF NOT EXISTS(SELECT 1 FROM pgboss.job j WHERE j.id=p_job
    AND j.name=v_dispatch.queue_name AND j.data->>'dispatchId'=p_dispatch::text
    AND j.state IN ('created','retry')) THEN
    PERFORM core.fail_closed('not_found','queue job'); END IF;
  UPDATE core.queue_dispatches SET pgboss_job_id=p_job,lifecycle='published',
    queue_transaction_nonce=NULL WHERE tenant_id=v_dispatch.tenant_id
      AND dispatch_id=p_dispatch;
  WITH retired AS (
    UPDATE core.outbox_messages SET lifecycle='published',updated_at=clock_timestamp(),
      claimed_by=NULL,claim_token_hash=NULL,lease_expires_at=NULL
      WHERE tenant_id=v_dispatch.tenant_id AND destination='queue.publication'
        AND payload->>'dispatchId'=p_dispatch::text AND lifecycle IN ('pending','publishing')
      RETURNING outbox_id
  )
  INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
    SELECT outbox_id,p_job::text FROM retired ON CONFLICT (outbox_id) DO NOTHING;
END; $$;
ALTER FUNCTION core.queue_bind_transaction_job(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_transaction_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_transaction_job(uuid,uuid)
  TO agentdb_queue_api,agentdb_queue_coordinator;
GRANT USAGE ON SCHEMA core TO agentdb_queue_coordinator;
