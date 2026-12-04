-- All authoritative mutations enter through scoped database commands.
CREATE FUNCTION core.bind_message(t uuid,p uuid,r text,m text,h bytea,task uuid,ctx text,
 run uuid,processing uuid,installation uuid,expiry timestamptz,retention integer,admitter uuid)
RETURNS core.message_bindings LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.message_bindings;
BEGIN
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
  task_id,context_id,run_id,processing_id,installation_id,expires_at,retain_until,admission_principal_id)
 VALUES(t,p,r,m,h,task,ctx,run,processing,installation,expiry,
  clock_timestamp()+retention*interval '1 second',admitter) RETURNING * INTO result;
 RETURN result;
END; $$;

CREATE FUNCTION core.bind_external_message(t uuid,p uuid,r text,m text,task uuid,ctx text,delivery uuid)
RETURNS core.external_message_bindings LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.external_message_bindings;
BEGIN
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','message identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF NOT EXISTS(SELECT 1 FROM core.message_outbound WHERE tenant_id=t AND principal_id=p
  AND delivery_id=delivery AND recipient_id=r AND message_id=m) THEN
  PERFORM core.fail_closed('permission_denied','external delivery binding'); END IF;
 INSERT INTO core.external_message_bindings(tenant_id,principal_id,recipient_id,message_id,task_id,context_id,delivery_id)
 VALUES(t,p,r,m,task,ctx,delivery) RETURNING * INTO result;
 RETURN result;
END; $$;

