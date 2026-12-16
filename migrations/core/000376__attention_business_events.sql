-- Opt-in v2 activation records a canonical route boundary; historical bookings stay quiet.
INSERT INTO core.event_types(type_key,display_name) VALUES
 ('operational.attention.v2_started','Business notification monitoring started') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES
 ('operational.attention.v2_started',1,'{"version":1,"typeKey":"operational.attention.v2_started"}') ON CONFLICT DO NOTHING;
CREATE UNIQUE INDEX attention_v2_baseline_idx ON core.events(tenant_id,(payload->>'routeKey'))
 WHERE type_key='operational.attention.v2_started';
CREATE INDEX invoice_booking_attention_idx ON core.events(tenant_id,(payload->>'installationId'),event_id)
 WHERE type_key='invoice.booking_verified';
CREATE UNIQUE INDEX attention_booked_origin_idx ON core.events(tenant_id,(payload->>'routeKey'),(payload->>'bookingEventId'))
 WHERE type_key='operational.attention.transition' AND payload->>'transitionKind'='booked';

CREATE FUNCTION core.ensure_attention_booked_baseline(p jsonb,stream uuid) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); route text:=core.operational_attention_route_key(p); boundary bigint; eid uuid:=gen_random_uuid();
BEGIN
 SELECT (payload->>'after')::bigint INTO boundary FROM core.events WHERE tenant_id=t
  AND type_key='operational.attention.v2_started' AND payload->>'routeKey'=route;
 IF boundary IS NULL THEN
  SELECT current_position INTO boundary FROM core.event_streams WHERE stream_id=stream;
  PERFORM core.append_event(t,eid,'operational.attention.v2_started',
   jsonb_build_object('routeKey',route,'after',boundary::text),NULL,NULL,stream,'attention-v2:'||eid::text,NULL,NULL);
 END IF;
 RETURN boundary;
