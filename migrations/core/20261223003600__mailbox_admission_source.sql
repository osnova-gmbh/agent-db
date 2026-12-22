-- The mailbox admission check reads the intake identity the way intake acceptance stores it.
--
-- core.cmd_accept_case_intake (20261223000500) stores the source and external event id
-- trimmed. core.require_mailbox_processing_admission (20261223000700) matched the registered
-- mailbox source and the live delivery against the untrimmed request values, so the
-- request's spelling decided whether the check applied. Both now use the trimmed values.

CREATE OR REPLACE FUNCTION core.require_mailbox_processing_admission(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; target jsonb; job text; retry text;
  v_source text := btrim(p->'intake'->>'source');
  v_event text := btrim(p->'intake'->>'externalEventId');
BEGIN
  SELECT * INTO s FROM core.mailbox_queue_sources
   WHERE tenant_id = core.current_tenant_id() AND source_key = v_source;
  IF s.source_id IS NULL THEN RETURN; END IF;
  job := NULLIF(current_setting('agentdb.mailbox_job_id', true), '');
  retry := NULLIF(current_setting('agentdb.mailbox_retry_count', true), '');
  IF job IS NULL OR retry IS NULL
     OR job !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR retry !~ '^[0-9]{1,9}$' THEN
    PERFORM core.fail_closed('stale_attempt', 'mailbox admission delivery required');
  END IF;
  target := core.mailbox_live_delivery(s.source_id, 'attachment', job::uuid, retry::integer);
  PERFORM core.mailbox_claim_owner(s.source_id, 'attachment', job::uuid, retry::integer);
  IF target->>'source' IS DISTINCT FROM v_source
     OR target->>'eventId' IS DISTINCT FROM v_event
     OR s.namespace IS DISTINCT FROM p->>'namespace' THEN
    PERFORM core.fail_closed('idempotency_conflict', 'mailbox admission identity');
  END IF;
END $$;
