-- Publish the coordinated schema/client surface after policy and wait changes.
UPDATE core.component_versions SET version='000209__universal_policy_release',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.11',
  recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
  SET version='e02f94a68ec98dfbac5040b8fb29c6b977fa77dcd133afdb17070a52df58b402',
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
