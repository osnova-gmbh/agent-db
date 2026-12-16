-- Canonical incident transitions live in the existing immutable event history.
INSERT INTO core.event_types(type_key,display_name) VALUES
 ('operational.attention.transition','Operational attention transition') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES
 ('operational.attention.transition',1,'{"version":1,"typeKey":"operational.attention.transition"}') ON CONFLICT DO NOTHING;
CREATE INDEX operational_attention_history_idx ON core.events
 (tenant_id,(payload->>'routeKey'),(payload->>'recordKey'),accepted_at DESC,event_id DESC)
 WHERE type_key='operational.attention.transition';

CREATE INDEX operational_attention_source_hash_idx ON core.events
 (tenant_id,(payload->>'sourceSha256')) WHERE type_key='operational.attention.transition';

CREATE FUNCTION core.operational_attention_route_key(p jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object(
 'namespace',p->>'namespace','installationId',p->>'installationId','sourceId',p->>'sourceId',
 'configurationSha256',p->>'configurationSha256','scanGeneration',p->>'scanGeneration')),'UTF8')),'hex');
$$;
ALTER FUNCTION core.operational_attention_route_key(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.operational_attention_route_key(jsonb) FROM PUBLIC;

CREATE FUNCTION core.cmd_observe_operational_attention(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); a uuid:=core.current_principal_id();
 s core.mailbox_queue_sources; v record; prior core.events; eid uuid; incident text;
 route text; fingerprint text; body jsonb; replay jsonb; n integer:=0; total integer:=0;
 stream uuid; stamp text; kind text;
BEGIN
 s:=core.require_operational_attention(p,'operational.attention.observe');
 IF coalesce((p->>'scanStaleSeconds')::integer,1800) NOT BETWEEN 60 AND 604800
 OR coalesce((p->>'processingStaleSeconds')::integer,3600) NOT BETWEEN 60 AND 604800 THEN
  PERFORM core.fail_closed('validation_failed','attention thresholds'); END IF;
 replay:=core.claim_idempotency(t,a,'operational.attention.observe',p_key,p_hash);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 route:=core.operational_attention_route_key(p);
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||route,210));
 stream:=core.tenant_audit_stream_id(t);
 FOR v IN SELECT * FROM core.operational_attention_facts(p) ORDER BY record_key LOOP
  total:=total+1;
  IF total>20000 THEN PERFORM core.fail_closed('validation_failed','attention route exceeds observation bound'); END IF;
  SELECT * INTO prior FROM core.events WHERE tenant_id=t AND type_key='operational.attention.transition'
   AND payload->>'routeKey'=route AND payload->>'recordKey'=v.record_key
   ORDER BY accepted_at DESC,event_id DESC LIMIT 1;
  IF NOT v.attention AND (prior.event_id IS NULL OR prior.payload->>'transitionKind'='recovery') THEN CONTINUE; END IF;
  kind:=CASE WHEN v.attention THEN 'failure' ELSE 'recovery' END;
  fingerprint:=encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object(
   'attention',v.attention,'reason',CASE WHEN v.attention THEN v.reason_code ELSE 'recovered' END,
   'facts',CASE WHEN v.attention THEN v.facts-'version' ELSE '{}'::jsonb END)),'UTF8')),'hex');
  IF prior.event_id IS NOT NULL AND prior.payload->>'fingerprint'=fingerprint THEN CONTINUE; END IF;
  eid:=gen_random_uuid();
  incident:=CASE WHEN prior.event_id IS NOT NULL AND prior.payload->>'transitionKind'='failure'
   THEN prior.payload->>'incidentAnchor' ELSE 'incident:'||eid::text END;
  stamp:=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
  body:=jsonb_build_object('routeKey',route,'recordKey',v.record_key,'kind',v.kind,
   'fingerprint',fingerprint,'incidentAnchor',incident,'transitionKind',kind,
   'transitionVersion','event:'||eid::text,'transitionAt',stamp,
   'reasonCode',CASE WHEN v.attention THEN v.reason_code ELSE 'recovered' END,
   'facts',v.facts,'source',jsonb_build_object('schema','teams.notification.source.v1',
    'tenant_id',t,'source_namespace',p->>'namespace','source_version','event:'||eid::text,
    'incident_anchor',incident,'record_reference',v.record_key,'transition_kind',kind,
    'reason_code',CASE WHEN v.attention THEN v.reason_code ELSE 'recovered' END,'observed_at',stamp));
  body:=body||jsonb_build_object('sourceSha256',encode(sha256(convert_to(
   core.rfc8785_jsonb(body->'source'),'UTF8')),'hex'));
  PERFORM core.append_event(t,eid,'operational.attention.transition',body,NULL,NULL,stream,
   'attention:'||eid::text,NULL,prior.event_id);
  n:=n+1;
 END LOOP;
 replay:=jsonb_build_object('observedRecords',total,'transitionsCreated',n,'routeKey',route,
  'through',(SELECT current_position::text FROM core.event_streams WHERE stream_id=stream));
 PERFORM core.finish_idempotency(t,a,'operational.attention.observe',p_key,200,replay,'attention',NULL);
 RETURN replay;
