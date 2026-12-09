-- Publish the required recipient selector and pagination parameters for messaging reads.
UPDATE core.component_versions
  SET version='1744a280f607da8424eac4e0aa62f2585f3dccaf8c4a647c5099b2437d08c12a',
      recorded_at=clock_timestamp() WHERE component='openapi';
