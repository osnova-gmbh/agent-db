-- Store the W3C trace context a message was admitted under, so every delivery attempt,
-- including one that recovery recreates, continues the original trace. The value is
-- observability metadata only: it is never part of the intent hash, the destination
-- fingerprint or an authorization decision. Rows written before this migration stay NULL.
-- The previous function signatures keep working and store NULL, so a host on the previous
-- release keeps running during an upgrade.

ALTER TABLE core.message_bindings ADD COLUMN traceparent text
 CHECK (traceparent IS NULL OR traceparent ~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$');
ALTER TABLE core.message_outbound ADD COLUMN traceparent text
 CHECK (traceparent IS NULL OR traceparent ~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$');

-- message_bindings rows are already immutable (message_bindings_immutable). The outbound
-- obligation changes state, so its trace context gets its own guard.
CREATE FUNCTION core.guard_message_trace_context() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.traceparent IS DISTINCT FROM OLD.traceparent THEN
  PERFORM core.fail_closed('idempotency_conflict','outbound trace context immutable'); END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION core.guard_message_trace_context() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_message_trace_context() FROM PUBLIC;
CREATE TRIGGER message_trace_context BEFORE UPDATE ON core.message_outbound
 FOR EACH ROW EXECUTE FUNCTION core.guard_message_trace_context();

-- Native admission with the admitting trace context: the body of migration 224 plus the
-- traceparent column. The previous signature delegates with NULL.
CREATE FUNCTION core.bind_message(t uuid,p uuid,r text,m text,h bytea,task uuid,ctx text,
 run uuid,processing uuid,installation uuid,expiry timestamptz,retention integer,admitter uuid,
 trace text)
RETURNS core.message_bindings LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.message_bindings;
BEGIN
 IF trace IS NOT NULL AND trace !~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$' THEN
  PERFORM core.fail_closed('validation_failed','message trace context'); END IF;
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','message identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF NOT EXISTS(SELECT 1 FROM core.message_recipients WHERE tenant_id=t AND recipient_id=r
  AND installation_id=installation AND admission_principal_id=admitter AND active) THEN
  PERFORM core.fail_closed('permission_denied','message admission binding'); END IF;
 IF NOT EXISTS(SELECT 1 FROM core.runs n JOIN core.run_access_grants g USING(tenant_id,run_id)
  WHERE n.tenant_id=t AND n.run_id=run AND n.installation_id=installation
   AND g.principal_id=admitter AND g.revoked_at IS NULL AND 'run.read'=ANY(g.permissions)) THEN
  PERFORM core.fail_closed('permission_denied','native message work'); END IF;
 IF task<>run AND NOT EXISTS(SELECT 1 FROM core.message_bindings b WHERE b.tenant_id=t
  AND b.principal_id=p AND b.recipient_id=r AND b.task_id=task AND b.context_id=ctx) THEN
  PERFORM core.fail_closed('permission_denied','message continuation binding'); END IF;
 INSERT INTO core.message_bindings(tenant_id,principal_id,recipient_id,message_id,intent_sha256,
  task_id,context_id,run_id,processing_id,installation_id,expires_at,retain_until,admission_principal_id,
  traceparent)
 VALUES(t,p,r,m,h,task,ctx,run,processing,installation,expiry,
  clock_timestamp()+retention*interval '1 second',admitter,trace) RETURNING * INTO result;
 RETURN result;
END; $$;
CREATE OR REPLACE FUNCTION core.bind_message(t uuid,p uuid,r text,m text,h bytea,task uuid,ctx text,
 run uuid,processing uuid,installation uuid,expiry timestamptz,retention integer,admitter uuid)
RETURNS core.message_bindings LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT core.bind_message(t,p,r,m,h,task,ctx,run,processing,installation,expiry,retention,admitter,NULL::text);
$$;
ALTER FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid,text) TO agentdb_queue_api;

-- External obligation with the admitting trace context: the body of migration 228 plus the
-- traceparent column. The previous signature delegates with NULL.
CREATE FUNCTION core.enqueue_message_delivery(t uuid,p uuid,d uuid,r text,m text,intent jsonb,
 hash bytea,q text,j uuid,expiry timestamptz,retention integer,destination text,trace text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF trace IS NOT NULL AND trace !~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$' THEN
  PERFORM core.fail_closed('validation_failed','message trace context'); END IF;
 IF destination IS NULL OR destination !~ '^[a-f0-9]{64}$' THEN
  PERFORM core.fail_closed('validation_failed','outbound destination fingerprint required'); END IF;
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','outbound identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF q<>'agentdb.message.outbound.'||encode(sha256(convert_to(
  core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex') THEN
  PERFORM core.fail_closed('permission_denied','outbound queue route'); END IF;
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=j AND name=q AND data->>'deliveryId'=d::text) THEN
  PERFORM core.fail_closed('invalid_transition','outbound queue binding'); END IF;
 INSERT INTO core.message_outbound(tenant_id,principal_id,delivery_id,recipient_id,message_id,
  intent,intent_sha256,queue_name,job_id,expires_at,retain_until,destination_id,traceparent)
 VALUES(t,p,d,r,m,intent,hash,q,j,expiry,clock_timestamp()+retention*interval '1 second',destination,trace);
END; $$;
CREATE OR REPLACE FUNCTION core.enqueue_message_delivery(t uuid,p uuid,d uuid,r text,m text,intent jsonb,
 hash bytea,q text,j uuid,expiry timestamptz,retention integer,destination text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT core.enqueue_message_delivery(t,p,d,r,m,intent,hash,q,j,expiry,retention,destination,NULL::text);
$$;
ALTER FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer,text,text) TO agentdb_queue_api;

-- Recovery returns the stored context so a recreated attempt keeps the original trace.
DROP FUNCTION core.lock_message_recovery(text);
CREATE FUNCTION core.lock_message_recovery(q text) RETURNS TABLE(delivery_id uuid,recipient_id text,message_id text,intent jsonb,intent_sha256 bytea,outcome text,receipt jsonb,expires_at timestamptz,job_id uuid,attempted boolean,broker_state text,traceparent text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');
 RETURN QUERY SELECT d.delivery_id,d.recipient_id,d.message_id,d.intent,d.intent_sha256,d.outcome,d.receipt,d.expires_at,d.job_id,d.attempted,j.state::text,d.traceparent
 FROM core.message_outbound d LEFT JOIN pgboss.job j ON j.id=d.job_id AND j.name=d.queue_name
 WHERE d.tenant_id=core.current_tenant_id() AND d.principal_id=core.current_principal_id()
  AND d.queue_name=q AND d.outcome='pending'
  AND (j.id IS NULL OR j.state IN('failed','cancelled') OR d.expires_at<=clock_timestamp())
 LIMIT 100 FOR UPDATE OF d SKIP LOCKED;
END; $$;
ALTER FUNCTION core.lock_message_recovery(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_message_recovery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lock_message_recovery(text) TO agentdb_queue_api;

-- The external backlog check and the delivery-host metrics count pending obligations.
CREATE INDEX message_outbound_pending_idx ON core.message_outbound (tenant_id, principal_id, created_at)
 WHERE outcome='pending';