END; $$;
ALTER FUNCTION core.cmd_observe_operational_attention(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_observe_operational_attention(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_observe_operational_attention(jsonb,text,bytea) TO agentdb_api;

CREATE INDEX notification_succeeded_attachment_idx ON core.actions USING gin(input_attachments)
 WHERE operation='notification.send' AND lifecycle='succeeded';

CREATE FUNCTION core.attention_notification_delivered(t uuid,a uuid,account text,source_hash text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.actions WHERE tenant_id=t AND principal_id=a
  AND provider='microsoft-teams' AND credential_account=account AND operation='notification.send'
  AND lifecycle='succeeded' AND input_attachments @> jsonb_build_array(jsonb_build_object('sha256',source_hash)));
$$;
ALTER FUNCTION core.attention_notification_delivered(uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attention_notification_delivered(uuid,uuid,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.query_operational_attention(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s core.mailbox_queue_sources; t uuid:=core.current_tenant_id(); stream uuid;
 route text; boundary bigint; cursor_position bigint:=coalesce((p->>'after')::bigint,0);
 page_limit integer:=coalesce((p->>'limit')::integer,100); items jsonb; last_position bigint;
BEGIN
 s:=core.require_operational_attention(p,'operational.attention.read');
 IF p->>'credentialAccount' IS NOT NULL AND NOT core.notification_operation_allowed(t,core.current_principal_id(),
  'microsoft-teams',p->>'credentialAccount','notification.send') THEN
  PERFORM core.fail_closed('permission_denied','notification query account'); END IF;
 IF cursor_position<0 OR page_limit NOT BETWEEN 1 AND 100 THEN
  PERFORM core.fail_closed('validation_failed','attention page'); END IF;
 route:=core.operational_attention_route_key(p); stream:=core.tenant_audit_stream_id(t);
 SELECT current_position INTO boundary FROM core.event_streams WHERE stream_id=stream;
 IF p->>'through' IS NOT NULL THEN
  IF (p->>'through')::bigint>boundary OR (p->>'through')::bigint<cursor_position THEN
   PERFORM core.fail_closed('validation_failed','attention snapshot position'); END IF;
  boundary:=(p->>'through')::bigint;
 END IF;
 SELECT coalesce(jsonb_agg(x.body ORDER BY x.position),'[]'::jsonb),max(x.position)
 INTO items,last_position FROM (SELECT se.position,e.payload||jsonb_build_object(
  'eventId',e.event_id,'position',se.position::text) AS body
  FROM core.event_stream_entries se JOIN core.events e ON e.event_id=se.event_id
  WHERE se.tenant_id=t AND se.stream_id=stream AND se.position>cursor_position AND se.position<=boundary
   AND e.type_key='operational.attention.transition' AND e.payload->>'routeKey'=route
   AND (p->>'credentialAccount' IS NULL OR NOT core.attention_notification_delivered(t,core.current_principal_id(),
    p->>'credentialAccount',e.payload->>'sourceSha256'))
  ORDER BY se.position LIMIT page_limit) x;
 RETURN jsonb_build_object('routeKey',route,'through',boundary::text,'items',items,
  'nextAfter',CASE WHEN EXISTS(SELECT 1 FROM core.event_stream_entries se JOIN core.events e USING(event_id)
   WHERE se.tenant_id=t AND se.stream_id=stream AND se.position>coalesce(last_position,cursor_position)
    AND se.position<=boundary AND e.type_key='operational.attention.transition' AND e.payload->>'routeKey'=route
    AND (p->>'credentialAccount' IS NULL OR NOT core.attention_notification_delivered(t,core.current_principal_id(),
     p->>'credentialAccount',e.payload->>'sourceSha256')))
   THEN last_position::text ELSE NULL END);
END; $$;
ALTER FUNCTION core.query_operational_attention(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.query_operational_attention(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.query_operational_attention(jsonb) TO agentdb_api;
