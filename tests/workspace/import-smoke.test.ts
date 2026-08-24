import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CORE_OWNER_ROLE, CORE_SCHEMA, DB_CORE_PACKAGE } from '@agentdb/db-core';
import {
  API_CORE_ROLE,
  RELEASE_MANIFEST,
  SERVICE_POOL_ROLES,
  createRuntimePools,
  COORDINATOR_QUEUE_ROLE,
  PLATFORM_RUNTIME_PACKAGE,
} from '@agentdb/platform-runtime';
import { QUEUE_BOUNDARY_PACKAGE, QUEUE_SCHEMA } from '@agentdb/queue-boundary';
import { API_RUNTIME_ROLES, API_SERVICE_KIND } from '@agentdb/api';
import { COORDINATOR_RUNTIME_ROLES, COORDINATOR_SERVICE_KIND } from '@agentdb/coordinator';

describe('compiled package import smoke', () => {
  it('loads workspace package identities', () => {
    expect(DB_CORE_PACKAGE).toBe('@agentdb/db-core');
    expect(CORE_SCHEMA).toBe('core');
    expect(CORE_OWNER_ROLE).toBe('agentdb_owner');
    expect(PLATFORM_RUNTIME_PACKAGE).toBe('@agentdb/platform-runtime');
    expect(API_CORE_ROLE).toBe('agentdb_api');
    expect(SERVICE_POOL_ROLES.api.queue).toBe('agentdb_queue_api');
    expect(createRuntimePools).toBeTypeOf('function');
    expect(RELEASE_MANIFEST.postgres.major).toBe(17);
    expect(COORDINATOR_QUEUE_ROLE).toBe('agentdb_queue_coordinator');
    expect(QUEUE_BOUNDARY_PACKAGE).toBe('@agentdb/queue-boundary');
    expect(QUEUE_SCHEMA).toBe('pgboss');
    expect(API_SERVICE_KIND).toBe('api');
    expect(API_RUNTIME_ROLES).toEqual(['agentdb_api', 'agentdb_queue_api']);
    expect(COORDINATOR_SERVICE_KIND).toBe('coordinator');
    expect(COORDINATOR_RUNTIME_ROLES).toEqual(['agentdb_coordinator', 'agentdb_queue_coordinator']);
    expect(pathToFileURL(import.meta.filename).protocol).toBe('file:');
  });
});
