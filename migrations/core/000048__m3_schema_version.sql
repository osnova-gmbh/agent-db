-- Advertise the M3 schema identity on the six-surface compatibility ledger.

UPDATE core.component_versions
   SET version = '000048__m3_schema_version',
       recorded_at = now()
 WHERE component = 'schema';
