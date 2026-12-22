-- The runtime roles read the authority tables; they no longer write them directly.
--
-- The baseline (20261218000200) granted INSERT and UPDATE on core.tenants, principals,
-- principal_identities, memberships and capability_grants, and INSERT on
-- operator_bootstrap, to agentdb_api and agentdb_coordinator. The numbered schema granted
-- SELECT only: writes go through owner-defined commands (bootstrap_operator,
-- cmd_grant_capability, cmd_revoke_capability, cmd_purge_tenant and the other SECURITY
-- DEFINER functions owned by agentdb_owner), which keep working.
--
-- Two TypeScript paths ran as agentdb_api and wrote these tables themselves:
--   * a successor installation carries its predecessor's unrevoked grants; that copy moves
--     into core.carry_installation_capability_grants, which derives both principals from
--     the successor installation;
--   * the explicit local test mapping creates the local test administrator; that moves into
--     core.bootstrap_local_test_admin, which only acts on an installation without principals.
-- Tenant module application and approved package installation run as agentdb_migrator.

REVOKE INSERT, UPDATE ON core.tenants, core.principals, core.principal_identities,
  core.memberships, core.capability_grants FROM agentdb_api, agentdb_coordinator;
REVOKE INSERT ON core.operator_bootstrap FROM agentdb_api, agentdb_coordinator;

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
  TO agentdb_api;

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
