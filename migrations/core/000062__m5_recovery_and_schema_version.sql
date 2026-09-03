-- M5 recovery predicates, dispatch freeze, and six-surface publication.

CREATE TABLE core.outbox_delivery_evidence (
  outbox_id uuid PRIMARY KEY,
  job_id text NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT outbox_delivery_job_check CHECK (char_length(job_id) BETWEEN 1 AND 256)
);
ALTER TABLE core.outbox_delivery_evidence OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.outbox_delivery_evidence FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE core.outbox_delivery_evidence
  TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.dispatch_job_observations (
  dispatch_id uuid PRIMARY KEY,
  live_job_count integer NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT dispatch_job_count_check CHECK (live_job_count >= 0)
);
ALTER TABLE core.dispatch_job_observations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.dispatch_job_observations FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.dispatch_job_observations
  TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.action_reconciliation_dispositions (
  tenant_id uuid NOT NULL,
  action_id uuid NOT NULL,
  disposition text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, action_id),
  CONSTRAINT action_disposition_check
    CHECK (disposition IN ('applied', 'not_applied', 'unknown', 'reconciled'))
);
ALTER TABLE core.action_reconciliation_dispositions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_reconciliation_dispositions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.action_reconciliation_dispositions
  TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.recovery_leases (
  lease_key text PRIMARY KEY,
  kind text NOT NULL,
  expires_at timestamptz NOT NULL,
  CONSTRAINT recovery_lease_kind_check CHECK (kind IN ('publishing', 'maintenance'))
);
ALTER TABLE core.recovery_leases OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.recovery_leases FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE core.recovery_leases
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.recovery_mode()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT mode FROM core.recovery_state WHERE state_key = 'singleton';
$$;
ALTER FUNCTION core.recovery_mode() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.recovery_mode() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.recovery_mode() TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.enter_recovery_freeze()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  UPDATE core.recovery_state
     SET mode = 'freeze', updated_at = core.now()
   WHERE state_key = 'singleton';
  RETURN jsonb_build_object('mode', 'freeze');
END;
$$;
ALTER FUNCTION core.enter_recovery_freeze() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.enter_recovery_freeze() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.enter_recovery_freeze()
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.require_recovery_active()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.recovery_mode() = 'freeze' THEN
    PERFORM core.fail_closed('permission_denied', 'recovery freeze');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION core.recovery_predicates_ok()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM core.outbox_messages
     WHERE lifecycle = 'publishing' AND lease_expires_at < clock_timestamp()
  ) THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.recovery_leases WHERE expires_at < clock_timestamp()
  ) THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.queue_dispatches d
     WHERE d.lifecycle IN ('pending', 'published')
       AND COALESCE((
         SELECT o.live_job_count FROM core.dispatch_job_observations o
          WHERE o.dispatch_id = d.dispatch_id
       ), 0) > 1
  ) THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.outbox_messages o
     WHERE o.lifecycle = 'published'
       AND NOT EXISTS (
         SELECT 1 FROM core.outbox_delivery_evidence e WHERE e.outbox_id = o.outbox_id
       )
  ) THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.actions a
     WHERE a.lifecycle IN ('dispatching', 'unknown')
       AND NOT EXISTS (
         SELECT 1 FROM core.action_reconciliation_dispositions d
          WHERE d.tenant_id = a.tenant_id AND d.action_id = a.action_id
       )
  ) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$$;
ALTER FUNCTION core.recovery_predicates_ok() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.recovery_predicates_ok() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.recovery_predicates_ok()
  TO agentdb_api, agentdb_coordinator;
