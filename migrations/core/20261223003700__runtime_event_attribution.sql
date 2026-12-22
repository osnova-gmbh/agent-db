-- Direct event writes by the runtime roles are attributed to the caller and stay out of
-- the event types that only owner commands write.
--
-- core.events is append-only, but agentdb_api and agentdb_coordinator insert into it
-- directly (signals, wait continuation, evolution, runtime audit). Owner commands
-- (SECURITY DEFINER, current_user agentdb_owner) write the capability, recovery and
-- tenant purge records through core.record_tenant_event. A direct insert by the API role
-- now has to name the request principal (or no one) as actor, and neither runtime role may
-- write the event types reserved for owner commands.

CREATE FUNCTION core.guard_runtime_event_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF current_user NOT IN ('agentdb_api', 'agentdb_coordinator') THEN
    RETURN NEW;
  END IF;
  IF NEW.event_type LIKE 'capability.%' OR NEW.event_type LIKE 'recovery.%'
     OR NEW.event_type IN ('tenant.purge_requested', 'tenant.deleted') THEN
    PERFORM core.fail_closed('permission_denied', 'reserved event type');
  END IF;
  IF current_user = 'agentdb_api' AND NEW.actor_principal_id IS NOT NULL
     AND NEW.actor_principal_id IS DISTINCT FROM core.current_principal_id() THEN
    PERFORM core.fail_closed('permission_denied', 'event actor');
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.guard_runtime_event_insert() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_runtime_event_insert() FROM PUBLIC;
CREATE TRIGGER events_runtime_insert BEFORE INSERT ON core.events
  FOR EACH ROW EXECUTE FUNCTION core.guard_runtime_event_insert();
