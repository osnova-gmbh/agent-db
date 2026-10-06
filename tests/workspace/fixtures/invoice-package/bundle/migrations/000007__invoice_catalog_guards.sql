-- Installation fixes every owned function's owner/search path/grants before catalog publication.
DO $$ DECLARE s name; f regprocedure; BEGIN
 SELECT n.nspname INTO s FROM pg_catalog.pg_namespace n WHERE n.oid='{{tenantSchema}}'::regnamespace;
 FOR f IN SELECT p.oid::regprocedure FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname=s AND p.proname LIKE 'invoice_%' LOOP
  EXECUTE format('ALTER FUNCTION %s OWNER TO agentdb_owner',f);
  EXECUTE format('ALTER FUNCTION %s SET search_path=pg_catalog',f);
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator',f);
 END LOOP;
END $$;
