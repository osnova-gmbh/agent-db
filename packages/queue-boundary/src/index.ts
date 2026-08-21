/**
 * Transport-only pg-boss anti-corruption layer.
 * Slice A may later export lifecycle, health, version, and ownership checks.
 * It must not export send/fetch/complete/work/dispatch/attempt APIs.
 */
export const QUEUE_BOUNDARY_PACKAGE = '@agentdb/queue-boundary' as const;

export const QUEUE_SCHEMA = 'pgboss' as const;
export const QUEUE_OWNER_ROLE = 'agentdb_queue_owner' as const;
export const QUEUE_MIGRATOR_ROLE = 'agentdb_queue_migrator' as const;

export const FORBIDDEN_QUEUE_EXPORTS = [
  'send',
  'fetch',
  'complete',
  'work',
  'dispatch',
  'attempt',
] as const;
