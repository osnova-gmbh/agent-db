-- Coordinator claims pending queue-publication outbox rows and marks them published.

CREATE FUNCTION core.cmd_claim_queue_outbox(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  WITH claimed AS (
    SELECT outbox_id
      FROM core.outbox_messages
     WHERE destination = 'queue.publication'
       AND lifecycle = 'pending'
     ORDER BY created_at
     LIMIT GREATEST(COALESCE(p_limit, 10), 1)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE core.outbox_messages o
     SET lifecycle = 'publishing',
         generation = o.generation + 1,
         lease_expires_at = clock_timestamp() + interval '30 seconds',
         updated_at = clock_timestamp()
    FROM claimed
   WHERE o.outbox_id = claimed.outbox_id;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'outboxId', o.outbox_id,
      'tenantId', o.tenant_id,
      'payload', o.payload,
      'generation', o.generation
    ))
      FROM core.outbox_messages o
     WHERE o.destination = 'queue.publication'
       AND o.lifecycle = 'publishing'
       AND o.lease_expires_at > clock_timestamp()
  ), '[]'::jsonb);
END;
$$;
ALTER FUNCTION core.cmd_claim_queue_outbox(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_queue_outbox(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_queue_outbox(integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finish_queue_outbox(p_outbox_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  UPDATE core.outbox_messages
     SET lifecycle = 'published',
         updated_at = clock_timestamp()
   WHERE outbox_id = p_outbox_id
     AND destination = 'queue.publication';
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'outbox');
  END IF;
  UPDATE core.queue_dispatches d
     SET lifecycle = 'published'
    FROM core.outbox_messages o
   WHERE o.outbox_id = p_outbox_id
     AND d.dispatch_id = (o.payload ->> 'dispatchId')::uuid
     AND d.lifecycle = 'pending';
  RETURN jsonb_build_object('outboxId', p_outbox_id, 'lifecycle', 'published');
END;
$$;
ALTER FUNCTION core.cmd_finish_queue_outbox(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_queue_outbox(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_queue_outbox(uuid)
  TO agentdb_api, agentdb_coordinator;
