-- Keep request authentication independent from concurrent expired-context cleanup.
CREATE INDEX request_contexts_established_at_idx
  ON core.request_contexts (established_at, backend_pid, xact_id);

