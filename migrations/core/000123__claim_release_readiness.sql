-- Keep the database compatibility rows in step with the generated release
-- manifest so a fresh deployment can become ready after the queue migration.
UPDATE core.component_versions SET version='000123__claim_release_readiness',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='6decff17383957ee0abf4a3455a2ad4069803c45663ef01a8a0f0bf2e2b9780e',
  recorded_at=clock_timestamp() WHERE component='openapi';
