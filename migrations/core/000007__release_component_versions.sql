-- Seed the exact six compatibility surfaces advertised by the release manifest.
-- A later release changes these values through a new forward-only migration.

INSERT INTO core.component_versions (component, version, metadata)
VALUES
  ('product', '0.0.0', '{}'::jsonb),
  ('schema', '000007__release_component_versions', '{}'::jsonb),
  ('api', '0.0.0', '{}'::jsonb),
  ('queue', '12.27.0/37', '{}'::jsonb),
  ('openapi', '0.0.0', '{}'::jsonb),
  ('sdk', '0.0.0', '{}'::jsonb)
ON CONFLICT (component) DO UPDATE
SET version = EXCLUDED.version,
    metadata = EXCLUDED.metadata,
    recorded_at = now();
