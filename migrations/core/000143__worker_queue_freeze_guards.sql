-- Direct grants must honor recovery freeze even when a caller bypasses the
-- TypeScript queue port. Private aliases retain the prior business behavior;
-- only the guarded names remain executable by runtime roles.
-- Replay, inventory, and cancellation-target readers stay available as reads.

ALTER FUNCTION core.queue_delivery_target(uuid,uuid,text) RENAME TO queue_delivery_target_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_delivery_target_before_freeze_guard(uuid,uuid,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_delivery_target(p_attempt uuid,p_worker uuid,p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_delivery_target_before_freeze_guard(p_attempt,p_worker,p_token);
END; $$;
ALTER FUNCTION core.queue_delivery_target(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_delivery_target(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_delivery_target(uuid,uuid,text) TO agentdb_api,agentdb_queue_api;

ALTER FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) RENAME TO queue_fail_attempt_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_fail_attempt_before_freeze_guard(uuid,integer,text,text,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_fail_attempt(p_attempt uuid,p_generation integer,p_token text,p_reason text,p_artifact uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_fail_attempt_before_freeze_guard(p_attempt,p_generation,p_token,p_reason,p_artifact);
END; $$;
ALTER FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) TO agentdb_queue_api;

ALTER FUNCTION core.queue_admission_target(uuid) RENAME TO queue_admission_target_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_admission_target_before_freeze_guard(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_admission_target(p_dispatch uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_admission_target_before_freeze_guard(p_dispatch);
END; $$;
ALTER FUNCTION core.queue_admission_target(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_admission_target(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_admission_target(uuid) TO agentdb_queue_api;

ALTER FUNCTION core.queue_bind_job(uuid,uuid) RENAME TO queue_bind_job_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_bind_job_before_freeze_guard(uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_bind_job(p_dispatch uuid,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_bind_job_before_freeze_guard(p_dispatch,p_job);
END; $$;
ALTER FUNCTION core.queue_bind_job(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_job(uuid,uuid) TO agentdb_queue_api;

ALTER FUNCTION core.queue_transaction_targets() RENAME TO queue_transaction_targets_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_transaction_targets_before_freeze_guard()
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_transaction_targets_before_freeze_guard();
END; $$;
ALTER FUNCTION core.queue_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_transaction_targets() TO agentdb_queue_api,agentdb_queue_coordinator;

ALTER FUNCTION core.queue_bind_transaction_job(uuid,uuid) RENAME TO queue_bind_transaction_job_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_bind_transaction_job_before_freeze_guard(uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_bind_transaction_job(p_dispatch uuid,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_bind_transaction_job_before_freeze_guard(p_dispatch,p_job);
END; $$;
ALTER FUNCTION core.queue_bind_transaction_job(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_transaction_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_transaction_job(uuid,uuid) TO agentdb_queue_api,agentdb_queue_coordinator;

ALTER FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea) RENAME TO queue_reserve_mutation_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_reserve_mutation_before_freeze_guard(uuid,uuid,text,text,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_reserve_mutation(p_attempt uuid,p_worker uuid,p_token text,p_action text,p_key text,p_hash bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_reserve_mutation_before_freeze_guard(p_attempt,p_worker,p_token,p_action,p_key,p_hash);
END; $$;
ALTER FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea) TO agentdb_queue_api;

ALTER FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb) RENAME TO queue_finish_mutation_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_finish_mutation_before_freeze_guard(uuid,uuid,text,text,bytea,jsonb)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_finish_mutation(p_attempt uuid,p_worker uuid,p_action text,p_key text,p_hash bytea,p_result jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_finish_mutation_before_freeze_guard(p_attempt,p_worker,p_action,p_key,p_hash,p_result);
END; $$;
ALTER FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb) TO agentdb_queue_api;

ALTER FUNCTION core.queue_finalize_run_cancel(uuid) RENAME TO queue_finalize_run_cancel_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel_before_freeze_guard(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_finalize_run_cancel(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_finalize_run_cancel_before_freeze_guard(p_run);
END; $$;
ALTER FUNCTION core.queue_finalize_run_cancel(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finalize_run_cancel(uuid) TO agentdb_queue_api;

ALTER FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) RENAME TO cmd_cancel_run_before_freeze_guard;
REVOKE ALL ON FUNCTION core.cmd_cancel_run_before_freeze_guard(uuid,bigint,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.cmd_cancel_run(p_run_id uuid,p_version bigint,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.cmd_cancel_run_before_freeze_guard(p_run_id,p_version,p_key,p_hash);
END; $$;
ALTER FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_run(uuid,bigint,text,bytea) TO agentdb_api,agentdb_coordinator,agentdb_queue_api;

-- Coordinator and mailbox mutations have the same direct-role fence.
ALTER FUNCTION core.queue_action_delivery_target(uuid) RENAME TO queue_action_delivery_target_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_action_delivery_target_before_freeze_guard(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_action_delivery_target(p_attempt uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_action_delivery_target_before_freeze_guard(p_attempt);
END; $$;
ALTER FUNCTION core.queue_action_delivery_target(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_delivery_target(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_delivery_target(uuid) TO agentdb_queue_coordinator;

ALTER FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text) RENAME TO queue_record_action_delivery_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_record_action_delivery_before_freeze_guard(uuid,uuid,uuid,integer,text,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_record_action_delivery(p_tenant uuid,p_action uuid,p_attempt uuid,p_generation integer,p_kind text,p_result text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_record_action_delivery_before_freeze_guard(p_tenant,p_action,p_attempt,p_generation,p_kind,p_result);
END; $$;
ALTER FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text) TO agentdb_queue_coordinator;

ALTER FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer) RENAME TO queue_claim_action_delivery_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_claim_action_delivery_before_freeze_guard(uuid,uuid,text,bigint,uuid,integer)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_claim_action_delivery(p_tenant uuid,p_action uuid,p_kind text,p_version bigint,p_job uuid,p_retry integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_claim_action_delivery_before_freeze_guard(p_tenant,p_action,p_kind,p_version,p_job,p_retry);
END; $$;
ALTER FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer) TO agentdb_queue_coordinator;

ALTER FUNCTION core.queue_action_transaction_targets() RENAME TO queue_action_transaction_targets_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_action_transaction_targets_before_freeze_guard()
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_action_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_action_transaction_targets_before_freeze_guard();
END; $$;
ALTER FUNCTION core.queue_action_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_transaction_targets() TO agentdb_queue_api,agentdb_queue_coordinator;

ALTER FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid) RENAME TO queue_bind_action_job_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_bind_action_job_before_freeze_guard(uuid,uuid,text,bigint,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_bind_action_job(p_tenant uuid,p_action uuid,p_kind text,p_version bigint,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_bind_action_job_before_freeze_guard(p_tenant,p_action,p_kind,p_version,p_job);
END; $$;
ALTER FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_action_job(uuid,uuid,text,bigint,uuid) TO agentdb_queue_api,agentdb_queue_coordinator;

ALTER FUNCTION core.queue_timer_transaction_targets() RENAME TO queue_timer_transaction_targets_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_timer_transaction_targets_before_freeze_guard()
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_timer_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.queue_timer_transaction_targets_before_freeze_guard();
END; $$;
ALTER FUNCTION core.queue_timer_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_timer_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_timer_transaction_targets() TO agentdb_queue_api,agentdb_queue_coordinator;

ALTER FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid) RENAME TO queue_bind_timer_job_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_bind_timer_job_before_freeze_guard(uuid,uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_bind_timer_job(p_tenant uuid,p_timer uuid,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_bind_timer_job_before_freeze_guard(p_tenant,p_timer,p_job);
END; $$;
ALTER FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid) TO agentdb_queue_api,agentdb_queue_coordinator;

ALTER FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb) RENAME TO mailbox_record_result_before_freeze_guard;
REVOKE ALL ON FUNCTION core.mailbox_record_result_before_freeze_guard(uuid,text,uuid,integer,text,bytea,jsonb)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.mailbox_record_result(p_source uuid,p_kind text,p_job uuid,p_retry integer,p_key text,p_hash bytea,p_result jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.mailbox_record_result_before_freeze_guard(p_source,p_kind,p_job,p_retry,p_key,p_hash,p_result);
END; $$;
ALTER FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_record_result(uuid,text,uuid,integer,text,bytea,jsonb) TO agentdb_queue_api;

ALTER FUNCTION core.queue_finish_action_review_cancellation(uuid) RENAME TO queue_finish_action_review_cancellation_before_freeze_guard;
REVOKE ALL ON FUNCTION core.queue_finish_action_review_cancellation_before_freeze_guard(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_finish_action_review_cancellation(p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.queue_finish_action_review_cancellation_before_freeze_guard(p_job);
END; $$;
ALTER FUNCTION core.queue_finish_action_review_cancellation(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finish_action_review_cancellation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finish_action_review_cancellation(uuid) TO agentdb_queue_api;

UPDATE core.component_versions
  SET version='000143__worker_queue_freeze_guards',recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='382c29e583a967af863a9fbe9666a6807e313bc25b4759196d1e8f8837415cad',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
