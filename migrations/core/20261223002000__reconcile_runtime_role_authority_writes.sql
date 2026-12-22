-- Brings every installation to the runtime-role authority state of
-- 20261223001100__runtime_role_authority_writes, whichever of the two equivalent migrations
-- it ran.
--
-- 20261221000100__runtime_role_authority_writes (released on main) and 20261223001100 make
-- the same change on two release lines and both create core.carry_installation_capability_grants
-- and core.bootstrap_local_test_admin with identical bodies. The migration runner executes
-- exactly one of the pair and records the other (packages/db-core/src/migration/equivalent.ts):
--   * a fresh installation, or one that already ran 20261223001100, executes 20261223001100;
--     this migration then changes nothing;
--   * an installation that ran 20261221000100 records 20261223001100 without executing it.
--     20261221000100 revoked INSERT on core.capability_grants from the runtime roles,
--     created no row guard, granted no UPDATE (updated_at) and granted
--     core.carry_installation_capability_grants to agentdb_api only. This migration adds
--     what 20261223001100 has beyond that.
--
-- Every statement is idempotent. The guard trigger exists before INSERT is granted, in this
-- same transaction, so a direct insert by a runtime role is limited to a module-scoped grant
-- ({"moduleKey": ...}) on every installation.

REVOKE INSERT, UPDATE ON core.tenants, core.principals, core.principal_identities,
  core.memberships FROM agentdb_api, agentdb_coordinator;
REVOKE INSERT ON core.operator_bootstrap FROM agentdb_api, agentdb_coordinator;
REVOKE UPDATE ON core.capability_grants FROM agentdb_api, agentdb_coordinator;
GRANT UPDATE (updated_at) ON core.tenants, core.memberships, core.capability_grants
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.guard_runtime_capability_grant() RETURNS trigger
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
CREATE OR REPLACE TRIGGER capability_grants_runtime_insert BEFORE INSERT ON core.capability_grants
  FOR EACH ROW EXECUTE FUNCTION core.guard_runtime_capability_grant();
GRANT INSERT ON core.capability_grants TO agentdb_api, agentdb_coordinator;

ALTER FUNCTION core.carry_installation_capability_grants(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.carry_installation_capability_grants(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.carry_installation_capability_grants(uuid, uuid)
  TO agentdb_api, agentdb_coordinator;
ALTER FUNCTION core.bootstrap_local_test_admin() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bootstrap_local_test_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.bootstrap_local_test_admin() TO agentdb_api;
