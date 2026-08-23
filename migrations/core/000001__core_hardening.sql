-- 04-database-contracts-and-security.md §3 schema/default-privilege hardening.
-- Database-level REVOKE/ALTER DATABASE is applied by the bootstrap principal
-- before this file; this file runs as agentdb_migrator SET ROLE agentdb_owner.

REVOKE ALL ON SCHEMA core FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

GRANT USAGE ON SCHEMA core TO agentdb_api;
GRANT USAGE ON SCHEMA core TO agentdb_coordinator;

REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
