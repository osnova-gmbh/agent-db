import {
  AGENTDB_ID,
  MEMBERSHIP_ROLE,
  NON_EMPTY_STRING,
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