END; $$;
ALTER FUNCTION core.ensure_attention_booked_baseline(jsonb,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.ensure_attention_booked_baseline(jsonb,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.observe_attention_bookings(p jsonb,stream uuid,boundary bigint) RETURNS integer
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); route text:=core.operational_attention_route_key(p);
 schema_name name; v record; body jsonb; eid uuid; stamp text; n integer:=0; record_key text; selected boolean:=false;
BEGIN
 SELECT d.schema_name INTO schema_name FROM core.tenant_domain_schemas d WHERE d.tenant_id=t;
 IF schema_name IS NULL OR to_regclass(format('%I.invoice_matches',schema_name)) IS NULL THEN RETURN 0; END IF;
 -- Advance through emitted canonical booking positions, never a process-local cursor.
 SELECT greatest(boundary,coalesce(max((payload->>'bookingPosition')::bigint),0)) INTO boundary
  FROM core.events WHERE tenant_id=t AND type_key='operational.attention.transition'
   AND payload->>'routeKey'=route AND payload->>'transitionKind'='booked';
 FOR v IN EXECUTE format($query$
  SELECT e.event_id,e.accepted_at,se.position,d.invoice_id FROM core.event_stream_entries se
   JOIN core.events e USING(event_id) JOIN %I.invoice_documents d ON d.tenant_id=e.tenant_id
    AND d.invoice_id::text=e.payload->>'invoiceId' AND d.status='booked'
   JOIN %I.invoice_matches m ON m.tenant_id=d.tenant_id AND m.invoice_id=d.invoice_id
    AND m.action_id::text=e.payload->>'actionId' AND m.provider_attempt_id::text=e.payload->>'providerAttemptId'
    AND m.evidence_artifact_id::text=e.payload->>'evidenceArtifactId' AND encode(m.evidence_sha256,'hex')=e.payload->>'evidenceSha256'
   JOIN core.actions a ON a.tenant_id=m.tenant_id AND a.action_id=m.action_id
    AND a.provider='lexware' AND a.operation='voucher_assignment' AND a.lifecycle='succeeded'
   JOIN core.action_attempts at1 ON at1.tenant_id=m.tenant_id AND at1.attempt_id=m.provider_attempt_id
    AND at1.action_id=m.action_id AND at1.lifecycle='succeeded' AND at1.outcome='applied'
   JOIN core.action_evidence_artifacts ea ON ea.tenant_id=m.tenant_id AND ea.action_id=m.action_id
    AND ea.attempt_id=m.provider_attempt_id AND ea.artifact_id=m.evidence_artifact_id
   JOIN core.artifacts ar ON ar.tenant_id=m.tenant_id AND ar.artifact_id=m.evidence_artifact_id AND ar.sha256=m.evidence_sha256 AND ar.media_type='application/json'
   JOIN core.processing_items x ON x.tenant_id=d.tenant_id AND x.processing_id=d.processing_id
   JOIN core.runs r ON r.tenant_id=x.tenant_id AND r.run_id=x.run_id
   JOIN core.case_intakes origin ON origin.tenant_id=x.tenant_id AND origin.intake_id=x.intake_id
   JOIN core.mailbox_queue_sources source ON source.tenant_id=origin.tenant_id AND source.source=origin.source AND source.source_id=$9
  WHERE se.tenant_id=$1 AND se.stream_id=$2 AND (se.position>$3 OR e.event_id::text=$8) AND e.type_key='invoice.booking_verified' AND e.payload->>'installationId'=$4::text
   AND d.installation_id=$4 AND r.installation_id=$4 AND x.namespace=$5 AND x.configuration_sha256=$6
  ORDER BY se.position LIMIT 1000
 $query$,schema_name,schema_name)
 USING t,stream,boundary,(p->>'installationId')::uuid,p->>'namespace',decode(p->>'configurationSha256','hex'),route,p->>'bookingEventId',(p->>'sourceId')::uuid LOOP
  IF v.event_id::text=p->>'bookingEventId' THEN selected:=true; END IF;
  IF EXISTS(SELECT 1 FROM core.events WHERE tenant_id=t AND type_key='operational.attention.transition'
   AND payload->>'routeKey'=route AND payload->>'bookingEventId'=v.event_id::text) THEN CONTINUE; END IF;
  eid:=gen_random_uuid(); record_key:='invoice:'||v.invoice_id::text;
  stamp:=to_char(v.accepted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
  body:=jsonb_build_object('routeKey',route,'recordKey',record_key,'kind','invoice',
   'incidentAnchor','incident:'||v.event_id::text,'transitionKind','booked','transitionVersion','event:'||eid::text,
   'transitionAt',stamp,'reasonCode','booked_verified','bookingEventId',v.event_id,'bookingPosition',v.position::text,
   'source',jsonb_build_object('schema','teams.notification.source.v2','tenant_id',t,
    'source_namespace',p->>'namespace','source_version','event:'||eid::text,'incident_anchor','incident:'||v.event_id::text,
    'record_reference',record_key,'transition_kind','booked','reason_code','booked_verified','observed_at',stamp,
    'context',core.operational_attention_context(p,record_key,'booked_verified')));
  body:=body||jsonb_build_object('sourceSha256',encode(sha256(convert_to(core.rfc8785_jsonb(body->'source'),'UTF8')),'hex'));
  PERFORM core.append_event(t,eid,'operational.attention.transition',body,NULL,NULL,stream,'attention:'||eid::text,NULL,v.event_id);
  n:=n+1;
 END LOOP;
 IF p->>'bookingEventId' IS NOT NULL AND NOT selected THEN PERFORM core.fail_closed('not_found','verified booking'); END IF;
 RETURN n;
END; $$;
ALTER FUNCTION core.observe_attention_bookings(jsonb,uuid,bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.observe_attention_bookings(jsonb,uuid,bigint) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_observe_operational_attention(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); a uuid:=core.current_principal_id();
 s core.mailbox_queue_sources; v record; prior core.events; eid uuid; incident text;
 route text; fingerprint text; body jsonb; replay jsonb; n integer:=0; total integer:=0;
 stream uuid; stamp text; kind text; v2 boolean:=coalesce((p->>'sourceSchemaVersion')::integer,1)=2; boundary bigint;
BEGIN
 s:=core.require_operational_attention(p,'operational.attention.observe');
 IF p ? 'bookingEventId' AND (NOT v2 OR p->>'bookingEventId' !~ '^[0-9a-f-]{36}$') THEN PERFORM core.fail_closed('validation_failed','verified booking selector'); END IF;
 IF coalesce((p->>'sourceSchemaVersion')::integer,1) NOT IN (1,2) THEN PERFORM core.fail_closed('validation_failed','attention source schema'); END IF;
 IF coalesce((p->>'scanStaleSeconds')::integer,1800) NOT BETWEEN 60 AND 604800
 OR coalesce((p->>'processingStaleSeconds')::integer,3600) NOT BETWEEN 60 AND 604800 THEN
  PERFORM core.fail_closed('validation_failed','attention thresholds'); END IF;
 replay:=core.claim_idempotency(t,a,'operational.attention.observe',p_key,p_hash);
 IF replay IS NOT NULL THEN RETURN replay; END IF;
 route:=core.operational_attention_route_key(p);
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||route,210));
 stream:=core.tenant_audit_stream_id(t);
 IF v2 THEN boundary:=core.ensure_attention_booked_baseline(p,stream); END IF;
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
  IF v2 THEN body:=jsonb_set(body,'{source}',body->'source'||jsonb_build_object(
   'schema','teams.notification.source.v2','context',core.operational_attention_context(p,v.record_key,
    CASE WHEN v.attention THEN v.reason_code ELSE 'recovered' END))); END IF;
  body:=body||jsonb_build_object('sourceSha256',encode(sha256(convert_to(
   core.rfc8785_jsonb(body->'source'),'UTF8')),'hex'));
  PERFORM core.append_event(t,eid,'operational.attention.transition',body,NULL,NULL,stream,
   'attention:'||eid::text,NULL,prior.event_id);
  n:=n+1;
 END LOOP;
 IF v2 THEN n:=n+core.observe_attention_bookings(p,stream,boundary); END IF;
 replay:=jsonb_build_object('observedRecords',total,'transitionsCreated',n,'routeKey',route,
  'through',(SELECT current_position::text FROM core.event_streams WHERE stream_id=stream));
 PERFORM core.finish_idempotency(t,a,'operational.attention.observe',p_key,200,replay,'attention',NULL);
 RETURN replay;
END; $$;
ALTER FUNCTION core.cmd_observe_operational_attention(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_observe_operational_attention(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_observe_operational_attention(jsonb,text,bytea) TO agentdb_api;
