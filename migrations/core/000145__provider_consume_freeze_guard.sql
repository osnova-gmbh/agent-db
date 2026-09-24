-- Provider dispatch consumption authorizes an external write. The older
-- recovery check reads mode without locking its row, so freeze can commit
-- between that check and the authority consumption. Keep the prior body
-- private and serialize consumption with the queue recovery fence.
ALTER FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean)
  RENAME TO cmd_validate_provider_dispatch_before_freeze_guard;
REVOKE ALL ON FUNCTION core.cmd_validate_provider_dispatch_before_freeze_guard(uuid,integer,text,text,boolean)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;

CREATE FUNCTION core.cmd_validate_provider_dispatch(
  p_attempt uuid,p_generation integer,p_sha256 text,p_token text,p_consume boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_consume IS NULL THEN
    PERFORM core.fail_closed('validation_failed','provider consume mode');
  END IF;
  IF p_consume THEN
    PERFORM core.queue_require_recovery_active();
  END IF;
  RETURN core.cmd_validate_provider_dispatch_before_freeze_guard(
    p_attempt,p_generation,p_sha256,p_token,p_consume);
END; $$;
ALTER FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_validate_provider_dispatch(uuid,integer,text,text,boolean)
  TO agentdb_api;

UPDATE core.component_versions SET version='000145__provider_consume_freeze_guard',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions
  SET version='12364ee10033500a21c14f8f25c71663e03eaefced2cd50ef29733b1ec63c145',
    recorded_at=clock_timestamp() WHERE component='openapi';
