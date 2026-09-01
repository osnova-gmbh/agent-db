/**
 * Process infrastructure: config, secrets, dual pools, probes.
 * This package owns typed, role-scoped runtime connections. It must not own
 * the SQL corpus or export a merged database/queue pool factory.
 */
export {
  emitLifecycleEvent,
  formatLifecycleEvent,
  installProcessShutdown,
  runProcessShell,
  type LifecycleEvent,
  type ShutdownHandler,
} from './lifecycle.js';
export {
  SERVICE_POOL_ROLES,
  createRuntimePools,
  type DualPoolRoles,
  type PoolConstructor,
  type PoolHandle,
  type RuntimePools,
  type RuntimeRole,
  type RuntimeSchema,
} from './pools.js';
export { createProbeServer, parseProbePort, type ProbeServer } from './probes.js';
export { RELEASE_MANIFEST } from './release-manifest.js';
export { bootApiShell, bootCoordinatorShell } from './service-shells.js';
export {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
  assertNotDeploymentRole,
  type RuntimeServiceKind,
} from './roles.js';

export const PLATFORM_RUNTIME_PACKAGE = '@agentdb/platform-runtime' as const;
