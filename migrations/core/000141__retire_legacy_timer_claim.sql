-- Keep the old timer claimer available for the pre-cutover drain only. Once
-- enabled, a bound timer may fire exclusively through its fetched pg-boss job.
ALTER FUNCTION core.cmd_claim_due_timers(integer)
  RENAME TO cmd_claim_due_timers_before_cutover;
REVOKE ALL ON FUNCTION core.cmd_claim_due_timers_before_cutover(integer)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.cmd_claim_due_timers(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_enabled boolean;
BEGIN
  PERFORM core.require_coordinator_role();
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state
    WHERE singleton FOR SHARE;
  IF COALESCE(v_enabled,false) THEN
    PERFORM core.fail_closed('invalid_transition','legacy timer claimer retired');
  END IF;
  RETURN core.cmd_claim_due_timers_before_cutover(p_limit);
END; $$;
ALTER FUNCTION core.cmd_claim_due_timers(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_due_timers(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_due_timers(integer)
  TO agentdb_coordinator;

UPDATE core.component_versions
  SET version='000141__retire_legacy_timer_claim',recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='39e2cda02cd53b2a8093cf284b2a0e6b809801b6a713010377a43344bc5d0f60',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
