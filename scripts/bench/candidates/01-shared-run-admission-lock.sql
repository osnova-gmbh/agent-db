-- Candidate: run admission takes the tenant module-admission lock in SHARED mode, so
-- concurrent run inserts no longer serialize per tenant; module install/upgrade still
-- takes it EXCLUSIVE (module-control.ts, session.ts) and therefore still excludes runs.
CREATE OR REPLACE FUNCTION core.lock_approved_module_admission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(NEW.tenant_id::text,168));
  RETURN NEW;
END $$;
