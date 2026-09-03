import { CORE_OWNER_ROLE, DB_CORE_PACKAGE } from '@agentdb/db-core';
import {
  API_CORE_ROLE,
  RELEASE_MANIFEST,
  SERVICE_POOL_ROLES,
  createProbeServer,
  createRuntimePools,
  parseProbePort,
} from '@agentdb/platform-runtime';
import { QUEUE_SCHEMA } from '@agentdb/queue-boundary';
import { createApi } from '@agentdb/api';
import { createCoordinator } from '@agentdb/coordinator';
import { composeMigrator } from '@agentdb/deployment';

if (DB_CORE_PACKAGE !== '@agentdb/db-core') throw new Error('db-core export');
if (CORE_OWNER_ROLE !== 'agentdb_owner') throw new Error('owner role');
if (API_CORE_ROLE !== 'agentdb_api') throw new Error('api role');
if (SERVICE_POOL_ROLES.api.queue !== 'agentdb_queue_api') throw new Error('pool roles');
if (typeof createRuntimePools !== 'function') throw new Error('pool factory');
if (typeof createProbeServer !== 'function') throw new Error('probe factory');
if (parseProbePort('8080', 'PORT') !== 8080) throw new Error('probe port parser');
if (RELEASE_MANIFEST.postgres.major !== 17) throw new Error('embedded release manifest');
if (QUEUE_SCHEMA !== 'pgboss') throw new Error('queue schema');
if (typeof createApi !== 'function') throw new Error('api factory');
if (typeof createCoordinator !== 'function') throw new Error('coordinator factory');
if (composeMigrator().state !== 'unconfigured') throw new Error('migrate composition');

console.log('compiled import smoke ok');
