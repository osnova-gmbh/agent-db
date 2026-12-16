-- Review controls are committed by a new canonical source; historical v1/v2 bytes never change.
CREATE UNIQUE INDEX invoice_review_offer_idx ON core.events(tenant_id,(payload->>'requestId'))
 WHERE type_key='operational.attention.transition' AND payload->>'kind'='review_offer';
CREATE INDEX invoice_review_offer_parent_idx ON core.events(tenant_id,(payload->>'supersedesEventId'))
 WHERE type_key='operational.attention.transition' AND payload->>'kind'='review_offer';
CREATE FUNCTION core.append_invoice_review_offer(q core.invoice_review_requests) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE e core.events; eid uuid; stamp text; body jsonb; source jsonb;
BEGIN
 SELECT event_id INTO eid FROM core.events WHERE tenant_id=q.tenant_id AND type_key='operational.attention.transition'
 AND payload->>'kind'='review_offer' AND payload->>'requestId'=q.request_id::text;
 IF eid IS NOT NULL THEN RETURN eid; END IF;
 SELECT * INTO e FROM core.events WHERE tenant_id=q.tenant_id AND event_id=q.event_id;
 eid:=gen_random_uuid(); stamp:=to_char(q.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
 source:=jsonb_build_object('schema','teams.notification.source.v3','tenant_id',q.tenant_id,
  'source_namespace',q.route->>'namespace','source_version','event:'||eid,
  'incident_anchor',e.payload->>'incidentAnchor','record_reference','review-request:'||q.request_id,
  'transition_kind','failure','reason_code',e.payload->>'reasonCode','observed_at',stamp,'context',q.context,
  'review',jsonb_build_object('request_id',q.request_id,'nonce',q.nonce,'expected_version',q.expected_version,
   'expires_at',to_char(q.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'verbs',q.allowed_verbs));
 body:=jsonb_build_object('routeKey',q.route_key,'recordKey','review-request:'||q.request_id,'kind','review_offer',
  'requestId',q.request_id,'supersedesEventId',q.event_id,'fingerprint',encode(q.target_sha256,'hex'),
  'incidentAnchor',e.payload->>'incidentAnchor','transitionKind','failure','transitionVersion','event:'||eid,
  'transitionAt',stamp,'reasonCode',e.payload->>'reasonCode','facts',jsonb_build_object('requestId',q.request_id),
  'source',source,'sourceSha256',encode(sha256(convert_to(core.rfc8785_jsonb(source),'UTF8')),'hex'));
 PERFORM core.append_event(q.tenant_id,eid,'operational.attention.transition',body,NULL,NULL,
  core.tenant_audit_stream_id(q.tenant_id),'attention:'||eid,NULL,q.event_id);
 RETURN eid;
END; $$;
ALTER FUNCTION core.append_invoice_review_offer(core.invoice_review_requests) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_invoice_review_offer(core.invoice_review_requests) FROM PUBLIC,agentdb_api,agentdb_coordinator;
ALTER FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) RENAME TO prepare_invoice_review_before_offer;
REVOKE ALL ON FUNCTION core.prepare_invoice_review_before_offer(jsonb,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_prepare_invoice_review(p jsonb,k text,h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; q core.invoice_review_requests;
BEGIN
 result:=core.prepare_invoice_review_before_offer(p,k,h);
 SELECT * INTO q FROM core.invoice_review_requests WHERE tenant_id=core.current_tenant_id() AND request_id=(result->>'requestId')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(q.tenant_id::text||q.request_id::text,223));
 RETURN result||jsonb_build_object('offerEventId',core.append_invoice_review_offer(q));
END; $$;
ALTER FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) TO agentdb_api;

CREATE FUNCTION core.invoice_review_offer_usable(q core.invoice_review_requests) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT q.expires_at>core.now() AND NOT EXISTS(SELECT 1 FROM core.invoice_review_receipts d
  WHERE d.tenant_id=q.tenant_id AND d.request_id=q.request_id AND d.disposition='applied')
 AND coalesce(sha256(convert_to(core.rfc8785_jsonb(core.invoice_review_target(q.route,q.record_key)),'UTF8'))=q.target_sha256,false);
$$;
ALTER FUNCTION core.invoice_review_offer_usable(core.invoice_review_requests) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_offer_usable(core.invoice_review_requests) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.invoice_review_decision_pending(q core.invoice_review_requests) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.invoice_review_receipts d WHERE d.tenant_id=q.tenant_id AND d.request_id=q.request_id
  AND d.disposition='applied' AND (CASE WHEN q.target_kind='processing' THEN EXISTS(SELECT 1 FROM core.processing_items p
   LEFT JOIN core.actions a ON a.tenant_id=p.tenant_id AND a.action_id=p.awaited_action_id
   WHERE p.tenant_id=q.tenant_id AND p.processing_id=(q.target->>'processingId')::uuid
   AND (p.state IN ('queued','processing','retry','completed') OR (p.state='paused' AND p.reason_code='awaiting_action'
    AND a.lifecycle IN ('prepared','awaiting_approval','approved','dispatching','reconciliation_required'))))
  ELSE EXISTS(SELECT 1 FROM core.discovery_checkpoints c WHERE c.tenant_id=q.tenant_id AND c.namespace=q.route->>'namespace'
   AND c.checkpoint_key=q.target->>'checkpointKey' AND (c.version=q.expected_version
    OR (c.state#>>'{decision,review_id}'=d.review_id::text AND c.state#>>'{decision,outcome}'='process')))
   OR EXISTS(SELECT 1 FROM core.case_intakes i JOIN core.processing_receipts pr USING(tenant_id,intake_id)
    WHERE i.tenant_id=q.tenant_id AND i.source=q.target->>'source' AND i.source_metadata->>'message_id'=q.target->>'messageId') END));
$$;
ALTER FUNCTION core.invoice_review_decision_pending(core.invoice_review_requests) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_decision_pending(core.invoice_review_requests) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- Only pending delivery queries suppress replaced/expired offers. Audit queries retain every event.
CREATE FUNCTION core.invoice_review_notification_visible(e core.events,boundary bigint) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q core.invoice_review_requests; original core.events; offer core.events; stream uuid;
BEGIN
 stream:=core.tenant_audit_stream_id(e.tenant_id);
 IF e.payload->>'kind'='review_offer' THEN
  SELECT * INTO q FROM core.invoice_review_requests WHERE tenant_id=e.tenant_id AND request_id=(e.payload->>'requestId')::uuid;
  IF q.request_id IS NULL OR NOT core.invoice_review_offer_usable(q) THEN RETURN false; END IF;
  SELECT * INTO original FROM core.events WHERE tenant_id=e.tenant_id AND event_id=q.event_id;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM core.events o JOIN core.event_stream_entries se USING(event_id)
   WHERE o.tenant_id=e.tenant_id AND o.type_key='operational.attention.transition' AND o.payload->>'kind'='review_offer'
   AND o.payload->>'supersedesEventId'=e.event_id::text AND se.stream_id=stream AND se.position<=boundary) THEN RETURN true; END IF;
  original:=e;
 END IF;
 IF EXISTS(SELECT 1 FROM core.events later JOIN core.event_stream_entries se USING(event_id)
  WHERE later.tenant_id=e.tenant_id AND later.type_key='operational.attention.transition'
   AND later.payload->>'routeKey'=original.payload->>'routeKey' AND later.payload->>'recordKey'=original.payload->>'recordKey'
   AND (later.accepted_at,later.event_id)>(original.accepted_at,original.event_id)
   AND se.stream_id=stream AND se.position<=boundary) THEN RETURN false; END IF;
 IF e.payload->>'kind'='review_offer' THEN RETURN true; END IF;
 FOR q IN SELECT r.* FROM core.invoice_review_requests r JOIN core.events o ON o.tenant_id=r.tenant_id
  AND o.type_key='operational.attention.transition' AND o.payload->>'kind'='review_offer' AND o.payload->>'requestId'=r.request_id::text
  JOIN core.event_stream_entries se ON se.event_id=o.event_id AND se.stream_id=stream AND se.position<=boundary
  WHERE r.tenant_id=e.tenant_id AND r.event_id=e.event_id LOOP
  IF core.invoice_review_offer_usable(q) OR core.invoice_review_decision_pending(q) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END; $$;
ALTER FUNCTION core.invoice_review_notification_visible(core.events,bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_notification_visible(core.events,bigint) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.invoice_review_notification_renewal_due(e core.events,boundary bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(e.payload->>'kind'<>'review_offer',true) AND core.invoice_review_notification_visible(e,boundary)
 AND EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=e.tenant_id AND g.principal_id=core.current_principal_id()
  AND g.capability='invoice.review.prepare' AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey')
  AND core.operational_attention_route_key(g.scope)=e.payload->>'routeKey')
 AND EXISTS(SELECT 1 FROM core.invoice_review_requests q JOIN core.events offer ON offer.tenant_id=q.tenant_id
  AND offer.type_key='operational.attention.transition' AND offer.payload->>'kind'='review_offer'
  AND offer.payload->>'requestId'=q.request_id::text JOIN core.event_stream_entries se ON se.event_id=offer.event_id
  WHERE q.tenant_id=e.tenant_id AND q.event_id=e.event_id AND se.stream_id=core.tenant_audit_stream_id(e.tenant_id)
  AND se.position<=boundary AND core.invoice_review_target(q.route,q.record_key) IS NOT NULL);
$$;
ALTER FUNCTION core.invoice_review_notification_renewal_due(core.events,bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_notification_renewal_due(core.events,bigint) FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.query_operational_attention(p jsonb) RETURNS jsonb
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
   AND (p->>'credentialAccount' IS NULL OR (core.invoice_review_notification_visible(e,boundary) AND (NOT core.attention_notification_delivered(t,core.current_principal_id(),
    p->>'credentialAccount',e.payload->>'sourceSha256') OR core.invoice_review_notification_renewal_due(e,boundary))))
  ORDER BY se.position LIMIT page_limit) x;
 RETURN jsonb_build_object('routeKey',route,'through',boundary::text,'items',items,
  'nextAfter',CASE WHEN EXISTS(SELECT 1 FROM core.event_stream_entries se JOIN core.events e USING(event_id)
   WHERE se.tenant_id=t AND se.stream_id=stream AND se.position>coalesce(last_position,cursor_position)
    AND se.position<=boundary AND e.type_key='operational.attention.transition' AND e.payload->>'routeKey'=route
    AND (p->>'credentialAccount' IS NULL OR (core.invoice_review_notification_visible(e,boundary) AND (NOT core.attention_notification_delivered(t,core.current_principal_id(),
     p->>'credentialAccount',e.payload->>'sourceSha256') OR core.invoice_review_notification_renewal_due(e,boundary)))))
   THEN last_position::text ELSE NULL END);
END; $$;
ALTER FUNCTION core.query_operational_attention(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.query_operational_attention(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.query_operational_attention(jsonb) TO agentdb_api;
