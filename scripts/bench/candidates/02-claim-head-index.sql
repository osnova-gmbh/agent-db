-- Candidate: an index whose order is the claim's ORDER BY within one tenant, so the
-- FOR UPDATE SKIP LOCKED pick reads the head of the ready set instead of sorting it.
CREATE INDEX queue_ready_head_idx ON core.queue (tenant_id, priority DESC, available_at)
  INCLUDE (definition_id, installation_id) WHERE state = 'ready';
