-- Retire publication rows already bound to a real pg-boss job and keep legacy
-- publishing available for unbound dispatches during the A1 rollout.
WITH retired AS (
  UPDATE core.outbox_messages o SET lifecycle='published',updated_at=clock_timestamp(),
    claimed_by=NULL,claim_token_hash=NULL,lease_expires_at=NULL
    FROM core.queue_dispatches d
    WHERE o.destination='queue.publication' AND o.lifecycle IN ('pending','publishing')
      AND d.tenant_id=o.tenant_id AND d.dispatch_id=(o.payload->>'dispatchId')::uuid
      AND d.pgboss_job_id IS NOT NULL
    RETURNING o.outbox_id,d.pgboss_job_id
)
INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
  SELECT outbox_id,pgboss_job_id::text FROM retired ON CONFLICT (outbox_id) DO NOTHING;

CREATE OR REPLACE FUNCTION core.cmd_claim_queue_outbox(
  p_limit integer,
  p_claimed_by text,
  p_token_hash bytea,
  p_lease_seconds integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claimed jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  IF p_claimed_by IS NULL OR length(btrim(p_claimed_by)) = 0 OR length(p_claimed_by) > 128
     OR p_token_hash IS NULL OR octet_length(p_token_hash) <> 32 THEN
    PERFORM core.fail_closed('validation_failed', 'outbox claim');
  END IF;
  WITH candidates AS (
    SELECT o.outbox_id
      FROM core.outbox_messages o
     WHERE o.destination = 'queue.publication'
       AND EXISTS (SELECT 1 FROM core.queue_dispatches d WHERE d.tenant_id = o.tenant_id
         AND d.dispatch_id = (o.payload->>'dispatchId')::uuid
         AND d.lifecycle IN ('pending','published') AND d.pgboss_job_id IS NULL
         AND d.eligible_at <= core.now())
       AND (
         o.lifecycle = 'pending'
         OR (o.lifecycle = 'publishing' AND o.lease_expires_at <= clock_timestamp())
       )
     ORDER BY o.created_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 100)
     FOR UPDATE SKIP LOCKED
  ),
  updated AS (
    UPDATE core.outbox_messages o
       SET lifecycle = 'publishing',
           generation = o.generation + 1,
           claimed_by = p_claimed_by,
           claim_token_hash = p_token_hash,
           lease_expires_at = clock_timestamp()
             + make_interval(secs => LEAST(GREATEST(p_lease_seconds, 5), 3600)),
           updated_at = clock_timestamp()
      FROM candidates c
     WHERE o.outbox_id = c.outbox_id
       AND (
         o.lifecycle = 'pending'
         OR (o.lifecycle = 'publishing' AND o.lease_expires_at <= clock_timestamp())
       )
    RETURNING o.outbox_id, o.tenant_id, o.payload, o.generation
  )
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object(
      'outboxId', u.outbox_id,
      'tenantId', u.tenant_id,
      'payload', u.payload,
      'generation', u.generation
    )),
    '[]'::jsonb
  )
    INTO v_claimed
    FROM updated u;
  RETURN v_claimed;
END;
$$;

ALTER FUNCTION core.cmd_claim_queue_outbox(integer,text,bytea,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_queue_outbox(integer,text,bytea,integer) FROM PUBLIC,agentdb_api;
GRANT EXECUTE ON FUNCTION core.cmd_claim_queue_outbox(integer,text,bytea,integer) TO agentdb_coordinator;
