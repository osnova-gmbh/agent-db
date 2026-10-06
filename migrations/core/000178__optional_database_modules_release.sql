-- Historical invoice entry points cannot bypass installed package export gates.
DO $$ DECLARE f regprocedure; BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='core'::regnamespace AND proname IN('cmd_put_invoice_document','cmd_verify_invoice_booking','get_worker_invoice_document','get_invoice_document','get_invoice_document_history','get_invoice_booking_material') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,agentdb_api,agentdb_coordinator',f);
 END LOOP;
END $$;
-- The historical typed-domain index adds a second unique conflict on the same
-- object identity. Concurrent registrations must arbitrate every unique index,
-- then still verify the winning object's exact type and workspace.
CREATE OR REPLACE FUNCTION core.register_resource_object(p_tenant_id uuid,p_object_id uuid,p_type_key text,p_type_version integer DEFAULT 1,p_workspace_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_existing core.objects%ROWTYPE;
BEGIN
 INSERT INTO core.objects(tenant_id,object_id,type_key,type_version,workspace_id)
 VALUES(p_tenant_id,p_object_id,p_type_key,p_type_version,p_workspace_id)
 ON CONFLICT DO NOTHING;
 SELECT * INTO v_existing FROM core.objects WHERE tenant_id=p_tenant_id AND object_id=p_object_id;
 IF v_existing.object_id IS NULL THEN PERFORM core.fail_closed('not_found','object'); END IF;
 IF v_existing.type_key<>p_type_key OR v_existing.type_version<>p_type_version THEN PERFORM core.fail_closed('validation_failed','object type conflict'); END IF;
 IF v_existing.workspace_id IS DISTINCT FROM p_workspace_id THEN PERFORM core.fail_closed('validation_failed','object workspace conflict'); END IF;
END $$;
UPDATE core.component_versions SET version='000178__optional_database_modules_release',recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='4bf4dcf315ff5a51d856c51799d6763970be398f10215065a29c16bbadc5f730',recorded_at=clock_timestamp() WHERE component='openapi';
