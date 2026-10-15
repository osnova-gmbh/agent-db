-- A successor Gmail source can encounter a PDF already booked by a prior
-- source. Its durable predecessor checkpoint proves the old receipt and PDF;
-- completing the claimed delivery must not create another processing item.
CREATE OR REPLACE FUNCTION core.mailbox_confirm_attachment(p_source uuid,p_job uuid,p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target jsonb; v_source core.mailbox_queue_sources%ROWTYPE;
  v_intake uuid; v_processing uuid; v_bridge core.discovery_checkpoints%ROWTYPE;
  v_bridge_count integer; v_bridge_variants integer; v_bridges_valid boolean;
  v_bridge_key text; v_prior_job uuid;
BEGIN
  v_target:=core.mailbox_live_delivery(p_source,'attachment',p_job,p_retry);
  v_source:=core.require_mailbox_scanner(p_source);
  IF NOT EXISTS(SELECT 1 FROM core.mailbox_delivery_claims WHERE tenant_id=v_source.tenant_id
    AND source_id=p_source AND principal_id=core.current_principal_id()
    AND kind='attachment' AND job_id=p_job AND retry_count=p_retry) THEN
    PERFORM core.fail_closed('permission_denied','attachment claim owner'); END IF;
  SELECT i.intake_id,r.processing_id INTO v_intake,v_processing
    FROM core.case_intakes i JOIN core.processing_receipts r
      ON r.tenant_id=i.tenant_id AND r.intake_id=i.intake_id
    WHERE i.tenant_id=v_source.tenant_id AND i.source=v_source.source
      AND i.external_event_id=v_target->>'eventId';
  IF v_intake IS NULL OR v_processing IS NULL THEN
    -- Only the exact current-source Gmail event may select a bridge. A bridge
    -- written for another configuration or PDF has a different committed key.
    SELECT count(*),count(DISTINCT c.state-'configuration_sha256'),
           bool_and(c.version=1
             AND c.state->>'configuration_sha256' ~ '^[0-9a-f]{64}$'
             AND c.checkpoint_key='predecessor-processing:'||encode(sha256(convert_to(
               core.rfc8785_jsonb(jsonb_build_array(v_source.source,v_target->>'eventId',
                 c.state->>'configuration_sha256')),'UTF8')),'hex')),
           min(c.checkpoint_key)
      INTO v_bridge_count,v_bridge_variants,v_bridges_valid,v_bridge_key
      FROM core.discovery_checkpoints c
      WHERE c.tenant_id=v_source.tenant_id AND c.namespace=v_source.namespace
        AND c.checkpoint_key LIKE 'predecessor-processing:%'
        AND c.state->>'source'=v_source.source
        AND c.state->>'event_id'=v_target->>'eventId';
    IF v_bridge_count < 1 OR v_bridge_variants IS DISTINCT FROM 1
      OR v_bridges_valid IS DISTINCT FROM true THEN
      PERFORM core.fail_closed('invalid_transition','attachment admission receipt required');
    END IF;
    SELECT * INTO v_bridge FROM core.discovery_checkpoints
      WHERE tenant_id=v_source.tenant_id AND namespace=v_source.namespace
        AND checkpoint_key=v_bridge_key;
    IF NOT COALESCE(v_bridge.state->>'pdf_sha256' ~ '^[0-9a-f]{64}$',false)
      OR NOT COALESCE(v_bridge.state->>'provider_proof_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',false)
      OR NOT COALESCE(v_bridge.state->>'provider_proof_sha256' ~ '^[0-9a-f]{64}$',false) THEN
      PERFORM core.fail_closed('invalid_transition','predecessor bridge commitment');
    END IF;
    -- The old and current queue jobs must refer to the same immutable Gmail
    -- message and attachment. The old receipt must still name the same PDF.
    SELECT old_job.job_id INTO v_prior_job
      FROM core.mailbox_queue_sources old_source
      JOIN core.mailbox_attachment_jobs old_job
        ON old_job.tenant_id=old_source.tenant_id
       AND old_job.source_id=old_source.source_id
      WHERE old_source.tenant_id=v_source.tenant_id
        AND old_source.source=v_bridge.state->>'predecessor_source'
        AND old_source.namespace=v_bridge.state->>'predecessor_namespace'
        AND old_job.event_id=v_bridge.state->>'predecessor_event_id'
        AND old_job.message_id=v_target->>'messageId'
        AND old_job.attachment_ref=v_target->>'attachmentRef';
    IF v_prior_job IS NULL THEN
      PERFORM core.fail_closed('invalid_transition','predecessor Gmail attachment');
    END IF;
    SELECT i.intake_id,r.processing_id INTO v_intake,v_processing
      FROM core.case_intakes i
      JOIN core.processing_receipts r
        ON r.tenant_id=i.tenant_id AND r.intake_id=i.intake_id
      JOIN core.processing_items p
        ON p.tenant_id=r.tenant_id AND p.processing_id=r.processing_id
      WHERE i.tenant_id=v_source.tenant_id
        AND i.source=v_bridge.state->>'predecessor_source'
        AND i.external_event_id=v_bridge.state->>'predecessor_event_id'
        AND i.source_type='gmail.invoice'
        AND r.processing_id::text=v_bridge.state->>'predecessor_processing_id'
        AND p.namespace=v_bridge.state->>'predecessor_namespace'
        AND encode(p.content_sha256,'hex')=v_bridge.state->>'pdf_sha256';
    IF v_intake IS NULL OR v_processing IS NULL THEN
      PERFORM core.fail_closed('invalid_transition','predecessor processing receipt');
    END IF;
  END IF;
  RETURN jsonb_build_object('sourceId',p_source,'eventId',v_target->>'eventId',
    'intakeId',v_intake,'processingId',v_processing);
END; $$;
ALTER FUNCTION core.mailbox_confirm_attachment(uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_confirm_attachment(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_confirm_attachment(uuid,uuid,integer)
  TO agentdb_queue_api;
