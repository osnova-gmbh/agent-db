-- Register the additive public error envelope without changing the schema ABI.
UPDATE core.component_versions
SET version='7c1efbd9c2f275e985ee9f4fa2643dda353ec57961c4e6e65b9cb2315ca4e929', recorded_at=clock_timestamp()
WHERE component='openapi';
