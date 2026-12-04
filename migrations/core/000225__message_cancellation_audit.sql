INSERT INTO core.event_types(type_key,display_name) VALUES('message.cancel_requested','Message cancellation requested');
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES('message.cancel_requested',1,'{}');
CREATE FUNCTION core.record_message_cancellation(r text,t uuid,m text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b core.message_bindings; s uuid;
BEGIN
 PERFORM core.require_message_capability(r,'cancel');
 SELECT * INTO b FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND recipient_id=r AND task_id=t
  ORDER BY created_at DESC LIMIT 1;
 IF b.run_id IS NULL THEN PERFORM core.fail_closed('not_found','message binding'); END IF;
 s:=core.tenant_audit_stream_id(b.tenant_id);
 PERFORM core.append_event(b.tenant_id,gen_random_uuid(),'message.cancel_requested',
  jsonb_build_object('recipientId',r,'taskId',t,'callerPrincipalId',b.principal_id,
   'admissionPrincipalId',b.admission_principal_id,'runId',b.run_id),
  b.run_id,'subject',s,'message-cancel:'||encode(sha256(convert_to(
   jsonb_build_array(b.principal_id,r,t,m)::text,'UTF8')),'hex'),NULL,NULL);
END; $$;
ALTER FUNCTION core.record_message_cancellation(text,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_message_cancellation(text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_message_cancellation(text,uuid,text) TO agentdb_queue_api;

-- The messaging routes change the published API contract; record its digest
-- so API readiness accepts the migrated schema.
UPDATE core.component_versions
 SET version='247a8cf6db2d1afb98735326275cf09c430601b1f101a780b1695347d8247036',
 recorded_at=clock_timestamp() WHERE component='openapi';
