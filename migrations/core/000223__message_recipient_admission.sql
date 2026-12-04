-- Recipient authority is configured by the existing platform grant administrator.
-- Registration grants no settings, financial, or native execution permissions.
CREATE TABLE core.message_recipients (
 tenant_id uuid NOT NULL REFERENCES core.tenants(tenant_id),
 recipient_id text NOT NULL CHECK(length(recipient_id) BETWEEN 1 AND 256),
 installation_id uuid NOT NULL,
 admission_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
 admission_command text NOT NULL CHECK(admission_command IN('queries.accept','processing.admit')),
 active boolean NOT NULL,
 PRIMARY KEY(tenant_id,recipient_id),
 FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id)
);
ALTER TABLE core.message_recipients OWNER TO agentdb_owner;
REVOKE ALL ON core.message_recipients FROM PUBLIC;
SELECT core.apply_forced_rls('core.message_recipients');
CREATE POLICY recipient_owner ON core.message_recipients USING(current_user='agentdb_owner');

CREATE FUNCTION core.register_message_recipient(p_tenant uuid,p_recipient text,p_installation uuid,
 p_principal uuid,p_command text,p_active boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM core.require_grant_admin(p_tenant);
 PERFORM core.resolve_grant_target(p_tenant,p_principal,NULL);
 INSERT INTO core.message_recipients VALUES(p_tenant,p_recipient,p_installation,p_principal,p_command,p_active)
 ON CONFLICT(tenant_id,recipient_id) DO UPDATE SET installation_id=EXCLUDED.installation_id,
  admission_principal_id=EXCLUDED.admission_principal_id,admission_command=EXCLUDED.admission_command,active=EXCLUDED.active;
END; $$;
ALTER FUNCTION core.register_message_recipient(uuid,text,uuid,uuid,text,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.register_message_recipient(uuid,text,uuid,uuid,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.register_message_recipient(uuid,text,uuid,uuid,text,boolean) TO agentdb_api;

CREATE FUNCTION core.message_admission_principal(p_recipient text,p_installation uuid,p_command text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result uuid;
BEGIN
 PERFORM core.require_message_capability(p_recipient,'send');
 PERFORM core.require_message_capability(p_recipient,'read');
 SELECT admission_principal_id INTO result FROM core.message_recipients
  WHERE tenant_id=core.current_tenant_id() AND recipient_id=p_recipient AND active
   AND installation_id=p_installation AND admission_command=p_command;
 IF result IS NULL THEN PERFORM core.fail_closed('permission_denied','recipient admission binding'); END IF;
 RETURN result;
END; $$;
ALTER FUNCTION core.message_admission_principal(text,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.message_admission_principal(text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.message_admission_principal(text,uuid,text) TO agentdb_api,agentdb_queue_api;

INSERT INTO core.event_types(type_key,display_name) VALUES('message.accepted','Addressed message accepted');
INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES('message.accepted',1,'{}');
CREATE FUNCTION core.record_message_admission(p_recipient text,p_message text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b core.message_bindings; s uuid;
BEGIN
 SELECT * INTO b FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
  AND principal_id=core.current_principal_id() AND recipient_id=p_recipient AND message_id=p_message;
 IF b.run_id IS NULL THEN PERFORM core.fail_closed('not_found','message binding'); END IF;
 s:=core.tenant_audit_stream_id(b.tenant_id);
 PERFORM core.append_event(b.tenant_id,gen_random_uuid(),'message.accepted',
  jsonb_build_object('recipientId',b.recipient_id,'messageId',b.message_id,
   'callerPrincipalId',b.principal_id,'admissionPrincipalId',b.admission_principal_id,'runId',b.run_id),
  b.run_id,'subject',s,'message:'||encode(sha256(convert_to(
   jsonb_build_array(b.principal_id,b.recipient_id,b.message_id)::text,'UTF8')),'hex'),NULL,NULL);
END; $$;
ALTER FUNCTION core.record_message_admission(text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_message_admission(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_message_admission(text,text) TO agentdb_api,agentdb_queue_api;
