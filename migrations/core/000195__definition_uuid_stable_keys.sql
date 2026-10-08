-- Permit canonical UUID stable keys for new definitions while retaining existing
-- slug identities. Neither definition IDs nor previously published keys change.
ALTER TABLE core.agent_definitions
  DROP CONSTRAINT agent_definitions_key_check;

ALTER TABLE core.agent_definitions
  ADD CONSTRAINT agent_definitions_key_check
  CHECK (
    stable_key = lower(btrim(stable_key))
    AND (
      stable_key ~ '^[a-z][a-z0-9-]{1,62}$'
      OR stable_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  );

UPDATE core.component_versions
  SET version = '000195__definition_uuid_stable_keys', recorded_at = clock_timestamp()
  WHERE component = 'schema';
UPDATE core.component_versions
  SET version = 'e9fe7a9efa7191b5fd40dcce8bdae24ff41aedad0038082a8c9d8bfd4b0484cb',
      recorded_at = clock_timestamp()
  WHERE component = 'openapi';
