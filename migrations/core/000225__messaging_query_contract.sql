-- Publish the required recipient selector and pagination parameters for messaging reads.
UPDATE core.component_versions
  SET version='b28d4ea3aa9b1be349ee2b2ecf908d52f11c8f1d26b1c2bfe22f8f56c247ccff',
      recorded_at=clock_timestamp() WHERE component='openapi';
