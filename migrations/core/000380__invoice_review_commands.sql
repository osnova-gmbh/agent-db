CREATE FUNCTION core.cmd_prepare_invoice_review(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); a uuid:=core.current_principal_id(); src core.mailbox_queue_sources;
 e core.events; q core.invoice_review_requests; target jsonb; digest bytea; result jsonb; verbs jsonb; r jsonb;
BEGIN
 src:=core.require_operational_attention(p,'invoice.review.prepare');
 result:=core.claim_idempotency(t,a,'invoice.review.prepare',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 r:=jsonb_build_object('namespace',p->>'namespace','installationId',p->>'installationId','sourceId',p->>'sourceId','configurationSha256',p->>'configurationSha256','scanGeneration',(p->>'scanGeneration')::integer);
 SELECT * INTO e FROM core.events WHERE tenant_id=t AND event_id=(p->>'eventId')::uuid
 AND type_key='operational.attention.transition' AND payload->>'routeKey'=core.operational_attention_route_key(r)
 AND payload->>'transitionKind'='failure';
 IF e.event_id IS NULL OR EXISTS(SELECT 1 FROM core.events later WHERE later.tenant_id=t AND later.type_key=e.type_key
 AND later.payload->>'routeKey'=e.payload->>'routeKey' AND later.payload->>'recordKey'=e.payload->>'recordKey'
 AND (later.accepted_at,later.event_id)>(e.accepted_at,e.event_id)) THEN PERFORM core.fail_closed('invalid_transition','review attention is not current'); END IF;
 PERFORM core.lock_invoice_review_target(r,e.payload->>'recordKey');
 target:=core.invoice_review_target(r,e.payload->>'recordKey');
 IF target IS NULL THEN PERFORM core.fail_closed('invalid_transition','review target unavailable'); END IF;
 digest:=sha256(convert_to(core.rfc8785_jsonb(target),'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e.event_id::text,220));
 SELECT * INTO q FROM core.invoice_review_requests WHERE tenant_id=t AND event_id=e.event_id AND target_sha256=digest
 AND expires_at>core.now() ORDER BY created_at DESC LIMIT 1;
 IF q.request_id IS NULL THEN
  verbs:=CASE WHEN target ? 'processingId' THEN '["resume","correct"]'::jsonb ELSE '["approve"]'::jsonb END;
  IF target ? 'processingId' AND core.invoice_review_has_action(t,(target->>'workItemId')::uuid) THEN verbs:='["resume"]'; END IF;
  INSERT INTO core.invoice_review_requests(tenant_id,route,route_key,event_id,record_key,target_kind,target,target_sha256,expected_version,nonce,allowed_verbs,context,prepared_by,expires_at)
  VALUES(t,r,core.operational_attention_route_key(r),e.event_id,e.payload->>'recordKey',CASE WHEN target ? 'processingId' THEN 'processing' ELSE 'intake' END,
   target,digest,coalesce((target->>'expectedProcessingVersion')::integer,(target->>'checkpointVersion')::integer),
   translate(rtrim(encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'base64'),'='),'+/','-_'),
   verbs,core.operational_attention_context(r,e.payload->>'recordKey',e.payload->>'reasonCode'),a,core.now()+interval '7 days') RETURNING * INTO q;
  PERFORM core.append_event(t,gen_random_uuid(),'invoice.review.prepared',jsonb_build_object('requestId',q.request_id,'eventId',q.event_id,'routeKey',q.route_key,'recordKey',q.record_key,'expectedVersion',q.expected_version,'targetSha256',encode(q.target_sha256,'hex'),'preparedBy',a),NULL,NULL,core.tenant_audit_stream_id(t),'invoice-review:'||q.request_id::text,NULL,NULL);
 END IF;
 result:=core.invoice_review_request_json(q);
 PERFORM core.finish_idempotency(t,a,'invoice.review.prepare',p_key,200,result,'invoice-review',q.request_id);
 RETURN result;
END; $$;
ALTER FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) TO agentdb_api;

CREATE FUNCTION core.append_invoice_review_outcome(q core.invoice_review_requests,receipt core.invoice_review_receipts) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE eid uuid:=gen_random_uuid(); stamp text; context jsonb; body jsonb; human text;
BEGIN
 human:=CASE receipt.reason_code
 WHEN 'review_accepted' THEN 'Your review was accepted. The agent will continue processing and notify you when booking is verified.'
 WHEN 'review_stale' THEN 'This item changed after the review was opened. Open its latest review before trying again.'
 WHEN 'review_expired' THEN 'This review expired. Open a new review for the current item.'
 WHEN 'review_forbidden' THEN 'Your account is not authorized to review this invoice source.'
 WHEN 'review_already_decided' THEN 'This review already has an accepted decision. No second decision was applied.'
 WHEN 'review_financial_action_exists' THEN 'Financial processing has already started. Invoice fields were not changed; the existing action needs review.'
 WHEN 'review_invalid_input' THEN 'The corrected invoice fields are invalid. Check the dates, amounts and required fields, then submit a new review.'
 WHEN 'review_verb_unavailable' THEN 'This operation is not available for the item in its current state.'
 ELSE 'The source evidence changed or is no longer available. No decision was applied.' END;
 stamp:=to_char(receipt.decided_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
 context:=q.context||jsonb_build_object('reason',jsonb_build_object('code',receipt.reason_code,'human_reason',human));
 body:=jsonb_build_object('routeKey',q.route_key,'recordKey','review:'||receipt.review_id,'kind','review_result',
  'fingerprint',encode(receipt.attestation_sha256,'hex'),'incidentAnchor','review:'||q.request_id,
  'transitionKind',CASE WHEN receipt.disposition='applied' THEN 'recovery' ELSE 'failure' END,
  'transitionVersion','event:'||eid,'transitionAt',stamp,'reasonCode',CASE WHEN receipt.disposition='applied' THEN 'recovered' ELSE 'review_required' END,
  'facts',jsonb_build_object('requestId',q.request_id,'reviewId',receipt.review_id,'disposition',receipt.disposition),
  'source',jsonb_build_object('schema','teams.notification.source.v2','tenant_id',q.tenant_id,'source_namespace',q.route->>'namespace',
   'source_version','event:'||eid,'incident_anchor','review:'||q.request_id,'record_reference','review:'||receipt.review_id,
   'transition_kind',CASE WHEN receipt.disposition='applied' THEN 'recovery' ELSE 'failure' END,
   'reason_code',CASE WHEN receipt.disposition='applied' THEN 'recovered' ELSE 'review_required' END,'observed_at',stamp,'context',context));
 body:=body||jsonb_build_object('sourceSha256',encode(sha256(convert_to(core.rfc8785_jsonb(body->'source'),'UTF8')),'hex'));
 PERFORM core.append_event(q.tenant_id,eid,'operational.attention.transition',body,NULL,NULL,core.tenant_audit_stream_id(q.tenant_id),'attention:'||eid,NULL,q.event_id);
END; $$;
ALTER FUNCTION core.append_invoice_review_outcome(core.invoice_review_requests,core.invoice_review_receipts) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_invoice_review_outcome(core.invoice_review_requests,core.invoice_review_receipts) FROM PUBLIC,agentdb_api,agentdb_coordinator;

-- Only the HTTP verifier constructs this internal command. Actor IDs are resolved from the signed external identity.
CREATE FUNCTION core.cmd_decide_invoice_review(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); a uuid:=core.current_principal_id(); v jsonb:=p->'invoke';
 q core.invoice_review_requests; receipt core.invoice_review_receipts; src core.mailbox_queue_sources;
 actor uuid; target jsonb; corrected jsonb; reason text:='review_accepted'; result jsonb; item core.processing_items;
 prior core.processing_items; work core.work_items; dispatch uuid; rid uuid:=gen_random_uuid();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 SELECT * INTO q FROM core.invoice_review_requests WHERE tenant_id=t AND request_id=(v->>'request_id')::uuid FOR UPDATE;
 IF q.request_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice review'); END IF;
 src:=core.require_operational_attention(q.route,'invoice.review.relay');
 IF NOT EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=a AND g.capability='invoice.review.relay'
  AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey') AND core.operational_attention_route_key(g.scope)=q.route_key
  AND g.scope->>'attestationKeyId'=p->>'keyId' AND g.scope->>'entraTenantId'=v->>'entra_tenant_id'
  AND g.scope->>'botAppId'=v->>'bot_app_id' AND g.scope->>'teamId'=v->>'team_id'
  AND g.scope->>'channelId'=v->>'channel_id' AND (g.scope->>'conversationId'=v->>'conversation_id'
   OR v->>'conversation_id'=(g.scope->>'conversationId')||';messageid='||(v->>'message_id'))) THEN
  PERFORM core.fail_closed('permission_denied','invoice review relay binding'); END IF;
 IF v->>'nonce' IS DISTINCT FROM q.nonce OR p_key IS DISTINCT FROM v->>'receipt_id' THEN PERFORM core.fail_closed('permission_denied','invoice review nonce'); END IF;
 result:=core.claim_idempotency(t,a,'invoice.review.decide',p_key,p_hash); IF result IS NOT NULL THEN RETURN result; END IF;
 SELECT * INTO receipt FROM core.invoice_review_receipts WHERE tenant_id=t AND transport_receipt_id=v->>'receipt_id';
 IF receipt.review_id IS NOT NULL THEN
  IF receipt.attestation_sha256<>decode(p->>'attestationSha256','hex') THEN PERFORM core.fail_closed('idempotency_conflict','invoice review transport receipt'); END IF;
  RETURN receipt.outcome;
 END IF;
 SELECT i.principal_id INTO actor FROM core.principal_identities i JOIN core.principals pr USING(principal_id)
 WHERE i.issuer='https://login.microsoftonline.com/'||(v->>'entra_tenant_id')||'/v2.0'
 AND i.subject=v->>'actor_object_id' AND i.revoked_at IS NULL AND pr.kind='user' AND pr.status='active';
 IF actor IS NULL OR NOT core.invoice_review_human_authorized(t,actor,q.route) THEN reason:='review_forbidden';
 ELSIF EXISTS(SELECT 1 FROM core.invoice_review_receipts WHERE tenant_id=t AND request_id=q.request_id AND disposition='applied') THEN reason:='review_already_decided';
 ELSIF q.expires_at<=core.now() OR (v->>'occurred_at')::timestamptz<q.created_at-interval '5 minutes' OR (v->>'occurred_at')::timestamptz>core.now()+interval '5 minutes' THEN reason:='review_expired';
 ELSIF (v->>'expected_version')::integer<>q.expected_version THEN reason:='review_stale';
 ELSIF p->>'inputValid' IS DISTINCT FROM 'true' THEN reason:='review_invalid_input';
 ELSIF NOT(q.allowed_verbs ? (v->>'verb')) THEN reason:='review_verb_unavailable';
 ELSE
  PERFORM core.lock_invoice_review_target(q.route,q.record_key);
  target:=core.invoice_review_target(q.route,q.record_key);
  IF v->>'verb'='correct' AND core.invoice_review_has_action(t,(q.target->>'workItemId')::uuid) THEN reason:='review_financial_action_exists';
  ELSIF target IS NULL THEN reason:='review_source_changed';
  ELSIF sha256(convert_to(core.rfc8785_jsonb(target),'UTF8'))<>q.target_sha256 THEN reason:='review_stale';
  END IF;
 END IF;
 IF reason='review_accepted' AND v->>'verb'='correct' THEN
  corrected:=core.invoice_review_merge_fields(q.target->'baselineInvoice',v->'corrections');
  IF corrected IS NULL THEN reason:='review_invalid_input'; END IF;
 END IF;
 IF reason='review_accepted' AND q.target_kind='processing' THEN
  SELECT * INTO item FROM core.processing_items WHERE tenant_id=t AND processing_id=(q.target->>'processingId')::uuid FOR UPDATE;
  prior:=item; dispatch:=core.processing_schedule(item,core.now());
  -- Corrected input must pass the normal interpretation/PDF-validation boundary anew.
  IF v->>'verb'='correct' THEN UPDATE core.work_items SET resume_checkpoint_id=NULL,prior_execution_id=NULL WHERE tenant_id=t AND work_item_id=item.work_item_id; END IF;
  UPDATE core.processing_items SET state='queued',attempts=CASE WHEN item.state='paused' THEN attempts ELSE 0 END,
   retry_at=NULL,dispatch_id=dispatch,awaited_action_id=NULL,reason_code='human_review_accepted',version=version+1
   WHERE tenant_id=t AND processing_id=item.processing_id RETURNING * INTO item;
  SELECT * INTO work FROM core.work_items WHERE tenant_id=t AND work_item_id=item.work_item_id;
  PERFORM core.append_work_shape_attributed_event(t,gen_random_uuid(),'processing.requeued',jsonb_build_object('actorPrincipalId',actor,'relayPrincipalId',a,'reviewId',rid,'previous',core.processing_item_json(prior),'current',core.processing_item_json(item)),work.parent_shape,work.run_id,work.case_id,work.task_id,NULL,NULL,NULL,NULL);
 END IF;
 result:=jsonb_build_object('reviewId',rid,'requestId',q.request_id,'disposition',CASE WHEN reason='review_accepted' THEN 'applied' ELSE 'rejected' END,
  'reasonCode',reason,'decision',v->>'verb','decidedAt',core.now());
 INSERT INTO core.invoice_review_receipts(tenant_id,review_id,request_id,transport_receipt_id,attestation_sha256,attestation_key_id,attestation,relay_principal_id,human_principal_id,
  entra_tenant_id,actor_object_id,bot_app_id,activity_id,channel_id,message_id,decision,disposition,reason_code,invoice,attachment_id,outcome)
 VALUES(t,rid,q.request_id,v->>'receipt_id',decode(p->>'attestationSha256','hex'),p->>'keyId',p->'attestation',a,actor,
  (v->>'entra_tenant_id')::uuid,(v->>'actor_object_id')::uuid,(v->>'bot_app_id')::uuid,v->>'activity_id',v->>'channel_id',v->>'message_id',
  v->>'verb',result->>'disposition',reason,corrected,v->>'attachment_id',result) RETURNING * INTO receipt;
 PERFORM core.append_event(t,gen_random_uuid(),'invoice.review.decided',result||jsonb_build_object('routeKey',q.route_key,'eventId',q.event_id,'humanPrincipalId',actor,
  'relayPrincipalId',a,'attestationSha256',p->>'attestationSha256','attestationKeyId',p->>'keyId','transportReceiptId',v->>'receipt_id','targetSha256',encode(q.target_sha256,'hex')),
  NULL,NULL,core.tenant_audit_stream_id(t),'invoice-review-decision:'||rid,NULL,q.event_id);
 PERFORM core.append_invoice_review_outcome(q,receipt);
 PERFORM core.finish_idempotency(t,a,'invoice.review.decide',p_key,200,result,'invoice-review',rid);
 RETURN result;
END; $$;
ALTER FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea) TO agentdb_api;

