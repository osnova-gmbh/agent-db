-- Serialize every queue transaction with the recovery freeze switch. The
-- shared row lock survives until the caller commits or rolls back.
CREATE FUNCTION core.queue_require_recovery_active() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_mode text;
BEGIN
  SELECT mode INTO v_mode FROM core.recovery_state
    WHERE state_key='singleton' FOR SHARE;
  IF v_mode IS DISTINCT FROM 'active' THEN
    PERFORM core.fail_closed('permission_denied','recovery freeze');
  END IF;
END; $$;
ALTER FUNCTION core.queue_require_recovery_active() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_require_recovery_active() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_require_recovery_active()
  TO agentdb_queue_api,agentdb_queue_coordinator;

-- All core producers eventually insert a dispatch. This covers direct SQL
-- callers that bypass the API admission port while recovery is frozen.
CREATE FUNCTION core.queue_fence_new_dispatch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN NEW;
END; $$;
ALTER FUNCTION core.queue_fence_new_dispatch() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fence_new_dispatch() FROM PUBLIC;
CREATE TRIGGER queue_dispatch_recovery_fence BEFORE INSERT ON core.queue_dispatches
  FOR EACH ROW EXECUTE FUNCTION core.queue_fence_new_dispatch();

-- Direct SQL callers must observe the same fence as the HTTP queue ports.
ALTER FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea)
  RENAME TO queue_claim_delivery_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_claim_delivery_before_recovery_fence(uuid,uuid,integer,text,bytea)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.queue_claim_delivery(p_dispatch uuid,p_job uuid,p_retry integer,
  p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_claim_delivery_before_recovery_fence(
    p_dispatch,p_job,p_retry,p_key,p_hash);
END; $$;
ALTER FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea)
  TO agentdb_queue_api;

