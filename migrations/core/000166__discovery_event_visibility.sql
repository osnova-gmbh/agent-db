-- Discovery evidence uses the existing authorized timeline, not a raw event read.
ALTER FUNCTION core.object_event_visible(uuid,text,text)
  RENAME TO object_event_visible_before_discovery;
CREATE FUNCTION core.object_event_visible(p_object_id uuid,p_event_classification text,
  p_purpose text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id(); v_actor uuid:=core.current_principal_id(); v_type text;
BEGIN
  SELECT type_key INTO v_type FROM core.objects WHERE tenant_id=v_tenant AND object_id=p_object_id;
  IF v_type IN ('discovery_checkpoint','mailbox_source') AND EXISTS(
    SELECT 1 FROM core.memberships m JOIN core.principals p ON p.principal_id=m.principal_id
    JOIN core.tenants t ON t.tenant_id=m.tenant_id
    WHERE m.tenant_id=v_tenant AND m.principal_id=v_actor AND m.revoked_at IS NULL
      AND m.valid_from<=core.now() AND (m.valid_until IS NULL OR m.valid_until>core.now())
      AND p.status='active' AND t.lifecycle='active'
      AND (m.role_name='tenant_admin' OR (
        EXISTS(SELECT 1 FROM core.capability_grants g WHERE g.tenant_id=v_tenant
          AND g.principal_id=v_actor AND g.capability='discovery.scan' AND g.revoked_at IS NULL)
        AND (v_type='discovery_checkpoint' OR EXISTS(SELECT 1 FROM core.mailbox_queue_sources s
          WHERE s.tenant_id=v_tenant AND s.source_id=p_object_id AND s.scanner_principal_id=v_actor AND s.active)))))
    AND core.classification_rank(p_event_classification)<=core.classification_rank(core.timeline_classification_ceiling()) THEN
    RETURN true;
  END IF;
  RETURN core.object_event_visible_before_discovery(p_object_id,p_event_classification,p_purpose);
END; $$;
ALTER FUNCTION core.object_event_visible(uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.object_event_visible(uuid,text,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
