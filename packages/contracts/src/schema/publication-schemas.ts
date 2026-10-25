import {
  AGENTDB_ID,
  NON_EMPTY_STRING,
  SHA256_SCHEMA,
  SLUG_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import type { ContractSchemaRegistry } from './types.js';
import { responseObject, strictRequest } from './types.js';
import { DEFINITION_KEY } from '../publication.js';

const DEFINITION_KEY_SCHEMA = {
  type: 'string',
  pattern: DEFINITION_KEY.source,
  minLength: 2,
  maxLength: 63,
};

export const PUBLICATION_SCHEMAS: ContractSchemaRegistry = {
  CreatePublisherRequest: strictRequest(
    {
      slug: SLUG_SCHEMA,
      displayName: NON_EMPTY_STRING(256),
    },
    ['slug', 'displayName'],
  ),
  CreateDefinitionRequest: strictRequest(
    {
      publisherId: AGENTDB_ID,
      stableKey: DEFINITION_KEY_SCHEMA,
      displayName: NON_EMPTY_STRING(256),
    },
    ['publisherId', 'stableKey', 'displayName'],
  ),
  CreateVersionRequest: strictRequest(
    {
      versionLabel: NON_EMPTY_STRING(64),
      executableSha256: SHA256_SCHEMA,
      manifestSha256: SHA256_SCHEMA,
    },
    ['versionLabel', 'executableSha256', 'manifestSha256'],
  ),
  CreateInstallationRequest: strictRequest(
    {
      tenantId: AGENTDB_ID,
      definitionId: AGENTDB_ID,
      versionId: AGENTDB_ID,
      agentPrincipalId: AGENTDB_ID,
    },
    ['tenantId', 'definitionId', 'versionId', 'agentPrincipalId'],
  ),
  CreatePoolRequest: strictRequest(
    {
      definitionId: AGENTDB_ID,
      versionId: AGENTDB_ID,
      name: SLUG_SCHEMA,
    },
    ['definitionId', 'versionId', 'name'],
  ),
  CreatePoolWorkerRequest: strictRequest({ principalId: AGENTDB_ID }, ['principalId']),
  CreateDeploymentRequest: strictRequest(
    {
      tenantId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      poolId: AGENTDB_ID,
    },
    ['tenantId', 'installationId', 'poolId'],
  ),
  PublisherResource: responseObject(
    {
      publisherId: AGENTDB_ID,
      slug: SLUG_SCHEMA,
      displayName: NON_EMPTY_STRING(256),
      status: { type: 'string', enum: ['active', 'inactive'] },
      version: VERSION_INT,
    },
    ['publisherId', 'slug', 'displayName', 'status', 'version'],
  ),
  DefinitionResource: responseObject(
    {
      definitionId: AGENTDB_ID,
      publisherId: AGENTDB_ID,
      stableKey: DEFINITION_KEY_SCHEMA,
      displayName: NON_EMPTY_STRING(256),
      status: { type: 'string', enum: ['active', 'inactive'] },
      version: VERSION_INT,
    },
    ['definitionId', 'publisherId', 'stableKey', 'displayName', 'status', 'version'],
  ),
  VersionResource: responseObject(
    {
      versionId: AGENTDB_ID,
      definitionId: AGENTDB_ID,
      versionLabel: NON_EMPTY_STRING(64),
      executableSha256: SHA256_SCHEMA,
      manifestSha256: SHA256_SCHEMA,
      status: { type: 'string', enum: ['published', 'retired'] },
    },
    ['versionId', 'definitionId', 'versionLabel', 'executableSha256', 'manifestSha256', 'status'],
  ),
  InstallationResource: responseObject(
    {
      installationId: AGENTDB_ID,
      definitionId: AGENTDB_ID,
      versionId: AGENTDB_ID,
      status: { type: 'string', enum: ['active', 'inactive'] },
      version: VERSION_INT,
    },
    ['installationId', 'definitionId', 'versionId', 'status', 'version'],
  ),
  PoolResource: responseObject(
    {
      poolId: AGENTDB_ID,
      definitionId: AGENTDB_ID,
      versionId: AGENTDB_ID,
      name: SLUG_SCHEMA,
      status: { type: 'string', enum: ['active', 'inactive'] },
      version: VERSION_INT,
    },
    ['poolId', 'definitionId', 'versionId', 'name', 'status', 'version'],
  ),
  PoolWorkerResource: responseObject(
    {
      workerId: AGENTDB_ID,
      poolId: AGENTDB_ID,
      principalId: AGENTDB_ID,
      status: { type: 'string', enum: ['active', 'inactive'] },
    },
    ['workerId', 'poolId', 'principalId', 'status'],
  ),
  DeploymentResource: responseObject(
    {
      deploymentId: AGENTDB_ID,
      installationId: AGENTDB_ID,
      poolId: AGENTDB_ID,
      status: { type: 'string', enum: ['active', 'inactive'] },
      version: VERSION_INT,
    },
    ['deploymentId', 'installationId', 'poolId', 'status', 'version'],
  ),
};
