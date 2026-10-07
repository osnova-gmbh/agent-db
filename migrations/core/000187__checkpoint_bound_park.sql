-- SR-07, first change: a worker parks the exact current v2 checkpoint it named.
-- The queue mutation receipt is still the replay authority for fetched delivery.

CREATE FUNCTION core.require_park_checkpoint(
  p_attempt_id uuid,
  p_generation integer,
  p_checkpoint_id uuid
)
RETURNS core.checkpoints
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_latest uuid;
  v_execution uuid;
BEGIN
  IF p_checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint id required');
  END IF;
  -- This lock serializes another execution/checkpoint write and the park.
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_checkpoint
    FROM core.checkpoints
   WHERE tenant_id = v_attempt.tenant_id
     AND checkpoint_id = p_checkpoint_id
     AND attempt_id = p_attempt_id;
  IF v_checkpoint.checkpoint_id IS NULL
     OR v_checkpoint.format_version IS DISTINCT FROM 2
     OR v_checkpoint.payload ->> 'format' IS DISTINCT FROM 'agentdb.checkpoint.v2' THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'checkpoint v2 required');
  END IF;
  v_execution := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
  IF v_execution IS NULL OR v_checkpoint.execution_id IS DISTINCT FROM v_execution THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'current checkpoint v2 required');
  END IF;
  SELECT checkpoint_id INTO v_latest
    FROM core.checkpoints
   WHERE tenant_id = v_attempt.tenant_id
     AND attempt_id = p_attempt_id
     AND format_version = 2
     AND payload ->> 'format' = 'agentdb.checkpoint.v2'
   ORDER BY created_at DESC, checkpoint_id DESC
   LIMIT 1;
  IF v_latest IS DISTINCT FROM p_checkpoint_id THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'latest checkpoint v2 required');
  END IF;
  PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
  RETURN v_checkpoint;
END;
$$;
ALTER FUNCTION core.require_park_checkpoint(uuid, integer, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_park_checkpoint(uuid, integer, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

CREATE FUNCTION core.bind_park_resume(
  p_attempt_id uuid,
  p_checkpoint_id uuid,
  p_execution_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  UPDATE core.work_items work
     SET resume_checkpoint_id = p_checkpoint_id,
         prior_execution_id = p_execution_id,
         version = work.version + 1,
         updated_at = core.now()
    FROM core.work_attempts attempt
    JOIN core.checkpoints checkpoint
      ON checkpoint.tenant_id = attempt.tenant_id
     AND checkpoint.attempt_id = attempt.attempt_id
     AND checkpoint.checkpoint_id = p_checkpoint_id
     AND checkpoint.execution_id = p_execution_id
     AND checkpoint.format_version = 2
   WHERE attempt.attempt_id = p_attempt_id
     AND attempt.lifecycle = 'parked'
     AND work.tenant_id = attempt.tenant_id
     AND work.work_item_id = attempt.work_item_id
     AND work.lifecycle IN ('queued', 'parked');
  IF NOT FOUND THEN
    PERFORM core.fail_closed('invalid_transition', 'park resume binding');
  END IF;
END;
$$;
ALTER FUNCTION core.bind_park_resume(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_park_resume(uuid, uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

-- The old direct signature cannot remain executable as an unbound bypass.
DROP FUNCTION core.cmd_park_attempt(uuid, integer);
CREATE FUNCTION core.cmd_park_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_checkpoint_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_checkpoint core.checkpoints%ROWTYPE;
  v_result jsonb;
BEGIN
  v_checkpoint := core.require_park_checkpoint(
    p_attempt_id, p_generation, p_checkpoint_id
  );
  IF EXISTS (
    SELECT 1 FROM core.work_attempts
     WHERE attempt_id = p_attempt_id AND pgboss_job_id IS NOT NULL
  ) THEN
    PERFORM core.fail_closed('invalid_transition', 'queue delivery required');
  END IF;
  PERFORM core.require_unmanaged_attempt(p_attempt_id);
  v_result := core.unmanaged_park_attempt(p_attempt_id, p_generation);
  PERFORM core.bind_park_resume(
    p_attempt_id, p_checkpoint_id, v_checkpoint.execution_id
  );
  RETURN v_result || jsonb_build_object('priorExecutionId', v_checkpoint.execution_id);
END;
$$;
ALTER FUNCTION core.cmd_park_attempt(uuid, integer, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid, integer, uuid)
  TO agentdb_api, agentdb_coordinator;

-- Preserve the existing fetched-delivery transaction and pg-boss settlement.
-- Only the new guarded signature is executable by the queue role.
ALTER FUNCTION core.queue_park_attempt(uuid, integer, text)
  RENAME TO queue_park_attempt_unbound;
REVOKE ALL ON FUNCTION core.queue_park_attempt_unbound(uuid, integer, text)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api, agentdb_queue_coordinator;
CREATE FUNCTION core.queue_park_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_token text,
  p_checkpoint_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_checkpoint core.checkpoints%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.queue_delivery_target(
    p_attempt_id, core.current_principal_id(), p_token
  );
  v_checkpoint := core.require_park_checkpoint(
    p_attempt_id, p_generation, p_checkpoint_id
  );
  v_result := core.queue_park_attempt_unbound(
    p_attempt_id, p_generation, p_token
  );
  PERFORM core.bind_park_resume(
    p_attempt_id, p_checkpoint_id, v_checkpoint.execution_id
  );
  RETURN v_result || jsonb_build_object('priorExecutionId', v_checkpoint.execution_id);
END;
$$;
ALTER FUNCTION core.queue_park_attempt(uuid, integer, text, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_park_attempt(uuid, integer, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_park_attempt(uuid, integer, text, uuid)
  TO agentdb_queue_api;

UPDATE core.component_versions
   SET version = '000187__checkpoint_bound_park', recorded_at = clock_timestamp()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = '2280b5197c67e5ae38e0051393be388bef72c6a96bc9115219b22b7c0aa13eed',
       recorded_at = clock_timestamp()
 WHERE component = 'openapi';
UPDATE core.component_versions
   SET version = '1/0.1.6', recorded_at = clock_timestamp()
 WHERE component = 'sdk';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object(
    'productVersion', '0.1.0',
    'apiVersion', '0.1.0',
    'schemaSurface', (SELECT version FROM core.component_versions WHERE component = 'schema'),
    'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.6',
    'claimPayloadVersion', 1
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
