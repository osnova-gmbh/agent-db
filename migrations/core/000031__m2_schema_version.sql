-- Advertise the M2 schema identity on the six-surface compatibility ledger.

UPDATE core.component_versions
   SET version = '000031__m2_schema_version',
       recorded_at = now()
 WHERE component = 'schema';
