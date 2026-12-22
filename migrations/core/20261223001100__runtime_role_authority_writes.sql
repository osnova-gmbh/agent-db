-- The runtime roles no longer write the authority tables directly.
--
-- The baseline (20261218000200) granted INSERT and UPDATE on core.tenants, principals,
-- principal_identities, memberships and capability_grants, and INSERT on
-- operator_bootstrap, to agentdb_api and agentdb_coordinator; the numbered schema granted
-- SELECT only. principals and principal_identities have no row security, and the tenant
-- row security follows settings the role sets itself. An API connection could therefore
-- create a platform administrator with its own identity, give itself a recipient-scoped
-- messages.read grant in any tenant, un-revoke a revoked grant, or move a tenant out of
-- 'deleting' during a purge, without any of the checks in core.cmd_grant_capability,
-- cmd_revoke_capability, bootstrap_operator or cmd_purge_tenant.
--
-- Every SQL writer of these tables is a SECURITY DEFINER function owned by agentdb_owner,
-- so the commands keep working. Two TypeScript writers remain:
--   * module installation and protected action provisioning insert module-scoped grants
--     ({"moduleKey": ...}); a direct insert by a runtime role is limited to that shape;
--   * a successor installation carries its predecessor's grants; that copy moves into
--     core.carry_installation_capability_grants, which derives both principals itself.
-- The local test administrator is created by core.bootstrap_local_test_admin, which only
-- acts on an installation without principals.

REVOKE INSERT, UPDATE ON core.tenants, core.principals, core.principal_identities,
  core.memberships FROM agentdb_api, agentdb_coordinator;
REVOKE INSERT ON core.operator_bootstrap FROM agentdb_api, agentdb_coordinator;
REVOKE UPDATE ON core.capability_grants FROM agentdb_api, agentdb_coordinator;
-- Authority checks in the API lock these rows (SELECT ... FOR SHARE), which needs UPDATE on
-- at least one column. updated_at carries no authority: revocation, validity, lifecycle and
-- role stay out of reach.
GRANT UPDATE (updated_at) ON core.tenants, core.memberships, core.capability_grants
  TO agentdb_api, agentdb_coordinator;

-- Invoker rights on purpose: current_user is the inserting role, or agentdb_owner inside a
-- SECURITY DEFINER command.
CREATE FUNCTION core.guard_runtime_capability_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF current_user IN ('agentdb_api', 'agentdb_coordinator')
     AND NOT (jsonb_typeof(NEW.scope) = 'object'
       AND jsonb_typeof(NEW.scope->'moduleKey') = 'string'
       AND NEW.scope = jsonb_build_object('moduleKey', NEW.scope->>'moduleKey')) THEN
    PERFORM core.fail_closed('permission_denied', 'capability grant administration');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_runtime_capability_grant() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_runtime_capability_grant() FROM PUBLIC;
CREATE TRIGGER capability_grants_runtime_insert BEFORE INSERT ON core.capability_grants
  FOR EACH ROW EXECUTE FUNCTION core.guard_runtime_capability_grant();

-- Copies the unrevoked grants of a successor installation's predecessor principal to the
-- successor's principal. Row security limits both installations to the caller's tenant.
CREATE FUNCTION core.carry_installation_capability_grants(p_tenant uuid, p_successor uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_new uuid; v_old uuid; v_count integer;
BEGIN
  SELECT s.principal_id, o.principal_id INTO v_new, v_old
    FROM core.agent_installations s
    JOIN core.agent_installations o ON o.tenant_id = s.tenant_id
     AND o.installation_id = s.successor_of_installation_id
   WHERE s.tenant_id = p_tenant AND s.installation_id = p_successor AND s.lifecycle = 'active';
  IF v_new IS NULL THEN
    PERFORM core.fail_closed('not_found', 'successor installation');
  END IF;
  IF v_new = v_old THEN
    RETURN 0;
  END IF;
  INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
  SELECT g.tenant_id, v_new, g.capability, g.scope
    FROM core.capability_grants g
   WHERE g.tenant_id = p_tenant AND g.principal_id = v_old AND g.revoked_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
ALTER FUNCTION core.carry_installation_capability_grants(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.carry_installation_capability_grants(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.carry_installation_capability_grants(uuid, uuid)
  TO agentdb_api, agentdb_coordinator;

-- The explicit local test mapping (services/agentdb api-runtime, test mode only, and the
-- integration fixtures). Never rebinds or revives an existing identity.
CREATE FUNCTION core.bootstrap_local_test_admin() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  LOCK TABLE core.principals, core.principal_identities IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM core.principals) THEN
    RETURN;
  END IF;
  INSERT INTO core.principals (principal_id, kind, display_name)
  VALUES ('11111111-1111-4111-8111-111111111111', 'platform_admin', 'Local test administrator');
  INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
  VALUES ('11111111-1111-4111-8111-111111111111', 'agentdb.local', 'platform-admin',
    'local-test-admin', 'ML-DSA-65');
END $$;
ALTER FUNCTION core.bootstrap_local_test_admin() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bootstrap_local_test_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bootstrap_local_test_admin() TO agentdb_api;
