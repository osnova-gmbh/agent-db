-- A runtime role inserts a module-scoped grant only as a platform administrator.
--
-- 20261223001100 limited direct capability grant inserts by agentdb_api and
-- agentdb_coordinator to module-scoped grants, for the provisioning paths that insert them
-- without an owner command. Module installation runs as the migrator; the remaining
-- runtime writer is the protected action provisioning of the platform administration API.
-- A direct insert by a runtime role now also needs platform scope and an active platform
-- administrator as the request principal.

CREATE OR REPLACE FUNCTION core.guard_runtime_capability_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF current_user IN ('agentdb_api', 'agentdb_coordinator')
     AND NOT (jsonb_typeof(NEW.scope) = 'object'
       AND jsonb_typeof(NEW.scope->'moduleKey') = 'string'
       AND NEW.scope = jsonb_build_object('moduleKey', NEW.scope->>'moduleKey')
       AND core.current_scope() = 'platform'
       AND EXISTS (SELECT FROM core.principals WHERE principal_id = core.current_principal_id()
         AND kind = 'platform_admin' AND status = 'active')) THEN
    PERFORM core.fail_closed('permission_denied', 'capability grant administration');
  END IF;
  RETURN NEW;
END $$;