ALTER FUNCTION core.queue_replay_claim(text,bytea)
  RENAME TO queue_replay_claim_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_replay_claim_before_recovery_fence(text,bytea)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.queue_replay_claim(p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_replay_claim_before_recovery_fence(p_key,p_hash);
END; $$;
ALTER FUNCTION core.queue_replay_claim(text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_claim(text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_claim(text,bytea) TO agentdb_queue_api;

ALTER FUNCTION core.queue_claim_action_review(uuid,integer,text)
  RENAME TO queue_claim_action_review_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_claim_action_review_before_recovery_fence(uuid,integer,text)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.queue_claim_action_review(p_job uuid,p_retry integer,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_claim_action_review_before_recovery_fence(p_job,p_retry,p_key);
END; $$;
ALTER FUNCTION core.queue_claim_action_review(uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_action_review(uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_action_review(uuid,integer,text) TO agentdb_queue_api;

ALTER FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  RENAME TO queue_decide_action_review_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_decide_action_review_before_recovery_fence(uuid,integer,text,text,bytea)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.queue_decide_action_review(p_job uuid,p_retry integer,
  p_decision text,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_decide_action_review_before_recovery_fence(
    p_job,p_retry,p_decision,p_key,p_hash);
END; $$;
ALTER FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  TO agentdb_queue_api;

ALTER FUNCTION core.queue_replay_action_review_claim(text)
  RENAME TO queue_replay_action_review_claim_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_claim_before_recovery_fence(text)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.queue_replay_action_review_claim(p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_replay_action_review_claim_before_recovery_fence(p_key);
END; $$;
ALTER FUNCTION core.queue_replay_action_review_claim(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_action_review_claim(text) TO agentdb_queue_api;

ALTER FUNCTION core.queue_replay_action_review_decision(text,bytea)
  RENAME TO queue_replay_action_review_decision_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_decision_before_recovery_fence(text,bytea)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.queue_replay_action_review_decision(p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_replay_action_review_decision_before_recovery_fence(p_key,p_hash);
END; $$;
ALTER FUNCTION core.queue_replay_action_review_decision(text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_decision(text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_action_review_decision(text,bytea)
  TO agentdb_queue_api;

ALTER FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  RENAME TO register_mailbox_queue_source_before_recovery_fence;
REVOKE ALL ON FUNCTION core.register_mailbox_queue_source_before_recovery_fence(uuid,text,text,text,uuid,text,bytea)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.register_mailbox_queue_source(p_source uuid,p_name text,
  p_namespace text,p_checkpoint text,p_scanner uuid,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.register_mailbox_queue_source_before_recovery_fence(
    p_source,p_name,p_namespace,p_checkpoint,p_scanner,p_key,p_hash);
END; $$;
ALTER FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.register_mailbox_queue_source(uuid,text,text,text,uuid,text,bytea)
  TO agentdb_queue_api;

ALTER FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text)
  RENAME TO mailbox_claim_delivery_before_recovery_fence;
REVOKE ALL ON FUNCTION core.mailbox_claim_delivery_before_recovery_fence(uuid,text,uuid,integer,text)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.mailbox_claim_delivery(p_source uuid,p_kind text,
  p_job uuid,p_retry integer,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.mailbox_claim_delivery_before_recovery_fence(
    p_source,p_kind,p_job,p_retry,p_key);
END; $$;
ALTER FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_claim_delivery(uuid,text,uuid,integer,text)
  TO agentdb_queue_api;

-- Admission, heartbeat, scan completion and attachment completion all
-- validate this live-delivery bridge before changing their business rows.
ALTER FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer)
  RENAME TO mailbox_live_delivery_before_recovery_fence;
REVOKE ALL ON FUNCTION core.mailbox_live_delivery_before_recovery_fence(uuid,text,uuid,integer)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.mailbox_live_delivery(p_source uuid,p_kind text,
  p_job uuid,p_retry integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.mailbox_live_delivery_before_recovery_fence(p_source,p_kind,p_job,p_retry);
END; $$;
ALTER FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_live_delivery(uuid,text,uuid,integer)
  TO agentdb_queue_api;

ALTER FUNCTION core.mailbox_replay_claim(uuid,text,text)
  RENAME TO mailbox_replay_claim_before_recovery_fence;
REVOKE ALL ON FUNCTION core.mailbox_replay_claim_before_recovery_fence(uuid,text,text)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.mailbox_replay_claim(p_source uuid,p_kind text,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.mailbox_replay_claim_before_recovery_fence(p_source,p_kind,p_key);
END; $$;
ALTER FUNCTION core.mailbox_replay_claim(uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_replay_claim(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_replay_claim(uuid,text,text) TO agentdb_queue_api;

ALTER FUNCTION core.mailbox_replay_result(uuid,text,text,bytea)
  RENAME TO mailbox_replay_result_before_recovery_fence;
REVOKE ALL ON FUNCTION core.mailbox_replay_result_before_recovery_fence(uuid,text,text,bytea)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.mailbox_replay_result(p_source uuid,p_kind text,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.mailbox_replay_result_before_recovery_fence(
    p_source,p_kind,p_key,p_hash);
END; $$;
ALTER FUNCTION core.mailbox_replay_result(uuid,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_replay_result(uuid,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_replay_result(uuid,text,text,bytea)
  TO agentdb_queue_api;

ALTER FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid)
  RENAME TO mailbox_bind_attachment_before_recovery_fence;
REVOKE ALL ON FUNCTION core.mailbox_bind_attachment_before_recovery_fence(uuid,text,text,text,uuid)
  FROM PUBLIC,agentdb_queue_api;
CREATE FUNCTION core.mailbox_bind_attachment(p_source uuid,p_event text,
  p_message text,p_ref text,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.mailbox_bind_attachment_before_recovery_fence(
    p_source,p_event,p_message,p_ref,p_job);
END; $$;
ALTER FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_bind_attachment(uuid,text,text,text,uuid)
  TO agentdb_queue_api;

-- The ordinary action transition route is a second way to approve/reject a
-- queued review. Fence it even when a transition creates no successor job.
ALTER FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  RENAME TO cmd_transition_action_before_recovery_fence;
REVOKE ALL ON FUNCTION core.cmd_transition_action_before_recovery_fence(uuid,bigint,text,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_transition_action(p_action uuid,p_version bigint,
  p_lifecycle text,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.cmd_transition_action_before_recovery_fence(
    p_action,p_version,p_lifecycle,p_key,p_hash);
END; $$;
ALTER FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_action(uuid,bigint,text,text,bytea)
  TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer)
  RENAME TO queue_release_timer_before_recovery_fence;
REVOKE ALL ON FUNCTION core.queue_release_timer_before_recovery_fence(uuid,uuid,uuid,uuid,integer)
  FROM PUBLIC,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_release_timer(p_tenant uuid,p_timer uuid,p_wait uuid,
  p_job uuid,p_retry integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_release_timer_before_recovery_fence(
    p_tenant,p_timer,p_wait,p_job,p_retry);
END; $$;
ALTER FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer)
  TO agentdb_queue_coordinator;

UPDATE core.component_versions
  SET version='000142__queue_recovery_fence',recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='2f11ed535d3b22dbf0242590a95d0a7ebf427d9fdc9245c5eb4d2d62b8c00c12',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
