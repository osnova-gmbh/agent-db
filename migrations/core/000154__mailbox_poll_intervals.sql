-- The interval is durable settings; pg-boss owns delayed delivery and recovery.
ALTER TABLE core.mailbox_queue_sources
  ADD COLUMN scan_not_before timestamptz,
  ADD COLUMN last_scan_completed_at timestamptz;

CREATE FUNCTION core.mailbox_scan_cadence(p_source uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; managed boolean;
BEGIN
  PERFORM core.require_mailbox_scanner(p_source);
  SELECT * INTO s FROM core.mailbox_queue_sources WHERE source_id=p_source FOR UPDATE;
  SELECT EXISTS(SELECT 1 FROM core.agent_settings a
    JOIN core.agent_settings_versions v ON v.tenant_id=a.tenant_id
      AND v.settings_version_id=a.settings_version_id
    WHERE a.tenant_id=s.tenant_id AND v.schema_key='invoice.processor.v1'
      AND v.values#>>'{discovery,namespace}'=s.namespace
      AND 'gmail:'||encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(
        s.tenant_id::text,v.values#>>'{discovery,connection_id}',
        v.values#>>'{discovery,mailbox}')),'UTF8')),'hex')=s.source) INTO managed;
  RETURN jsonb_build_object('managed',managed,'pollIntervalSeconds',s.poll_interval_seconds,
    'due',NOT managed OR s.scan_not_before IS NULL OR clock_timestamp()>=s.scan_not_before,
    'notBefore',s.scan_not_before);
END; $$;
ALTER FUNCTION core.mailbox_scan_cadence(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_scan_cadence(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_scan_cadence(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_schedule_next_scan(p_source uuid,p_job uuid,p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cadence jsonb; next_at timestamptz;
BEGIN
  PERFORM core.mailbox_claim_owner(p_source,'scan',p_job,p_retry);
  cadence:=core.mailbox_scan_cadence(p_source);
  IF NOT (cadence->>'managed')::boolean THEN RETURN NULL; END IF;
  next_at:=clock_timestamp()+(cadence->>'pollIntervalSeconds')::integer*interval '1 second';
  UPDATE core.mailbox_queue_sources SET last_scan_completed_at=clock_timestamp(),
    scan_not_before=next_at WHERE source_id=p_source;
  RETURN jsonb_build_object('startAfter',next_at);
END; $$;
ALTER FUNCTION core.mailbox_schedule_next_scan(uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_schedule_next_scan(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mailbox_schedule_next_scan(uuid,uuid,integer)
  TO agentdb_queue_api;

CREATE FUNCTION core.mailbox_interval_activation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.poll_interval_seconds IS DISTINCT FROM OLD.poll_interval_seconds
    AND NEW.last_scan_completed_at IS NOT NULL THEN
    NEW.scan_not_before:=NEW.last_scan_completed_at+
      NEW.poll_interval_seconds*interval '1 second';
  END IF;
  RETURN NEW;
END; $$;
ALTER FUNCTION core.mailbox_interval_activation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mailbox_interval_activation() FROM PUBLIC;
CREATE TRIGGER mailbox_interval_activation BEFORE UPDATE ON core.mailbox_queue_sources
  FOR EACH ROW EXECUTE FUNCTION core.mailbox_interval_activation();
