-- Publish the M5 six-surface compatibility ledger.

UPDATE core.component_versions
   SET version = '0.1.0',
       recorded_at = now()
 WHERE component IN ('product', 'api');

UPDATE core.component_versions
   SET version = '000064__m5_schema_version',
       recorded_at = now()
 WHERE component = 'schema';

UPDATE core.component_versions
   SET version = '12.27.0/37',
       recorded_at = now()
 WHERE component = 'queue';

UPDATE core.component_versions
   SET version = 'b5e9d1c310a53c7ecc891539a12c1e9581bc8d83d994ac538f18e3cb45c70b03',
       recorded_at = now()
 WHERE component = 'openapi';

UPDATE core.component_versions
   SET version = '1/0.1.0',
       recorded_at = now()
 WHERE component = 'sdk';
