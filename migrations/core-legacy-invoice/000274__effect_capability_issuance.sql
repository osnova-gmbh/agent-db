-- Extend administration only to scope families enforced by existing effects.
-- Preserve core/module validation and the published invocation claim contract.
ALTER FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb)
 RENAME TO validate_invocation_grant_scope;

CREATE FUNCTION core.validate_grant_scope(p_tenant uuid,p_principal uuid,p_capability text,p_scope jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE object_type text; resource uuid; field text; stamp timestamptz;
BEGIN
 IF p_scope IS NULL OR jsonb_typeof(p_scope)<>'object' OR p_capability IS NULL THEN
  PERFORM core.fail_closed('validation_failed','capability or supported scope'); END IF;
 IF p_scope ? 'installationId' THEN
  IF p_capability NOT IN ('agent.settings.read','agent.settings.write')
   OR jsonb_typeof(p_scope->'installationId') IS DISTINCT FROM 'string'
   OR p_scope->>'installationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR p_scope<>jsonb_build_object('installationId',p_scope->>'installationId') THEN
   PERFORM core.fail_closed('validation_failed','installation settings scope'); END IF;
  resource:=(p_scope->>'installationId')::uuid;
  PERFORM 1 FROM core.agent_installations WHERE tenant_id=p_tenant
   AND installation_id=resource AND status='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','settings installation'); END IF;
  RETURN;
 END IF;
 IF NOT (p_scope ? 'objectId') THEN
  PERFORM core.validate_invocation_grant_scope(p_tenant,p_principal,p_capability,p_scope);
  RETURN;
 END IF;
 IF p_capability NOT IN ('object.read','object.events.read')
  OR jsonb_typeof(p_scope->'objectId') IS DISTINCT FROM 'string'
  OR p_scope->>'objectId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_scope) k
   WHERE k NOT IN ('objectId','purpose','maxClassification','validFrom','validUntil'))
  OR (p_scope ? 'purpose' AND (jsonb_typeof(p_scope->'purpose') IS DISTINCT FROM 'string'
   OR p_scope->>'purpose' !~ '^[a-z][a-z0-9._:-]{0,127}$'))
  OR (p_scope ? 'maxClassification' AND (jsonb_typeof(p_scope->'maxClassification') IS DISTINCT FROM 'string'
   OR p_scope->>'maxClassification' NOT IN ('public','internal','confidential','restricted'))) THEN
  PERFORM core.fail_closed('validation_failed','object effect scope'); END IF;
 FOREACH field IN ARRAY ARRAY['validFrom','validUntil'] LOOP
  IF p_scope ? field THEN
   IF jsonb_typeof(p_scope->field) IS DISTINCT FROM 'string'
    OR p_scope->>field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
    OR NOT pg_input_is_valid(p_scope->>field,'timestamptz') THEN
    PERFORM core.fail_closed('validation_failed','canonical UTC object validity'); END IF;
   stamp:=(p_scope->>field)::timestamptz;
   IF to_char(stamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>p_scope->>field THEN
    PERFORM core.fail_closed('validation_failed','canonical UTC object validity'); END IF;
  END IF;
 END LOOP;
 IF p_scope ? 'validFrom' AND p_scope ? 'validUntil'
  AND (p_scope->>'validFrom')::timestamptz >= (p_scope->>'validUntil')::timestamptz THEN
  PERFORM core.fail_closed('validation_failed','object validity interval'); END IF;
 resource:=(p_scope->>'objectId')::uuid;
 SELECT type_key INTO object_type FROM core.objects
  WHERE tenant_id=p_tenant AND object_id=resource FOR SHARE;
 IF NOT FOUND THEN PERFORM core.fail_closed('not_found','effect object'); END IF;
 -- Case/task participants and run/execution access have separate contracts.
 IF object_type NOT IN ('artifact','context_item','context_manifest') THEN
  PERFORM core.fail_closed('validation_failed','unsupported object effect type'); END IF;
 IF (object_type='artifact' AND NOT EXISTS(SELECT 1 FROM core.artifacts
    WHERE tenant_id=p_tenant AND artifact_id=resource))
  OR (object_type='context_item' AND NOT EXISTS(SELECT 1 FROM core.context_items
    WHERE tenant_id=p_tenant AND item_id=resource))
  OR (object_type='context_manifest' AND NOT EXISTS(SELECT 1 FROM core.context_manifests
    WHERE tenant_id=p_tenant AND manifest_id=resource)) THEN
  PERFORM core.fail_closed('not_found','typed effect object'); END IF;
END;
$$;
ALTER FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_grant_scope(uuid,uuid,text,jsonb) FROM PUBLIC;

-- Physical migration receipt is independent of retained worker wire schema 211.
UPDATE core.component_versions
 SET version='1ce43beb0f3bc30736b5f59b955beaffbc46774d2d30d25e84d17e9bc264ade8',
 recorded_at=clock_timestamp() WHERE component='openapi';
