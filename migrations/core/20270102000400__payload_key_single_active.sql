-- A principal holds at most one active payload-signing key. registerPayloadKey revokes the old
-- key and inserts the new one in one statement, but two concurrent registrations for the same
-- principal each see no committed row of the other and could both insert. Revoke any such
-- surplus (the newest key stays active), then let the database enforce the rule.
UPDATE core.principal_identities k
   SET revoked_at = clock_timestamp()
 WHERE k.issuer = 'urn:agentdb:payload-key'
   AND k.revoked_at IS NULL
   AND EXISTS (
     SELECT 1 FROM core.principal_identities newer
      WHERE newer.principal_id = k.principal_id
        AND newer.issuer = k.issuer
        AND newer.revoked_at IS NULL
        AND (newer.created_at, newer.identity_id) > (k.created_at, k.identity_id));
CREATE UNIQUE INDEX principal_identities_one_active_payload_key
  ON core.principal_identities (principal_id)
  WHERE issuer = 'urn:agentdb:payload-key' AND revoked_at IS NULL;
