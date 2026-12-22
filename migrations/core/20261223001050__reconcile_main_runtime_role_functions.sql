-- Reconciles the main-branch hotfix 20261221000100__runtime_role_authority_writes with
-- 20261223001100__runtime_role_authority_writes, which supersedes it.
--
-- Both migrations are released and append-only (scripts/check-migration-history.mjs), so
-- neither may change. 20261221000100 sorts first and creates
-- core.carry_installation_capability_grants and core.bootstrap_local_test_admin with plain
-- CREATE FUNCTION; 20261223001100 creates the same functions again and would fail on any
-- database that ran 20261221000100. This migration removes the earlier definitions so
-- 20261223001100 runs unchanged and leaves the same schema on every path:
--   * a fresh installation (20261221000100, this migration, 20261223001100);
--   * an installation of main that already ran 20261221000100.
--
-- 20261221000100 also revoked INSERT on core.capability_grants from the runtime roles.
-- 20261223001100 keeps that INSERT and limits it to module-scoped grants
-- ({"moduleKey": ...}) with the core.guard_runtime_capability_grant trigger, so the
-- module installation and protected action provisioning paths keep working. Restore it.

DROP FUNCTION IF EXISTS core.carry_installation_capability_grants(uuid, uuid);
DROP FUNCTION IF EXISTS core.bootstrap_local_test_admin();
GRANT INSERT ON core.capability_grants TO agentdb_api, agentdb_coordinator;
