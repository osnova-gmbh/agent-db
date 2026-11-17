-- Publish the OpenAPI digest of the unified API without changing claim surfaces.
UPDATE core.component_versions
SET version = '1278906a7c46b915c4a3cc782e1e63403a546c6c76724147c47dd511845392df',
    recorded_at = clock_timestamp()
WHERE component = 'openapi';
