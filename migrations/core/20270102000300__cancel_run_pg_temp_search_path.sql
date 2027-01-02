-- core.cmd_cancel_run is SECURITY DEFINER and must pin pg_temp after pg_catalog like every other
-- definer command in core, so a session's temporary objects never take precedence. The previous
-- migrations created it with search_path = pg_catalog only. A released migration is never edited,
-- so this follow-up moves only that setting.
ALTER FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea) SET search_path = pg_catalog, pg_temp;
