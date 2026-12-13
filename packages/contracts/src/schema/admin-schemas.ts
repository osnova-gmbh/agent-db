import {
  AGENTDB_ID,
  ISO_TIMESTAMP,
  MEMBERSHIP_ROLE,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  PRINCIPAL_KIND,
  SLUG_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import type { ContractSchemaRegistry } from './types.js';
import { responseObject, strictRequest } from './types.js';

export const ADMIN_SCHEMAS: ContractSchemaRegistry = {
  CreateTenantRequest: strictRequest(
    {
      slug: SLUG_SCHEMA,
      displayName: NON_EMPTY_STRING(256),
    },
    ['slug', 'displayName'],
  ),
  ActivateTenantRequest: strictRequest({ expectedVersion: VERSION_INT }, ['expectedVersion']),
  ResolvePrincipalRequest: strictRequest(
    {
      issuer: { type: 'string', minLength: 1, maxLength: 512 },
      subject: NON_EMPTY_STRING(256),
      kind: PRINCIPAL_KIND,
      displayName: NON_EMPTY_STRING(256),
    },
    ['issuer', 'subject', 'kind', 'displayName'],
  ),
  CreateMembershipRequest: strictRequest(
    {
      principalId: AGENTDB_ID,
      role: MEMBERSHIP_ROLE,
      workspaceId: AGENTDB_ID,
      tenantId: AGENTDB_ID,
    },
    ['principalId', 'role'],
  ),
  TenantResource: responseObject(
    {
      tenantId: AGENTDB_ID,
      workspaceId: AGENTDB_ID,
      slug: SLUG_SCHEMA,
      displayName: NON_EMPTY_STRING(256),
      lifecycle: {
        type: 'string',
        enum: ['provisioning', 'active', 'suspended', 'archived'],
      },
      version: VERSION_INT,
    },
    ['tenantId', 'lifecycle', 'version'],
  ),
  /** Tenant purge request (202) and status read; `receipt` is the signed ML-DSA-65 receipt once done. */
  TenantPurgeResource: responseObject(
    {
      tenantId: AGENTDB_ID,
      lifecycle: {
        type: 'string',
        enum: ['provisioning', 'active', 'suspended', 'archived', 'deleting', 'deleted'],
      },
      version: VERSION_INT,
      purge: responseObject(
        {
          phase: { type: 'string', enum: ['queue', 'rows', 'objects', 'finishing', 'done'] },
          requestedAt: ISO_TIMESTAMP,
          requestedBy: AGENTDB_ID,
          rowCounts: { type: 'object', additionalProperties: NON_NEGATIVE_INT, maxProperties: 256 },
          jobCount: NON_NEGATIVE_INT,
          objectCount: NON_NEGATIVE_INT,
          finishedAt: { oneOf: [ISO_TIMESTAMP, { enum: [null] }] },
          receipt: {
            oneOf: [
              { type: 'object', additionalProperties: true, maxProperties: 64 },
              { enum: [null] },
            ],
          },
        },
        ['phase', 'requestedAt'],
      ),
    },
    ['tenantId', 'lifecycle', 'purge'],
  ),
  PrincipalResource: responseObject(
    {
      principalId: AGENTDB_ID,
      created: { type: 'boolean' },
    },
    ['principalId', 'created'],
  ),
  MembershipResource: responseObject(
    {
      membershipId: AGENTDB_ID,
      principalId: AGENTDB_ID,
      role: { type: 'string', enum: ['tenant_admin', 'member', 'viewer'] },
      version: VERSION_INT,
    },
    ['membershipId', 'principalId', 'role', 'version'],
  ),
};
