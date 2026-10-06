-- Existing fenced mailbox commands own mutation; triggers append within that transaction.
CREATE FUNCTION core.capture_mailbox_source_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.append_discovery_event(NEW.tenant_id,NEW.source_id,'mailbox_source','mailbox.registered',
    jsonb_build_object('sourceId',NEW.source_id,'scannerPrincipalId',NEW.scanner_principal_id),
    'mailbox-register:'||NEW.source_id::text);
  RETURN NEW;
END; $$;
ALTER FUNCTION core.capture_mailbox_source_event() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_mailbox_source_event() FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE TRIGGER mailbox_source_event_capture AFTER INSERT ON core.mailbox_queue_sources
  FOR EACH ROW EXECUTE FUNCTION core.capture_mailbox_source_event();

CREATE FUNCTION core.capture_mailbox_claim_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.append_discovery_event(NEW.tenant_id,NEW.source_id,'mailbox_source',
    CASE NEW.kind WHEN 'scan' THEN 'mailbox.scan_claimed' ELSE 'mailbox.attachment_claimed' END,
    jsonb_build_object('sourceId',NEW.source_id,'jobId',NEW.job_id,'retryCount',NEW.retry_count),
    'mailbox-claim:'||NEW.job_id::text||':'||NEW.retry_count::text);
  RETURN NEW;
END; $$;
ALTER FUNCTION core.capture_mailbox_claim_event() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_mailbox_claim_event() FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE TRIGGER mailbox_claim_event_capture AFTER INSERT ON core.mailbox_delivery_claims
  FOR EACH ROW EXECUTE FUNCTION core.capture_mailbox_claim_event();

CREATE FUNCTION core.capture_mailbox_result_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_payload jsonb; v_kind text; v_code text; v_field text;
BEGIN
  v_payload:=jsonb_build_object('sourceId',NEW.source_id,'jobId',NEW.job_id,
    'resultSha256',encode(sha256(convert_to(core.rfc8785_jsonb(NEW.result),'UTF8')),'hex'));
  -- Results vary by scanner version; retain safe scalar status and a full commitment.
  v_kind:=COALESCE(NEW.result->>'outcome',NEW.result->>'status');
  IF v_kind ~ '^[a-z][a-z0-9._]{0,127}$' THEN v_payload:=v_payload||jsonb_build_object('outcome',v_kind); END IF;
  v_code:=COALESCE(NEW.result->>'reasonCode',NEW.result->>'reason_code',NEW.result->>'errorCode');
  IF v_code ~ '^[a-z][a-z0-9._]{0,127}$' THEN v_payload:=v_payload||jsonb_build_object('reasonCode',v_code); END IF;
  FOREACH v_field IN ARRAY ARRAY['checkpointVersion','attachmentJobsQueued'] LOOP
    IF jsonb_typeof(NEW.result->v_field)='number' AND NEW.result->>v_field ~ '^[0-9]{1,7}$'
      AND (NEW.result->>v_field)::numeric<=1000000 THEN
      v_payload:=v_payload||jsonb_build_object(v_field,NEW.result->v_field);
    END IF;
  END LOOP;
  PERFORM core.append_discovery_event(NEW.tenant_id,NEW.source_id,'mailbox_source',
    CASE NEW.kind WHEN 'scan' THEN 'mailbox.scan_settled' ELSE 'mailbox.attachment_settled' END,
    v_payload,'mailbox-result:'||encode(sha256(convert_to(NEW.source_id::text||':'||NEW.principal_id::text||':'||NEW.kind||':'||NEW.request_key,'UTF8')),'hex'));
  RETURN NEW;
END; $$;
ALTER FUNCTION core.capture_mailbox_result_event() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_mailbox_result_event() FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE TRIGGER mailbox_result_event_capture AFTER INSERT ON core.mailbox_delivery_results
  FOR EACH ROW EXECUTE FUNCTION core.capture_mailbox_result_event();
