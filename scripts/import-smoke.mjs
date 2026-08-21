import { CORE_OWNER_ROLE, DB_CORE_PACKAGE } from '@agentdb/db-core';
import { API_CORE_ROLE } from '@agentdb/platform-runtime';
import { QUEUE_SCHEMA } from '@agentdb/queue-boundary';
import { API_SERVICE_KIND } from '@agentdb/api';
import { COORDINATOR_SERVICE_KIND } from '@agentdb/coordinator';

if (DB_CORE_PACKAGE !== '@agentdb/db-core') throw new Error('db-core export');
if (CORE_OWNER_ROLE !== 'agentdb_owner') throw new Error('owner role');
if (API_CORE_ROLE !== 'agentdb_api') throw new Error('api role');
if (QUEUE_SCHEMA !== 'pgboss') throw new Error('queue schema');
if (API_SERVICE_KIND !== 'api') throw new Error('api kind');
if (COORDINATOR_SERVICE_KIND !== 'coordinator') throw new Error('coordinator kind');

console.log('compiled import smoke ok');