CREATE FUNCTION core.enqueue_message_delivery(t uuid,p uuid,d uuid,r text,m text,intent jsonb,
 hash bytea,q text,j uuid,expiry timestamptz,retention integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','outbound identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF q<>'agentdb.message.outbound.'||encode(sha256(convert_to(
  core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex') THEN
  PERFORM core.fail_closed('permission_denied','outbound queue route'); END IF;
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=j AND name=q AND data->>'deliveryId'=d::text) THEN
  PERFORM core.fail_closed('invalid_transition','outbound queue binding'); END IF;
 INSERT INTO core.message_outbound(tenant_id,principal_id,delivery_id,recipient_id,message_id,
  intent,intent_sha256,queue_name,job_id,expires_at,retain_until)
 VALUES(t,p,d,r,m,intent,hash,q,j,expiry,clock_timestamp()+retention*interval '1 second');
END; $$;

CREATE FUNCTION core.owned_message_delivery(d uuid) RETURNS core.message_outbound
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.message_outbound;
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(core.current_tenant_id());
 SELECT * INTO result FROM core.message_outbound WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND delivery_id=d FOR UPDATE;
 IF result.delivery_id IS NULL THEN PERFORM core.fail_closed('not_found','outbound delivery'); END IF;
 IF result.outcome<>'pending' THEN PERFORM core.fail_closed('invalid_transition','outbound settled'); END IF;
 RETURN result;
END; $$;

CREATE FUNCTION core.reconcile_message_outcome(d uuid,outcome text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE owned core.message_outbound; expected text;
BEGIN
 owned:=core.owned_message_delivery(d);
 IF owned.expires_at>clock_timestamp() AND EXISTS(SELECT 1 FROM pgboss.job
  WHERE id=owned.job_id AND name=owned.queue_name AND state NOT IN('failed','cancelled')) THEN
  PERFORM core.fail_closed('invalid_transition','live outbound delivery'); END IF;
 expected:=CASE WHEN owned.attempted THEN 'uncertain' ELSE 'expired' END;
 IF outcome IS DISTINCT FROM expected THEN PERFORM core.fail_closed('validation_failed','outbound recovery outcome'); END IF;
 UPDATE core.message_outbound SET outcome=expected WHERE tenant_id=owned.tenant_id
  AND principal_id=owned.principal_id AND delivery_id=d;
END; $$;

CREATE FUNCTION core.rebind_message_delivery(d uuid,j uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE owned core.message_outbound;
BEGIN
 owned:=core.owned_message_delivery(d);
 IF owned.expires_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM pgboss.job WHERE id=owned.job_id)
  OR NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=j AND name=owned.queue_name AND data->>'deliveryId'=d::text) THEN
  PERFORM core.fail_closed('invalid_transition','outbound redelivery'); END IF;
 UPDATE core.message_outbound SET job_id=j WHERE tenant_id=owned.tenant_id
  AND principal_id=owned.principal_id AND delivery_id=d;
END; $$;

CREATE FUNCTION core.mark_message_attempted(d uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE owned core.message_outbound;
BEGIN
 owned:=core.owned_message_delivery(d);
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=owned.job_id AND name=owned.queue_name
  AND state='active' AND clock_timestamp()<started_on+expire_seconds*interval '1 second') THEN
  PERFORM core.fail_closed('stale_attempt','outbound delivery'); END IF;
 UPDATE core.message_outbound SET attempted=true WHERE tenant_id=owned.tenant_id
  AND principal_id=owned.principal_id AND delivery_id=d;
END; $$;

CREATE FUNCTION core.fence_message_delivery(d uuid,j uuid,g integer) RETURNS core.message_outbound
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE owned core.message_outbound;
BEGIN
 owned:=core.owned_message_delivery(d);
 IF owned.job_id<>j OR NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=j AND name=owned.queue_name
  AND retry_count=g AND state IN('active','completed')
  AND clock_timestamp()<started_on+expire_seconds*interval '1 second') THEN
  PERFORM core.fail_closed('stale_attempt','outbound delivery'); END IF;
 RETURN owned;
END; $$;

CREATE FUNCTION core.settle_message_delivery(d uuid,outcome text,receipt jsonb,j uuid,g integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE owned core.message_outbound;
BEGIN
 owned:=core.fence_message_delivery(d,j,g);
 IF outcome NOT IN('accepted','rejected','uncertain') THEN PERFORM core.fail_closed('validation_failed','outbound outcome'); END IF;
 UPDATE core.message_outbound SET outcome=settle_message_delivery.outcome,
  receipt=COALESCE(settle_message_delivery.receipt,message_outbound.receipt)
  WHERE tenant_id=owned.tenant_id AND principal_id=owned.principal_id AND delivery_id=d;
END; $$;

CREATE FUNCTION core.poll_message_delivery(d uuid,receipt jsonb,next_job uuid,j uuid,g integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE owned core.message_outbound;
BEGIN
 owned:=core.fence_message_delivery(d,j,g);
 IF NOT EXISTS(SELECT 1 FROM pgboss.job WHERE id=next_job AND name=owned.queue_name
  AND data->>'deliveryId'=d::text) THEN PERFORM core.fail_closed('invalid_transition','outbound poll binding'); END IF;
 UPDATE core.message_outbound SET receipt=poll_message_delivery.receipt,job_id=next_job
  WHERE tenant_id=owned.tenant_id AND principal_id=owned.principal_id AND delivery_id=d;
END; $$;

ALTER FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.bind_external_message(uuid,uuid,text,text,uuid,text,uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer) OWNER TO agentdb_owner;
ALTER FUNCTION core.owned_message_delivery(uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.reconcile_message_outcome(uuid,text) OWNER TO agentdb_owner;
ALTER FUNCTION core.rebind_message_delivery(uuid,uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.mark_message_attempted(uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.fence_message_delivery(uuid,uuid,integer) OWNER TO agentdb_owner;
ALTER FUNCTION core.settle_message_delivery(uuid,text,jsonb,uuid,integer) OWNER TO agentdb_owner;
ALTER FUNCTION core.poll_message_delivery(uuid,jsonb,uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid),
 core.bind_external_message(uuid,uuid,text,text,uuid,text,uuid),
 core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer),
 core.owned_message_delivery(uuid),core.reconcile_message_outcome(uuid,text),core.rebind_message_delivery(uuid,uuid),
 core.mark_message_attempted(uuid),core.fence_message_delivery(uuid,uuid,integer),
 core.settle_message_delivery(uuid,text,jsonb,uuid,integer),core.poll_message_delivery(uuid,jsonb,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bind_message(uuid,uuid,text,text,bytea,uuid,text,uuid,uuid,uuid,timestamptz,integer,uuid),
 core.bind_external_message(uuid,uuid,text,text,uuid,text,uuid),
 core.enqueue_message_delivery(uuid,uuid,uuid,text,text,jsonb,bytea,text,uuid,timestamptz,integer),
 core.reconcile_message_outcome(uuid,text),core.rebind_message_delivery(uuid,uuid),core.mark_message_attempted(uuid),
 core.settle_message_delivery(uuid,text,jsonb,uuid,integer),core.poll_message_delivery(uuid,jsonb,uuid,uuid,integer) TO agentdb_queue_api;

CREATE FUNCTION core.message_pending_count(r text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n bigint;
BEGIN
 PERFORM core.require_message_capability(r,'send');
 SELECT count(*) INTO n FROM core.message_bindings m JOIN core.runs run USING(tenant_id,run_id)
 WHERE m.tenant_id=core.current_tenant_id() AND m.principal_id=core.current_principal_id()
  AND m.recipient_id=r AND run.lifecycle IN('accepted','queued','running','waiting');
 RETURN n;
END; $$;
CREATE FUNCTION core.message_task_version(r text,t uuid) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n bigint;
BEGIN
 PERFORM core.require_message_capability(r,'read');
 SELECT coalesce(sum(run.version),1) INTO n FROM core.runs run JOIN
  (SELECT DISTINCT tenant_id,run_id FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
   AND principal_id=core.current_principal_id() AND recipient_id=r AND task_id=t) m USING(tenant_id,run_id);
 RETURN n;
END; $$;
ALTER FUNCTION core.message_pending_count(text) OWNER TO agentdb_owner;
ALTER FUNCTION core.message_task_version(text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_pending_count(text),core.message_task_version(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_pending_count(text),core.message_task_version(text,uuid),
 core.cmd_get_run(uuid),core.get_processing_item(jsonb) TO agentdb_queue_api;

CREATE FUNCTION core.lock_message_delivery(j uuid) RETURNS core.message_outbound
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.message_outbound;
BEGIN
 PERFORM core.require_scope('tenant');
 SELECT * INTO result FROM core.message_outbound WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND job_id=j FOR UPDATE;
 IF result.delivery_id IS NULL THEN PERFORM core.fail_closed('not_found','outbound obligation'); END IF;
 RETURN result;
END; $$;
CREATE FUNCTION core.lock_message_recovery(q text) RETURNS TABLE(delivery_id uuid,recipient_id text,message_id text,intent jsonb,intent_sha256 bytea,outcome text,receipt jsonb,expires_at timestamptz,job_id uuid,attempted boolean,broker_state text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_scope('tenant');
 RETURN QUERY SELECT d.delivery_id,d.recipient_id,d.message_id,d.intent,d.intent_sha256,d.outcome,d.receipt,d.expires_at,d.job_id,d.attempted,j.state::text
 FROM core.message_outbound d LEFT JOIN pgboss.job j ON j.id=d.job_id AND j.name=d.queue_name
 WHERE d.tenant_id=core.current_tenant_id() AND d.principal_id=core.current_principal_id()
  AND d.queue_name=q AND d.outcome='pending'
  AND (j.id IS NULL OR j.state IN('failed','cancelled') OR d.expires_at<=clock_timestamp())
 LIMIT 100 FOR UPDATE OF d SKIP LOCKED;
END; $$;
ALTER FUNCTION core.lock_message_delivery(uuid) OWNER TO agentdb_owner;
ALTER FUNCTION core.lock_message_recovery(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_message_delivery(uuid),core.lock_message_recovery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.lock_message_delivery(uuid),core.lock_message_recovery(text) TO agentdb_queue_api;
