-- Immutable, installation-wide applied-migration ledger. The runner creates
-- this table before the first migration; this migration hardens that bootstrap
-- definition without changing already-recorded application times.

ALTER TABLE core.schema_migrations OWNER TO agentdb_owner;

ALTER TABLE core.schema_migrations
  ALTER COLUMN identity SET NOT NULL,
  ALTER COLUMN sequence SET NOT NULL,
  ALTER COLUMN digest SET NOT NULL,
  ALTER COLUMN applied_at SET NOT NULL;

DO $body$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'core.schema_migrations'::regclass
      AND conname = 'schema_migrations_digest_check'
  ) THEN
    ALTER TABLE core.schema_migrations
      ADD CONSTRAINT schema_migrations_digest_check
      CHECK (digest ~ '^[0-9a-f]{64}$');
  END IF;
END
$body$;

CREATE OR REPLACE FUNCTION core.reject_schema_migration_history_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $body$
BEGIN
  RAISE EXCEPTION 'core.schema_migrations is append-only' USING ERRCODE = '55000';
END
$body$;

ALTER FUNCTION core.reject_schema_migration_history_change() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_schema_migration_history_change() FROM PUBLIC;

DROP TRIGGER IF EXISTS schema_migrations_reject_history_change ON core.schema_migrations;
CREATE TRIGGER schema_migrations_reject_history_change
BEFORE UPDATE OR DELETE ON core.schema_migrations
FOR EACH ROW EXECUTE FUNCTION core.reject_schema_migration_history_change();

DROP TRIGGER IF EXISTS schema_migrations_reject_truncate ON core.schema_migrations;
CREATE TRIGGER schema_migrations_reject_truncate
BEFORE TRUNCATE ON core.schema_migrations
FOR EACH STATEMENT EXECUTE FUNCTION core.reject_schema_migration_history_change();

REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
REVOKE ALL ON TABLE core.schema_migrations FROM agentdb_api;
REVOKE ALL ON TABLE core.schema_migrations FROM agentdb_coordinator;
