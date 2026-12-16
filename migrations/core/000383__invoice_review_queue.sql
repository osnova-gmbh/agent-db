-- Signed review delivery uses the existing pg-boss transaction and recovery fence.
CREATE TABLE core.invoice_review_invocations (
 tenant_id uuid NOT NULL, invocation_id uuid NOT NULL, request_id uuid NOT NULL,
 receipt_id text NOT NULL CHECK(receipt_id ~ '^[0-9a-f]{64}$'),
 attestation_sha256 bytea NOT NULL CHECK(octet_length(attestation_sha256)=32), verified jsonb NOT NULL,
 route_key text NOT NULL, queue_name text NOT NULL, job_id uuid NOT NULL UNIQUE,
 submitted_by uuid NOT NULL REFERENCES core.principals(principal_id), created_at timestamptz NOT NULL DEFAULT core.now(),
 PRIMARY KEY(tenant_id,invocation_id), UNIQUE(tenant_id,receipt_id),
 FOREIGN KEY(tenant_id,request_id) REFERENCES core.invoice_review_requests(tenant_id,request_id)
);
CREATE TABLE core.invoice_review_invocation_redrives (
 tenant_id uuid NOT NULL,invocation_id uuid NOT NULL,redrive_number integer NOT NULL CHECK(redrive_number>0),
 previous_job_id uuid NOT NULL UNIQUE,previous_generation integer NOT NULL,job_id uuid NOT NULL UNIQUE,
 actor_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),reason_code text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT core.now(),PRIMARY KEY(tenant_id,invocation_id,redrive_number),
 FOREIGN KEY(tenant_id,invocation_id) REFERENCES core.invoice_review_invocations(tenant_id,invocation_id)
);
ALTER TABLE core.invoice_review_invocation_redrives OWNER TO agentdb_owner;
REVOKE ALL ON core.invoice_review_invocation_redrives FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
SELECT core.apply_forced_rls('core.invoice_review_invocation_redrives');
CREATE POLICY invoice_review_redrives_isolation ON core.invoice_review_invocation_redrives USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER invoice_review_redrives_immutable BEFORE UPDATE OR DELETE ON core.invoice_review_invocation_redrives FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();
INSERT INTO core.event_types(type_key,display_name) VALUES('invoice.review.redriven','Invoice review delivery redriven') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES('invoice.review.redriven',1,'{"version":1,"typeKey":"invoice.review.redriven"}') ON CONFLICT DO NOTHING;
CREATE FUNCTION core.current_invoice_review_invocation(t uuid,id uuid) RETURNS core.invoice_review_invocations
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE i core.invoice_review_invocations; current_job uuid;
BEGIN
 SELECT * INTO i FROM core.invoice_review_invocations WHERE tenant_id=t AND invocation_id=id;
 SELECT job_id INTO current_job FROM core.invoice_review_invocation_redrives WHERE tenant_id=t AND invocation_id=id ORDER BY redrive_number DESC LIMIT 1;
 i.job_id:=coalesce(current_job,i.job_id); RETURN i;
