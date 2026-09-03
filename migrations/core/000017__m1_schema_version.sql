-- Advertise the M1 schema identity on the six-surface compatibility ledger.

UPDATE core.component_versions
   SET version = '000017__m1_schema_version',
       recorded_at = now()
 WHERE component = 'schema';