CREATE FUNCTION core.query_invoice_reviews(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE src core.mailbox_queue_sources; t uuid:=core.current_tenant_id(); v_route_key text; item core.processing_items; intake core.case_intakes; rows jsonb;
BEGIN
 src:=core.require_operational_attention(p,'invoice.review.consume'); v_route_key:=core.operational_attention_route_key(p);
 IF p ? 'processingId' THEN
  SELECT x.* INTO item FROM core.processing_items x JOIN core.runs r USING(tenant_id,run_id)
   JOIN core.case_intakes i ON i.tenant_id=x.tenant_id AND i.intake_id=x.intake_id AND i.source=src.source
   WHERE x.tenant_id=t AND x.processing_id=(p->>'processingId')::uuid AND x.namespace=p->>'namespace'
   AND x.configuration_sha256=decode(p->>'configurationSha256','hex') AND r.installation_id=(p->>'installationId')::uuid;
  IF item.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','invoice review processing'); END IF;
  SELECT * INTO intake FROM core.case_intakes WHERE tenant_id=t AND intake_id=item.intake_id;
 END IF;
 SELECT coalesce(jsonb_agg(row),'[]') INTO rows FROM (SELECT jsonb_strip_nulls(jsonb_build_object(
  'reviewId',d.review_id,'requestId',q.request_id,'decision',d.decision,'humanPrincipalId',d.human_principal_id,'decidedAt',d.decided_at,
  'processingId',coalesce(q.target->>'processingId',item.processing_id::text),'expectedProcessingVersion',q.target->'expectedProcessingVersion',
  'checkpointKey',q.target->>'checkpointKey','checkpointVersion',q.target->'checkpointVersion','messageId',q.target->>'messageId','messageSha256',q.target->>'messageSha256',
  'sourceArtifactId',coalesce(q.target->>'sourceArtifactId',item.source_artifact_id::text),'sourceSha256',coalesce(q.target->>'sourceSha256',encode(item.content_sha256,'hex')),
  'attachmentId',d.attachment_id,'invoice',d.invoice)) AS row
 FROM core.invoice_review_requests q JOIN core.invoice_review_receipts d USING(tenant_id,request_id)
 WHERE q.tenant_id=t AND q.route_key=v_route_key AND d.disposition='applied' AND d.decision IN ('approve','correct')
 AND ((p ? 'processingId' AND ((q.target->>'processingId'=item.processing_id::text AND q.target->>'sourceArtifactId'=item.source_artifact_id::text AND q.target->>'sourceSha256'=encode(item.content_sha256,'hex'))
  OR (q.target_kind='intake' AND d.review_id::text=intake.source_metadata->>'reviewId' AND q.target->>'messageId'=intake.source_metadata->>'message_id')))
 OR (p ? 'checkpointKey' AND q.target->>'checkpointKey'=p->>'checkpointKey'
  AND NOT EXISTS(SELECT 1 FROM core.discovery_checkpoints c WHERE c.tenant_id=t AND c.namespace=p->>'namespace'
   AND c.checkpoint_key=q.target->>'checkpointKey' AND c.state#>>'{decision,review_id}'=d.review_id::text AND c.state#>>'{decision,outcome}'<>'process'))
 OR (p->>'pendingIntake'='true' AND q.target_kind='intake'
  AND EXISTS(SELECT 1 FROM core.discovery_checkpoints c WHERE c.tenant_id=t AND c.namespace=p->>'namespace'
   AND c.checkpoint_key=q.target->>'checkpointKey' AND (c.version=(q.target->>'checkpointVersion')::integer
    OR (c.state#>>'{decision,review_id}'=d.review_id::text AND c.state#>>'{decision,outcome}'='process')))
  AND NOT EXISTS(SELECT 1 FROM core.discovery_checkpoints c WHERE c.tenant_id=t AND c.namespace=p->>'namespace'
   AND c.state->>'source'=src.source AND c.state->>'message_id'=q.target->>'messageId' AND c.state#>>'{decision,review_id}'=d.review_id::text AND c.state#>>'{decision,outcome}'<>'process')
  AND NOT EXISTS(SELECT 1 FROM core.case_intakes i JOIN core.processing_receipts pr USING(tenant_id,intake_id)
   WHERE i.tenant_id=t AND i.source=src.source AND i.source_metadata->>'message_id'=q.target->>'messageId')))
 ORDER BY d.decided_at DESC,d.review_id DESC LIMIT CASE WHEN p->>'pendingIntake'='true' THEN 25 ELSE 1 END) selected;
 RETURN jsonb_build_object('reviews',rows);
END; $$;
ALTER FUNCTION core.query_invoice_reviews(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.query_invoice_reviews(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.query_invoice_reviews(jsonb) TO agentdb_api;
