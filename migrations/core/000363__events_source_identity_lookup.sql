-- Source identity replay checks must include historical events whose
-- append_fingerprint predates attributed append semantics. The narrower
-- events_source_identity_attributed_uidx cannot serve that lookup.
CREATE INDEX IF NOT EXISTS events_source_identity_lookup_idx
  ON core.events (
    COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid),
    source_identity
  )
  WHERE source_identity IS NOT NULL;
