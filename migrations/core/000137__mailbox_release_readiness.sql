-- Keep strict HTTP/claim compatibility at the same head as the action review
-- and mailbox queue contracts in this candidate integration branch.
UPDATE core.component_versions
  SET version='000137__mailbox_release_readiness', recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='f466367cb2bf6c68388f8fb32602a208fb252129a0b26683d4d799feace6b9f9',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
