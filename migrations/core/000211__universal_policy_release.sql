-- Publish the coordinated schema/client surface after policy and wait changes.
UPDATE core.component_versions SET version='000211__universal_policy_release',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.11',
  recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
  SET version='9b22d950ec81cd7c46b5eed70c1d23ac4a405d031b8a4084fed1bc0d913b1d6b',
      recorded_at=clock_timestamp() WHERE component='openapi';

CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.11',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
