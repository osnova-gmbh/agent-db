-- A retained cohort keeps its settings for run-pinned recovery, but only the
-- active installation may configure a tenant's current mailbox scan cadence.
-- This is a behavior-only fix: schema-194 wire contracts remain unchanged.
CREATE OR REPLACE FUNCTION core.module_mailbox_settings(p_tenant uuid,p_source text,p_namespace text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.agent_settings_versions; mapping jsonb; result jsonb;
BEGIN
 FOR v IN
  SELECT sv.*
    FROM core.agent_settings st
    JOIN core.agent_installations i
      ON i.tenant_id=st.tenant_id AND i.installation_id=st.installation_id
     AND i.status='active'
    JOIN core.agent_settings_versions sv
      ON sv.tenant_id=st.tenant_id AND sv.settings_version_id=st.settings_version_id
   WHERE st.tenant_id=p_tenant
 LOOP
  mapping:=core.module_mailbox_mapping(v);
  IF mapping->>'source'=p_source AND mapping->>'namespace'=p_namespace THEN
   IF result IS NOT NULL THEN PERFORM core.fail_closed('validation_failed','ambiguous mailbox settings'); END IF;
   result:=mapping||jsonb_build_object('installationId',v.installation_id,'settingsVersionId',v.settings_version_id);
  END IF;
 END LOOP;
 RETURN result;
END $$;

-- Keep component_versions.schema at 000194: the installed API, SDK and worker
-- cohort exchange the same schema-194 contract after this SQL-only repair.