END; $$;
ALTER FUNCTION core.current_invoice_review_invocation(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.current_invoice_review_invocation(uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE INDEX invoice_review_invocation_route_idx ON core.invoice_review_invocations(tenant_id,route_key,created_at);
CREATE TABLE core.invoice_review_invocation_claims (
 tenant_id uuid NOT NULL, invocation_id uuid NOT NULL, principal_id uuid NOT NULL,
 route_key text NOT NULL, request_key text NOT NULL, job_id uuid NOT NULL, generation integer NOT NULL,
 PRIMARY KEY(tenant_id,principal_id,route_key,request_key), UNIQUE(job_id,generation),
 FOREIGN KEY(tenant_id,invocation_id) REFERENCES core.invoice_review_invocations(tenant_id,invocation_id)
);
CREATE TABLE core.invoice_review_invocation_completions (
 tenant_id uuid NOT NULL, invocation_id uuid NOT NULL, review_id uuid NOT NULL,
 completed_at timestamptz NOT NULL DEFAULT core.now(),
 PRIMARY KEY(tenant_id,invocation_id),
 FOREIGN KEY(tenant_id,invocation_id) REFERENCES core.invoice_review_invocations(tenant_id,invocation_id),
 FOREIGN KEY(tenant_id,review_id) REFERENCES core.invoice_review_receipts(tenant_id,review_id)
);
ALTER TABLE core.invoice_review_invocations OWNER TO agentdb_owner;
REVOKE ALL ON core.invoice_review_invocations FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
SELECT core.apply_forced_rls('core.invoice_review_invocations');
CREATE POLICY invoice_review_invocations_isolation ON core.invoice_review_invocations USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER invoice_review_invocations_immutable BEFORE UPDATE OR DELETE ON core.invoice_review_invocations FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();
ALTER TABLE core.invoice_review_invocation_claims OWNER TO agentdb_owner;
REVOKE ALL ON core.invoice_review_invocation_claims FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
SELECT core.apply_forced_rls('core.invoice_review_invocation_claims');
CREATE POLICY invoice_review_invocation_claims_isolation ON core.invoice_review_invocation_claims USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER invoice_review_invocation_claims_immutable BEFORE UPDATE OR DELETE ON core.invoice_review_invocation_claims FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();
ALTER TABLE core.invoice_review_invocation_completions OWNER TO agentdb_owner;
REVOKE ALL ON core.invoice_review_invocation_completions FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
SELECT core.apply_forced_rls('core.invoice_review_invocation_completions');
CREATE POLICY invoice_review_invocation_completions_isolation ON core.invoice_review_invocation_completions USING(current_user='agentdb_owner' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE TRIGGER invoice_review_invocation_completions_immutable BEFORE UPDATE OR DELETE ON core.invoice_review_invocation_completions FOR EACH ROW EXECUTE FUNCTION core.reject_processing_receipt_mutation();

-- Retention alignment changes no delivery state, attempt budget, or financial queue.
CREATE FUNCTION core.preserve_invoice_review_queue_retention(p_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE pgboss.job j SET deletion_seconds=0,keep_until='infinity'::timestamptz WHERE j.name=p_name
 AND (j.deletion_seconds<>0 OR j.keep_until IS DISTINCT FROM 'infinity'::timestamptz)
 AND EXISTS(SELECT 1 FROM core.invoice_review_invocations i WHERE i.tenant_id=core.current_tenant_id() AND i.queue_name=p_name
  AND (i.job_id=j.id OR EXISTS(SELECT 1 FROM core.invoice_review_invocation_redrives d WHERE d.tenant_id=i.tenant_id AND d.invocation_id=i.invocation_id AND d.job_id=j.id)));
END; $$;
ALTER FUNCTION core.preserve_invoice_review_queue_retention(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.preserve_invoice_review_queue_retention(text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.require_invoice_review_invocation(p jsonb,cap text) RETURNS core.invoice_review_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q core.invoice_review_requests; v jsonb:=p->'invoke'; t uuid:=core.current_tenant_id(); a uuid:=core.current_principal_id();
BEGIN
 SELECT * INTO q FROM core.invoice_review_requests WHERE tenant_id=t AND request_id=(v->>'request_id')::uuid;
 IF q.request_id IS NULL THEN PERFORM core.fail_closed('permission_denied','review invocation'); END IF;
 PERFORM core.require_operational_attention(q.route,cap);
 IF v->>'nonce' IS DISTINCT FROM q.nonce OR NOT EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=a
  AND g.capability=cap AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey') AND core.operational_attention_route_key(g.scope)=q.route_key
  AND g.scope->>'attestationKeyId'=p->>'keyId' AND g.scope->>'entraTenantId'=v->>'entra_tenant_id'
  AND g.scope->>'botAppId'=v->>'bot_app_id' AND g.scope->>'teamId'=v->>'team_id' AND g.scope->>'channelId'=v->>'channel_id'
  AND (g.scope->>'conversationId'=v->>'conversation_id' OR v->>'conversation_id'=(g.scope->>'conversationId')||';messageid='||(v->>'message_id')))
 THEN PERFORM core.fail_closed('permission_denied','review invocation binding'); END IF;
 RETURN q;
END; $$;
CREATE FUNCTION core.invoice_review_invocation_json(i core.invoice_review_invocations) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('invocationId',i.invocation_id,'receiptId',i.receipt_id,'requestId',i.request_id,
 'attestationSha256',encode(i.attestation_sha256,'hex'),'state',CASE WHEN EXISTS(SELECT 1 FROM core.invoice_review_receipts r
 WHERE r.tenant_id=i.tenant_id AND r.transport_receipt_id=i.receipt_id AND r.attestation_sha256=i.attestation_sha256) THEN 'decided' ELSE 'pending' END);
$$;
CREATE FUNCTION core.prepare_invoice_review_invocation(p jsonb,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q core.invoice_review_requests; i core.invoice_review_invocations; t uuid:=core.current_tenant_id();
BEGIN
 q:=core.require_invoice_review_invocation(p,'invoice.review.submit');
 PERFORM core.preserve_invoice_review_queue_retention('agentdb.invoice.review.'||t::text||'.'||encode(sha256(convert_to(q.route_key,'UTF8')),'hex'));
 IF p_key IS DISTINCT FROM p#>>'{invoke,receipt_id}' OR p_key !~ '^[0-9a-f]{64}$' THEN PERFORM core.fail_closed('validation_failed','review receipt key'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':review-invocation:'||p_key,224));
 SELECT * INTO i FROM core.invoice_review_invocations WHERE tenant_id=t AND receipt_id=p_key;
 IF i.invocation_id IS NOT NULL THEN
  IF i.attestation_sha256<>decode(p->>'attestationSha256','hex') OR i.verified<>p THEN PERFORM core.fail_closed('idempotency_conflict','review invocation'); END IF;
  RETURN jsonb_build_object('created',false,'result',core.invoice_review_invocation_json(i));
 END IF;
 RETURN jsonb_build_object('created',true,'invocationId',gen_random_uuid(),'queueName',
  'agentdb.invoice.review.'||t::text||'.'||encode(sha256(convert_to(q.route_key,'UTF8')),'hex'));
END; $$;
CREATE FUNCTION core.record_invoice_review_invocation(p jsonb,p_id uuid,p_job uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q core.invoice_review_requests; i core.invoice_review_invocations; t uuid:=core.current_tenant_id(); v_queue text;
BEGIN
 q:=core.require_invoice_review_invocation(p,'invoice.review.submit');
 v_queue:='agentdb.invoice.review.'||t::text||'.'||encode(sha256(convert_to(q.route_key,'UTF8')),'hex');
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=p_job AND pgboss.job.name=v_queue AND state='created'
  AND data=jsonb_build_object('tenantId',t,'invocationId',p_id)) THEN PERFORM core.fail_closed('invalid_transition','review queue binding'); END IF;
 INSERT INTO core.invoice_review_invocations(tenant_id,invocation_id,request_id,receipt_id,attestation_sha256,verified,route_key,queue_name,job_id,submitted_by)
 VALUES(t,p_id,q.request_id,p#>>'{invoke,receipt_id}',decode(p->>'attestationSha256','hex'),p,q.route_key,v_queue,p_job,core.current_principal_id()) RETURNING * INTO i;
 PERFORM core.preserve_invoice_review_queue_retention(v_queue);
 RETURN core.invoice_review_invocation_json(i);
END; $$;
CREATE FUNCTION core.invoice_review_queue_name(p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_operational_attention(p,'invoice.review.relay');
 PERFORM core.preserve_invoice_review_queue_retention('agentdb.invoice.review.'||core.current_tenant_id()::text||'.'||encode(sha256(convert_to(core.operational_attention_route_key(p),'UTF8')),'hex'));
 RETURN 'agentdb.invoice.review.'||core.current_tenant_id()::text||'.'||encode(sha256(convert_to(core.operational_attention_route_key(p),'UTF8')),'hex');
END; $$;
CREATE FUNCTION core.invoice_review_live_delivery(p_id uuid,p_job uuid,p_generation integer,p_owner boolean DEFAULT true) RETURNS core.invoice_review_invocations
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.invoice_review_invocations; j record;
BEGIN
 i:=core.current_invoice_review_invocation(core.current_tenant_id(),p_id);
 IF i.invocation_id IS NULL OR i.job_id<>p_job THEN PERFORM core.fail_closed('not_found','review invocation'); END IF;
 PERFORM core.require_invoice_review_invocation(i.verified,'invoice.review.relay');
 SELECT * INTO j FROM pgboss.job WHERE id=p_job AND name=i.queue_name FOR UPDATE;
 IF j.id IS NULL OR j.state<>'active' OR j.retry_count<>p_generation
  OR j.data<>jsonb_build_object('tenantId',i.tenant_id,'invocationId',i.invocation_id)
  OR clock_timestamp()>=j.started_on+j.expire_seconds*interval '1 second'
  OR (j.heartbeat_seconds IS NOT NULL AND clock_timestamp()>=j.heartbeat_on+j.heartbeat_seconds*interval '1 second')
  OR (p_owner AND NOT EXISTS(SELECT 1 FROM core.invoice_review_invocation_claims c WHERE c.tenant_id=i.tenant_id AND c.invocation_id=i.invocation_id
    AND c.job_id=p_job AND c.generation=p_generation AND c.principal_id=core.current_principal_id()))
 THEN PERFORM core.fail_closed('stale_attempt','review delivery'); END IF;
 RETURN i;
END; $$;
CREATE FUNCTION core.invoice_review_claim_json(i core.invoice_review_invocations,g integer) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (core.invoice_review_invocation_json(i)-'state')||jsonb_build_object('jobId',i.job_id,'deliveryGeneration',g,
 'bodyBase64',replace(encode(convert_to(core.rfc8785_jsonb(i.verified->'attestation'),'UTF8'),'base64'),chr(10),''));
$$;
CREATE FUNCTION core.replay_invoice_review_claim(p jsonb,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c core.invoice_review_invocation_claims; i core.invoice_review_invocations;
BEGIN
 PERFORM core.invoice_review_queue_name(p);
 SELECT * INTO c FROM core.invoice_review_invocation_claims WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND route_key=core.operational_attention_route_key(p) AND request_key=p_key;
 IF c.invocation_id IS NULL THEN RETURN NULL; END IF;
 i:=core.invoice_review_live_delivery(c.invocation_id,c.job_id,c.generation);
 RETURN core.invoice_review_claim_json(i,c.generation);
END; $$;
CREATE FUNCTION core.claim_invoice_review_invocation(p jsonb,p_id uuid,p_job uuid,p_generation integer,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.invoice_review_invocations; name text;
BEGIN
 name:=core.invoice_review_queue_name(p); i:=core.invoice_review_live_delivery(p_id,p_job,p_generation,false);
 IF i.queue_name<>name THEN PERFORM core.fail_closed('permission_denied','review route'); END IF;
 INSERT INTO core.invoice_review_invocation_claims(tenant_id,invocation_id,principal_id,route_key,request_key,job_id,generation)
 VALUES(i.tenant_id,i.invocation_id,core.current_principal_id(),i.route_key,p_key,p_job,p_generation);
 RETURN core.invoice_review_claim_json(i,p_generation);
END; $$;
CREATE FUNCTION core.mutate_invoice_review_delivery(p_id uuid,p_job uuid,p_generation integer,p_kind text,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.invoice_review_invocations; r core.invoice_review_receipts; result jsonb; replay jsonb; h bytea; will_retry boolean;
 t uuid:=core.current_tenant_id(); a uuid:=core.current_principal_id();
BEGIN
 IF p_kind NOT IN ('complete','retry','heartbeat') THEN PERFORM core.fail_closed('validation_failed','review delivery operation'); END IF;
 i:=core.current_invoice_review_invocation(t,p_id);
 IF i.invocation_id IS NULL THEN PERFORM core.fail_closed('not_found','review invocation'); END IF;
 PERFORM core.require_invoice_review_invocation(i.verified,'invoice.review.relay');
 h:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(p_id,p_job,p_generation,p_kind)),'UTF8'));
 replay:=core.claim_idempotency(t,a,'invoice.review.delivery.'||p_kind,p_key,h);
 IF replay IS NOT NULL THEN RETURN jsonb_build_object('queueName',i.queue_name,'replayed',true,'result',replay); END IF;
 i:=core.invoice_review_live_delivery(p_id,p_job,p_generation);
 SELECT retry_count<retry_limit INTO will_retry FROM pgboss.job WHERE id=p_job AND name=i.queue_name;
 result:=jsonb_build_object('invocationId',i.invocation_id,'receiptId',i.receipt_id,'requestId',i.request_id,
  'state',CASE WHEN p_kind='retry' THEN CASE WHEN will_retry THEN 'retry' ELSE 'failed' END ELSE 'active' END);
 IF p_kind='complete' THEN
  SELECT * INTO r FROM core.invoice_review_receipts WHERE tenant_id=t AND request_id=i.request_id AND transport_receipt_id=i.receipt_id AND attestation_sha256=i.attestation_sha256;
  IF r.review_id IS NULL THEN PERFORM core.fail_closed('completion_requirements_unmet','review decision receipt required'); END IF;
  INSERT INTO core.invoice_review_invocation_completions(tenant_id,invocation_id,review_id) VALUES(t,i.invocation_id,r.review_id) ON CONFLICT DO NOTHING;
  result:=result||jsonb_build_object('state','decided','reviewId',r.review_id,'disposition',r.disposition,'reasonCode',r.reason_code);
 END IF;
 PERFORM core.finish_idempotency(t,a,'invoice.review.delivery.'||p_kind,p_key,200,result,'invoice-review-invocation',i.invocation_id);
 RETURN jsonb_build_object('queueName',i.queue_name,'replayed',false,'result',result);
END; $$;
CREATE FUNCTION core.invoice_review_queue_health_facts(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE result jsonb; BEGIN
 SELECT jsonb_build_object('pending',count(*) FILTER(WHERE j.state='created'),
  'active',count(*) FILTER(WHERE j.state='active'),'retry',count(*) FILTER(WHERE j.state='retry'),
  'failed',count(*) FILTER(WHERE j.id IS NULL OR j.state IN ('failed','cancelled','completed')),
  'oldestPendingAt',to_char(min(i.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) INTO result
 FROM core.invoice_review_invocations i
 LEFT JOIN LATERAL(SELECT d.job_id FROM core.invoice_review_invocation_redrives d WHERE d.tenant_id=i.tenant_id AND d.invocation_id=i.invocation_id ORDER BY d.redrive_number DESC LIMIT 1) latest ON true
 LEFT JOIN pgboss.job j ON j.id=coalesce(latest.job_id,i.job_id) AND j.name=i.queue_name
 WHERE i.tenant_id=core.current_tenant_id() AND i.route_key=core.operational_attention_route_key(p)
 AND NOT EXISTS(SELECT 1 FROM core.invoice_review_invocation_completions c WHERE c.tenant_id=i.tenant_id AND c.invocation_id=i.invocation_id);
 RETURN result; END; $$;
CREATE FUNCTION core.query_invoice_review_queue_health(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN PERFORM core.invoice_review_queue_name(p); RETURN core.invoice_review_queue_health_facts(p); END; $$;
ALTER FUNCTION core.require_invoice_review_invocation(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_invoice_review_invocation(jsonb,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
ALTER FUNCTION core.invoice_review_invocation_json(core.invoice_review_invocations) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_invocation_json(core.invoice_review_invocations) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
ALTER FUNCTION core.prepare_invoice_review_invocation(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.prepare_invoice_review_invocation(jsonb,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.prepare_invoice_review_invocation(jsonb,text) TO agentdb_queue_api;
ALTER FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid) TO agentdb_queue_api;
ALTER FUNCTION core.invoice_review_queue_name(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_queue_name(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.invoice_review_queue_name(jsonb) TO agentdb_queue_api;
ALTER FUNCTION core.invoice_review_live_delivery(uuid,uuid,integer,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_live_delivery(uuid,uuid,integer,boolean) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
ALTER FUNCTION core.invoice_review_claim_json(core.invoice_review_invocations,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_claim_json(core.invoice_review_invocations,integer) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
ALTER FUNCTION core.replay_invoice_review_claim(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.replay_invoice_review_claim(jsonb,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.replay_invoice_review_claim(jsonb,text) TO agentdb_queue_api;
ALTER FUNCTION core.claim_invoice_review_invocation(jsonb,uuid,uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_invoice_review_invocation(jsonb,uuid,uuid,integer,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.claim_invoice_review_invocation(jsonb,uuid,uuid,integer,text) TO agentdb_queue_api;
ALTER FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text) TO agentdb_queue_api;
ALTER FUNCTION core.invoice_review_queue_health_facts(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_queue_health_facts(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
ALTER FUNCTION core.query_invoice_review_queue_health(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.query_invoice_review_queue_health(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.query_invoice_review_queue_health(jsonb) TO agentdb_queue_api;

-- The ordinary attention feed owns failure/recovery notifications for stalled review delivery.
ALTER FUNCTION core.operational_attention_facts(jsonb) RENAME TO operational_attention_facts_before_review_queue;
REVOKE ALL ON FUNCTION core.operational_attention_facts_before_review_queue(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.operational_attention_facts(p jsonb)
RETURNS TABLE(record_key text,kind text,attention boolean,reason_code text,facts jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h jsonb; bad boolean;
BEGIN
 RETURN QUERY SELECT * FROM core.operational_attention_facts_before_review_queue(p);
 h:=core.invoice_review_queue_health_facts(p);
 bad:=(h->>'failed')::bigint>0 OR coalesce((h->>'oldestPendingAt')::timestamptz<core.now()-interval '30 minutes',false);
 IF bad OR EXISTS(SELECT 1 FROM core.events e WHERE e.tenant_id=core.current_tenant_id() AND e.type_key='operational.attention.transition'
  AND e.payload->>'routeKey'=core.operational_attention_route_key(p) AND e.payload->>'recordKey'='service:invoice-review-queue') THEN
  RETURN QUERY SELECT 'service:invoice-review-queue'::text,'service'::text,bad,
   CASE WHEN bad THEN 'service_unhealthy' ELSE 'recovered' END,h;
 END IF;
END; $$;
ALTER FUNCTION core.operational_attention_facts(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.operational_attention_facts(jsonb) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

ALTER FUNCTION core.operational_attention_context(jsonb,text,text) RENAME TO operational_attention_context_before_review_queue;
REVOKE ALL ON FUNCTION core.operational_attention_context_before_review_queue(jsonb,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.operational_attention_context(p jsonb,record_key text,reason text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF record_key='service:invoice-review-queue' THEN
  RETURN jsonb_build_object('reason',jsonb_build_object('code',CASE WHEN reason='recovered' THEN 'recovered' ELSE 'review_delivery_stalled' END,
   'human_reason',CASE WHEN reason='recovered' THEN 'Review submissions are being handled again. Each invoice still follows the normal validation and booking checks.'
    ELSE 'Your invoice review was saved, but the agent has not finished applying it. You do not need to submit it again. Processing needs attention before the invoice can continue.' END));
 END IF;
 RETURN core.operational_attention_context_before_review_queue(p,record_key,reason);
END; $$;
ALTER FUNCTION core.operational_attention_context(jsonb,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.operational_attention_context(jsonb,text,text) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

-- Explicit operator redrive appends a new delivery; it never resets a failed pg-boss row.
CREATE FUNCTION core.redrive_invoice_review_invocation(p_id uuid,p_job uuid,p_generation integer,p_reason text,p_key text,p_new_job uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.invoice_review_invocations;j record;h bytea;result jsonb;n integer;
 t uuid:=core.current_tenant_id();a uuid:=core.current_principal_id();
BEGIN
 i:=core.current_invoice_review_invocation(t,p_id);
 IF i.invocation_id IS NULL THEN PERFORM core.fail_closed('not_found','review invocation'); END IF;
 PERFORM core.require_invoice_review_invocation(i.verified,'invoice.review.redrive');
 PERFORM core.preserve_invoice_review_queue_retention(i.queue_name);
 IF p_reason IS NULL OR p_reason !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' THEN PERFORM core.fail_closed('validation_failed','review redrive reason'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':review-redrive:'||p_id::text,224));
 h:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(p_id,p_job,p_generation,p_reason)),'UTF8'));
 result:=core.claim_idempotency(t,a,'invoice.review.redrive',p_key,h);
 IF result IS NOT NULL THEN RETURN jsonb_build_object('replayed',true,'result',result); END IF;
 i:=core.current_invoice_review_invocation(t,p_id);
 IF i.job_id<>p_job OR EXISTS(SELECT 1 FROM core.invoice_review_invocation_completions WHERE tenant_id=t AND invocation_id=p_id) THEN PERFORM core.fail_closed('stale_attempt','review redrive target'); END IF;
 SELECT * INTO j FROM pgboss.job WHERE id=p_job AND name=i.queue_name FOR UPDATE;
 IF j.id IS NULL OR j.state<>'failed' OR j.retry_count<>p_generation OR j.data<>jsonb_build_object('tenantId',t,'invocationId',p_id) THEN PERFORM core.fail_closed('invalid_transition','failed review delivery required'); END IF;
 IF p_new_job IS NULL THEN RETURN jsonb_build_object('replayed',false,'queueName',i.queue_name,'tenantId',t); END IF;
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=p_new_job AND name=i.queue_name AND state='created' AND retry_limit=20 AND retry_delay=60
  AND data=jsonb_build_object('tenantId',t,'invocationId',p_id)) THEN PERFORM core.fail_closed('invalid_transition','review redrive queue binding'); END IF;
 SELECT coalesce(max(redrive_number),0)+1 INTO n FROM core.invoice_review_invocation_redrives WHERE tenant_id=t AND invocation_id=p_id;
 INSERT INTO core.invoice_review_invocation_redrives(tenant_id,invocation_id,redrive_number,previous_job_id,previous_generation,job_id,actor_principal_id,reason_code)
 VALUES(t,p_id,n,p_job,p_generation,p_new_job,a,p_reason);
 PERFORM core.preserve_invoice_review_queue_retention(i.queue_name);
 result:=jsonb_build_object('invocationId',p_id,'receiptId',i.receipt_id,'requestId',i.request_id,'state','pending','jobId',p_new_job,'deliveryGeneration',0,'redriveNumber',n);
 PERFORM core.append_event(t,gen_random_uuid(),'invoice.review.redriven',result||jsonb_build_object('previousJobId',p_job,'previousGeneration',p_generation,'actorPrincipalId',a,'reasonCode',p_reason,'retryLimit',20),
  NULL,NULL,core.tenant_audit_stream_id(t),'invoice-review-redrive:'||p_id::text||':'||n,NULL,NULL);
 PERFORM core.finish_idempotency(t,a,'invoice.review.redrive',p_key,202,result,'invoice-review-invocation',p_id);
 RETURN jsonb_build_object('replayed',false,'result',result);
END; $$;
ALTER FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid) TO agentdb_queue_api;
