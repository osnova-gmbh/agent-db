-- Additive signed invocation delivery; existing schema-194 workers remain compatible.
UPDATE core.component_versions SET version='6b44bba631efd29e8987bb91c31f3291fa9258043f77429110a912a80ef88911',recorded_at=clock_timestamp() WHERE component='openapi';
