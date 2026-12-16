-- Publish the OpenAPI digest of the unified API without changing claim surfaces.
UPDATE core.component_versions
SET version = '4427075b4b8247b0d49ce66937d6d143a0f3f0140892dec87e89448f104aacbb',
    recorded_at = clock_timestamp()
WHERE component = 'openapi';
