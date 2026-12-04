CREATE FUNCTION core.message_owner_visible(t uuid,p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT t=core.current_tenant_id() AND p=core.current_principal_id();
$$;
ALTER FUNCTION core.message_owner_visible(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_owner_visible(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_owner_visible(uuid,uuid) TO agentdb_api,agentdb_queue_api;
-- Message identity is an index over native work, not a second task lifecycle.
CREATE TABLE core.message_bindings (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 recipient_id text NOT NULL CHECK(length(recipient_id) BETWEEN 1 AND 256),
 message_id text NOT NULL CHECK(length(message_id) BETWEEN 1 AND 256),
 intent_sha256 bytea NOT NULL CHECK(octet_length(intent_sha256)=32),
 task_id uuid NOT NULL, context_id text NOT NULL CHECK(length(context_id) BETWEEN 1 AND 256),
 run_id uuid NOT NULL, processing_id uuid, installation_id uuid NOT NULL,
 admission_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 expires_at timestamptz NOT NULL, retain_until timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,principal_id,recipient_id,message_id),
 FOREIGN KEY(tenant_id,run_id) REFERENCES core.runs(tenant_id,run_id),
 FOREIGN KEY(tenant_id,task_id) REFERENCES core.runs(tenant_id,run_id),
 FOREIGN KEY(tenant_id,processing_id) REFERENCES core.processing_items(tenant_id,processing_id),
 CHECK(retain_until>=expires_at)
);
CREATE INDEX message_bindings_task ON core.message_bindings(tenant_id,principal_id,recipient_id,task_id,created_at);
ALTER TABLE core.message_bindings OWNER TO agentdb_owner;
REVOKE ALL ON core.message_bindings FROM PUBLIC;
GRANT SELECT ON core.message_bindings TO agentdb_api,agentdb_queue_api;
SELECT core.apply_forced_rls('core.message_bindings');
CREATE POLICY message_bindings_scope ON core.message_bindings
 USING(core.message_owner_visible(tenant_id,principal_id))
 WITH CHECK(core.message_owner_visible(tenant_id,principal_id));
CREATE TRIGGER message_bindings_immutable BEFORE UPDATE OR DELETE ON core.message_bindings
 FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

-- Reuse the canonical revocable capability administration for recipient scopes.
ALTER FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) RENAME TO validate_grant_scope_before_messages;
CREATE FUNCTION core.validate_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_scope ? 'recipientId' THEN
  IF p_capability NOT IN('messages.send','messages.read','messages.cancel')
   OR jsonb_typeof(p_scope->'recipientId') IS DISTINCT FROM 'string'
   OR length(p_scope->>'recipientId') NOT BETWEEN 1 AND 256
   OR p_scope<>jsonb_build_object('recipientId',p_scope->>'recipientId') THEN
   PERFORM core.fail_closed('validation_failed','message recipient scope'); END IF;
 ELSE PERFORM core.validate_grant_scope_before_messages(p_tenant,p_principal,p_capability,p_scope);
 END IF;
END; $$;
ALTER FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) FROM PUBLIC;

CREATE FUNCTION core.require_message_capability(p_recipient text,p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t uuid:=core.current_tenant_id(); p uuid:=core.current_principal_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(t);
 IF p_action NOT IN('send','read','cancel') THEN PERFORM core.fail_closed('permission_denied','message action'); END IF;
 PERFORM g.grant_id FROM core.principals x JOIN core.memberships m ON m.principal_id=x.principal_id
  JOIN core.capability_grants g ON g.principal_id=x.principal_id AND g.tenant_id=m.tenant_id
  WHERE x.principal_id=p AND x.status='active' AND m.tenant_id=t AND m.revoked_at IS NULL
   AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
   AND g.capability='messages.'||p_action AND g.revoked_at IS NULL
   AND g.scope=jsonb_build_object('recipientId',p_recipient) FOR SHARE OF g,m,x;
 IF NOT FOUND THEN
  PERFORM core.fail_closed('permission_denied','message recipient');
 END IF;
END; $$;
ALTER FUNCTION core.require_message_capability(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_message_capability(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_message_capability(text,text) TO agentdb_api,agentdb_queue_api;
