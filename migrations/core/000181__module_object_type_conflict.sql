CREATE OR REPLACE FUNCTION core.module_object_create(ctx jsonb,p_type text,p_version integer,p_natural text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE id uuid; key_version integer; canonical_type text; canonical_version integer; c core.module_exports;
BEGIN
 SELECT * INTO c FROM core.module_exports WHERE module_key=ctx->>'moduleKey' AND version=ctx->>'moduleVersion' AND export_key=ctx->>'exportKey' AND kind='command';
 IF c.export_key IS NULL OR p_natural IS NULL OR length(p_natural) NOT BETWEEN 1 AND 512 OR NOT EXISTS(SELECT 1 FROM core.module_resources WHERE module_key=c.module_key AND version=c.version AND registration->>'objectType'=p_type AND (registration->>'objectTypeVersion')::integer=p_version) THEN PERFORM core.fail_closed('validation_failed','module object'); END IF;
 PERFORM core.require_module_context(ctx,c.module_key,c.registration->>'capability',ARRAY(SELECT jsonb_array_elements_text(c.registration->'callerKinds')));
 PERFORM pg_advisory_xact_lock(hashtextextended(ctx->>'tenantId'||p_type||p_natural,169));
 SELECT k.object_id,k.object_type_version,o.type_key,o.type_version INTO id,key_version,canonical_type,canonical_version
  FROM core.module_object_keys k LEFT JOIN core.objects o ON o.tenant_id=k.tenant_id AND o.object_id=k.object_id
  WHERE k.tenant_id=(ctx->>'tenantId')::uuid AND k.object_type=p_type AND k.natural_key=p_natural;
 IF FOUND THEN
  IF key_version IS DISTINCT FROM p_version OR canonical_type IS DISTINCT FROM p_type OR canonical_version IS DISTINCT FROM p_version
   THEN PERFORM core.fail_closed('version_conflict','module object natural key'); END IF;
  RETURN id;
 END IF;
 id:=gen_random_uuid();
 INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES((ctx->>'tenantId')::uuid,id,p_type,p_version);
 INSERT INTO core.module_object_keys VALUES((ctx->>'tenantId')::uuid,p_type,p_version,p_natural,id);
 RETURN id;
END $$;
ALTER FUNCTION core.module_object_create(jsonb,text,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_object_create(jsonb,text,integer,text) FROM PUBLIC,agentdb_api,agentdb_coordinator;
GRANT EXECUTE ON FUNCTION core.module_object_create(jsonb,text,integer,text) TO agentdb_api;
CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.1',
  'claimPayloadVersion',1);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
UPDATE core.component_versions SET version='000181__module_object_type_conflict',recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='c849f8dae9d191a2127e313dd5ed817e6a10dde50d25421544a1c543cae78f60',recorded_at=clock_timestamp() WHERE component='openapi';
UPDATE core.component_versions SET version='1/0.1.1',recorded_at=clock_timestamp() WHERE component='sdk';
