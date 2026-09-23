-- The claim release must report the installed schema, including the pg-boss
-- delivery migrations. 000114 captured its then-current version as a literal.
UPDATE core.component_versions SET version='000122__claim_release_schema_head',
  recorded_at=clock_timestamp() WHERE component='schema';

CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_build_object(
    'productVersion','0.1.0',
    'apiVersion','0.1.0',
    'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
    'queueSurface','12.27.0/37',
    'sdkSurface','1/0.1.0',
    'claimPayloadVersion',1);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
