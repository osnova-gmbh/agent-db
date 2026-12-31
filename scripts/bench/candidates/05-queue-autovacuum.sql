-- Candidate: vacuum the claim-path tables by row count instead of table fraction. A FIFO
-- queue leaves every consumed row's dead index entry at the head of the ready index, which
-- each claim walks until vacuum removes it; cost-delay 0 keeps vacuum ahead of the claim rate.
ALTER TABLE core.queue SET (autovacuum_vacuum_scale_factor = 0, autovacuum_vacuum_threshold = 2000,
  autovacuum_vacuum_cost_delay = 0, autovacuum_analyze_scale_factor = 0.02);
ALTER TABLE core.work_attempts SET (autovacuum_vacuum_scale_factor = 0, autovacuum_vacuum_threshold = 2000,
  autovacuum_vacuum_cost_delay = 0);
ALTER TABLE core.runs SET (autovacuum_vacuum_scale_factor = 0, autovacuum_vacuum_threshold = 2000,
  autovacuum_vacuum_cost_delay = 0);
ALTER TABLE core.idempotency_records SET (autovacuum_vacuum_scale_factor = 0, autovacuum_vacuum_threshold = 5000,
  autovacuum_vacuum_cost_delay = 0);
