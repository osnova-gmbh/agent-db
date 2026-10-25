import type { AgentDbId } from './ids.js';
import {
  SHA256,
  SLUG,
  asRecord,
  optionalString,
  rejectCallerIdentity,
  requireInteger,
  requireString,
} from './parse.js';

/** Existing slugs and canonical lowercase UUIDs are stable definition identities. */
export const DEFINITION_KEY =
  /^(?:[a-z][a-z0-9-]{1,62}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export interface CreatePublisherRequest {
  slug: string;
  displayName: string;
}

export interface CreateDefinitionRequest {
  publisherId: AgentDbId;
  stableKey: string;
  displayName: string;
}

export interface CreateVersionRequest {
  versionLabel: string;
  executableSha256: string;
  manifestSha256: string;
}

export interface CreateInstallationRequest {
  tenantId: AgentDbId;
  definitionId: AgentDbId;
  versionId: AgentDbId;
  agentPrincipalId: AgentDbId;
}

export interface CreatePoolRequest {
  definitionId: AgentDbId;
  versionId: AgentDbId;
  name: string;
}

export interface CreatePoolWorkerRequest {
  principalId: AgentDbId;
}

export interface CreateDeploymentRequest {
  tenantId: AgentDbId;
  installationId: AgentDbId;
  poolId: AgentDbId;
}

export function parseCreatePublisherRequest(value: unknown): CreatePublisherRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const slug = requireString(record, 'slug').toLowerCase();
  if (!SLUG.test(slug)) throw new Error('validation_failed');
  return { slug, displayName: requireString(record, 'displayName') };
}

export function parseCreateDefinitionRequest(value: unknown): CreateDefinitionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const stableKey = requireString(record, 'stableKey').toLowerCase();
  if (!DEFINITION_KEY.test(stableKey)) throw new Error('validation_failed');
  return {
    publisherId: requireString(record, 'publisherId'),
    stableKey,
    displayName: requireString(record, 'displayName'),
  };
}

export function parseCreateVersionRequest(value: unknown): CreateVersionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const executableSha256 = requireString(record, 'executableSha256').toLowerCase();
  const manifestSha256 = requireString(record, 'manifestSha256').toLowerCase();
  if (!SHA256.test(executableSha256) || !SHA256.test(manifestSha256)) {
    throw new Error('validation_failed');
  }
  return {
    versionLabel: requireString(record, 'versionLabel'),
    executableSha256,
    manifestSha256,
  };
}

export function parseCreateInstallationRequest(value: unknown): CreateInstallationRequest {
  const record = asRecord(value);
  return {
    tenantId: requireString(record, 'tenantId'),
    definitionId: requireString(record, 'definitionId'),
    versionId: requireString(record, 'versionId'),
    agentPrincipalId: requireString(record, 'agentPrincipalId'),
  };
}

export function parseCreatePoolRequest(value: unknown): CreatePoolRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const name = requireString(record, 'name').toLowerCase();
  if (!SLUG.test(name)) throw new Error('validation_failed');
  return {
    definitionId: requireString(record, 'definitionId'),
    versionId: requireString(record, 'versionId'),
    name,
  };
}

export function parseCreatePoolWorkerRequest(value: unknown): CreatePoolWorkerRequest {
  const record = asRecord(value);
  if ('tenantId' in record) throw new Error('tenant_scope_violation');
  return { principalId: requireString(record, 'principalId') };
}

export function parseCreateDeploymentRequest(value: unknown): CreateDeploymentRequest {
  const record = asRecord(value);
  return {
    tenantId: requireString(record, 'tenantId'),
    installationId: requireString(record, 'installationId'),
    poolId: requireString(record, 'poolId'),
  };
}

export function parseExpectedVersion(value: unknown): { expectedVersion: number } {
  return { expectedVersion: requireInteger(asRecord(value), 'expectedVersion') };
}

export function parseOptionalInstallation(value: unknown): string | undefined {
  return optionalString(asRecord(value), 'installationId');
}
