-- Follow-up 1: the message host's queue role reaches the core schema.
-- The v2 fold kept EXECUTE for agentdb_queue_api on the core.outbox_* and messaging entry
-- points but dropped its USAGE on the schema, so every call failed with
-- "permission denied for schema core". Released files stay unchanged (append-only).
SET LOCAL check_function_bodies = off;
GRANT USAGE ON SCHEMA core TO agentdb_queue_api;
