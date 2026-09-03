/**
 * Transport-only pg-boss anti-corruption layer.
 * Exports installation metadata and ownership checks, not product work state.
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
  'query',
] as const;

export const PG_BOSS_PACKAGE_VERSION = '12.27.0' as const;
export const PG_BOSS_SCHEMA_VERSION = 37 as const;

export const PUBLIC_QUEUE_EXPORTS = [
  'QUEUE_BOUNDARY_PACKAGE',
  'QUEUE_SCHEMA',
  'QUEUE_OWNER_ROLE',
  'QUEUE_MIGRATOR_ROLE',
  'FORBIDDEN_QUEUE_EXPORTS',
  'PG_BOSS_PACKAGE_VERSION',
  'PG_BOSS_SCHEMA_VERSION',
  'PUBLIC_QUEUE_EXPORTS',
  'assertTransportOnlyExports',
] as const;

export function assertTransportOnlyExports(names: readonly string[]): void {
  const forbidden = new Set<string>(FORBIDDEN_QUEUE_EXPORTS);
  const leaks = names.filter((name) => forbidden.has(name));
  if (leaks.length > 0) {
    throw new Error(`queue-boundary must not export semantic methods: ${leaks.join(', ')}`);
  }
}
