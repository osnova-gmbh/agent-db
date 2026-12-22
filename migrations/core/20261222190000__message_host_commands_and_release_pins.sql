-- Follow-up 2: the message host's native path and the claim release pins.
-- The message host admits and cancels native work as agentdb_queue_api, but cmd_accept_query
-- and cmd_cancel_run were granted only to agentdb_api. bind_message called a four-argument
-- run_permitted and cmd_get_run a require_run_permission that v2 does not define; both now use
-- core.run_permitted(tenant, principal, run). claim_release_compatibility returned version pins
-- that the contracts catalog refuses; it now returns the catalog's pins. Released files stay
-- unchanged (append-only).
SET LOCAL check_function_bodies = off;
GRANT EXECUTE ON FUNCTION
  core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb,jsonb),
  core.cmd_cancel_run(uuid,bigint,text,bytea)
TO agentdb_queue_api;
CREATE OR REPLACE FUNCTION core.bind_message(t uuid,p uuid,r text,m text,h bytea,task uuid,ctx text,
 run uuid,processing uuid,installation uuid,expiry timestamptz,retention integer,admitter uuid,trace text)
RETURNS core.message_bindings LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result core.message_bindings; BEGIN
 IF trace IS NOT NULL AND trace !~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$' THEN
  PERFORM core.fail_closed('validation_failed','message trace context'); END IF;
 IF t IS DISTINCT FROM core.current_tenant_id() OR p IS DISTINCT FROM core.current_principal_id()
  THEN PERFORM core.fail_closed('permission_denied','message identity'); END IF;
 PERFORM core.require_message_capability(r,'send');
 IF NOT EXISTS(SELECT 1 FROM core.message_recipients WHERE tenant_id=t AND recipient_id=r
  AND installation_id=installation AND admission_principal_id=admitter AND active) THEN
  PERFORM core.fail_closed('permission_denied','message admission binding'); END IF;
 IF NOT EXISTS(SELECT 1 FROM core.runs n WHERE n.tenant_id=t AND n.run_id=run
   AND n.installation_id=installation) OR NOT core.run_permitted(t,admitter,run) THEN
  PERFORM core.fail_closed('permission_denied','native message work'); END IF;
 IF task<>run AND NOT EXISTS(SELECT 1 FROM core.message_bindings b WHERE b.tenant_id=t
  AND b.principal_id=p AND b.recipient_id=r AND b.task_id=task AND b.context_id=ctx) THEN
  PERFORM core.fail_closed('permission_denied','message continuation binding'); END IF;
 INSERT INTO core.message_bindings(tenant_id,principal_id,recipient_id,message_id,intent_sha256,
  task_id,context_id,run_id,processing_id,installation_id,expires_at,retain_until,admission_principal_id,traceparent)
 VALUES(t,p,r,m,h,task,ctx,run,processing,installation,expiry,
  clock_timestamp()+retention*interval '1 second',admitter,trace) RETURNING * INTO result;
 RETURN result;
END; $$;
-- Native run status for the message host, read as the admission principal.
CREATE OR REPLACE FUNCTION core.cmd_get_run(p_run_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid := core.current_tenant_id(); v_row core.runs%ROWTYPE; BEGIN
 PERFORM core.require_scope('tenant');
 IF v_tenant IS NULL OR p_run_id IS NULL
  OR NOT core.run_permitted(v_tenant,core.current_principal_id(),p_run_id) THEN
  PERFORM core.fail_closed('not_found','run'); END IF;
 SELECT * INTO v_row FROM core.runs WHERE tenant_id=v_tenant AND run_id=p_run_id;
 IF v_row.run_id IS NULL THEN PERFORM core.fail_closed('not_found','run'); END IF;
 RETURN jsonb_build_object('runId',v_row.run_id,'lifecycle',v_row.lifecycle,'version',v_row.version,
  'installationId',v_row.installation_id,'versionId',v_row.version_id);
END; $$;
CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('productVersion', '0.1.0', 'apiVersion', '0.1.0',
    'schemaSurface', (SELECT version || '__' || slug FROM core.schema_migrations
                       ORDER BY version DESC LIMIT 1), 'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.12', 'claimPayloadVersion', 2
  ); $$;
