-- Explicit notification authority never grants financial action execution.
CREATE FUNCTION core.notification_operation_allowed(t uuid,a uuid,p text,c text,o text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT o='notification.send' AND EXISTS(SELECT 1 FROM core.capability_grants g
 WHERE g.tenant_id=t AND g.principal_id=a AND g.capability='notification.send'
 AND g.revoked_at IS NULL AND NOT(g.scope ? 'moduleKey')
 AND g.scope->>'provider'=p AND g.scope->>'credentialAccount'=c
 AND g.scope->>'operation'=o);
$$;
ALTER FUNCTION core.notification_operation_allowed(uuid,uuid,text,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.notification_operation_allowed(uuid,uuid,text,text,text) FROM PUBLIC;

CREATE FUNCTION core.require_notification_action_boundary() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=NEW.tenant_id
  AND principal_id=NEW.principal_id AND capability='action.execute'
  AND revoked_at IS NULL AND NOT(scope ? 'moduleKey'))
  AND NOT core.notification_operation_allowed(NEW.tenant_id,NEW.principal_id,
   NEW.provider,NEW.credential_account,NEW.operation) THEN
  PERFORM core.fail_closed('permission_denied','action operation grant');
 END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION core.require_notification_action_boundary() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_notification_action_boundary() FROM PUBLIC;
CREATE TRIGGER notification_action_boundary BEFORE INSERT ON core.actions
 FOR EACH ROW EXECUTE FUNCTION core.require_notification_action_boundary();

CREATE OR REPLACE FUNCTION core.require_action_capability(p_provider text, p_operation text)
RETURNS core.provider_operations
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_op core.provider_operations%ROWTYPE;
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  SELECT * INTO v_op
    FROM core.provider_operations
   WHERE provider = p_provider AND operation = p_operation;
  IF v_op.provider IS NULL THEN
    PERFORM core.fail_closed('capability_not_installed', p_operation);
  END IF;
  IF NOT v_op.idempotent AND NOT v_op.has_status_lookup THEN
    PERFORM core.fail_closed('capability_not_installed', 'status lookup required');
  END IF;
  IF core.current_scope() = 'tenant' AND NOT EXISTS (
    SELECT 1 FROM core.capability_grants g
     WHERE g.tenant_id = v_tenant AND g.principal_id = v_actor
       AND g.revoked_at IS NULL AND NOT (g.scope ? 'moduleKey') AND (g.capability = 'action.execute' OR (g.capability='notification.send' AND p_operation='notification.send' AND g.scope->>'provider'=p_provider AND g.scope->>'operation'=p_operation))
  ) THEN
    PERFORM core.fail_closed('capability_not_installed', 'action.execute');
  END IF;
  RETURN v_op;
END;
$$;



CREATE OR REPLACE FUNCTION core.require_provider_authority(p_attempt uuid,p_token text)
RETURNS core.action_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_auth core.provider_dispatch_authorities%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id
    AND action_id=v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt FOR UPDATE;
  IF v_auth.attempt_id IS NULL
    OR v_auth.token_hash<>sha256(convert_to(p_token,'UTF8')) THEN
    PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  IF v_attempt.lifecycle<>'active' OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
    OR v_auth.expires_at<=clock_timestamp()
    OR v_action.lifecycle NOT IN ('dispatching','reconciliation_required') THEN
    PERFORM core.fail_closed('stale_attempt','provider authority'); END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS(SELECT 1 FROM core.principals WHERE principal_id=v_action.principal_id
    AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','provider principal'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.capability_grants
    WHERE tenant_id=v_action.tenant_id AND principal_id=v_action.principal_id
      AND NOT (scope ? 'moduleKey') AND capability='action.execute' AND revoked_at IS NULL)
 AND NOT core.notification_operation_allowed(v_action.tenant_id,v_action.principal_id,v_action.provider,v_action.credential_account,v_action.operation) THEN
    PERFORM core.fail_closed('permission_denied','provider capability'); END IF;
  PERFORM core.queue_action_delivery_target(p_attempt);
  RETURN v_attempt;
END; $$;



CREATE OR REPLACE FUNCTION core.require_action_access(p_action_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
  v_case uuid;
BEGIN
  IF v_tenant IS NULL OR v_actor IS NULL THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  SELECT case_id INTO v_case
    FROM core.actions
   WHERE tenant_id = v_tenant AND action_id = p_action_id;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  IF v_case IS NOT NULL THEN
    PERFORM core.require_case_participant(v_case);
  ELSIF NOT EXISTS (
    SELECT 1 FROM core.memberships m
     WHERE m.tenant_id = v_tenant AND m.principal_id = v_actor AND m.revoked_at IS NULL
  ) THEN
    PERFORM core.fail_closed('not_found', 'action');
  END IF;
  IF EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_tenant
    AND principal_id=v_actor AND capability='notification.send')
   AND NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=v_tenant
    AND principal_id=v_actor AND capability='action.execute' AND revoked_at IS NULL
    AND NOT(scope ? 'moduleKey'))
   AND NOT EXISTS(SELECT 1 FROM core.actions a WHERE a.tenant_id=v_tenant
    AND a.action_id=p_action_id AND a.principal_id=v_actor
    AND core.notification_operation_allowed(v_tenant,v_actor,a.provider,a.credential_account,a.operation)) THEN
    PERFORM core.fail_closed('permission_denied','notification action scope');
  END IF;
  RETURN v_tenant;
END;
$$;
ALTER FUNCTION core.require_action_access(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_action_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_action_access(uuid) TO agentdb_api, agentdb_coordinator;

