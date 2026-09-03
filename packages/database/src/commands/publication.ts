import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function createPublisher(
  client: SqlClient,
  input: {
    slug: string;
    displayName: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_publisher: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_publisher($1::uuid, $2, $3, $4, $5)`,
    [randomUUID(), input.slug, input.displayName, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_create_publisher ?? {};
}

export async function createDefinition(
  client: SqlClient,
  input: {
    publisherId: string;
    stableKey: string;
    displayName: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_agent_definition: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_agent_definition($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [
      randomUUID(),
      input.publisherId,
      input.stableKey,
      input.displayName,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_agent_definition ?? {};
}

export async function createVersion(
  client: SqlClient,
  input: {
    definitionId: string;
    versionLabel: string;
    executableSha256: string;
    manifestSha256: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_agent_version: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_agent_version($1::uuid, $2::uuid, $3, $4, $5, $6, $7)`,
    [
      randomUUID(),
      input.definitionId,
      input.versionLabel,
      input.executableSha256,
      input.manifestSha256,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_agent_version ?? {};
}

export async function createInstallation(
  client: SqlClient,
  input: {
    tenantId: string;
    definitionId: string;
    versionId: string;
    agentPrincipalId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_installation: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_installation($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7)`,
    [
      randomUUID(),
      input.tenantId,
      input.definitionId,
      input.versionId,
      input.agentPrincipalId,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_installation ?? {};
}

export async function createPool(
  client: SqlClient,
  input: {
    definitionId: string;
    versionId: string;
    name: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_pool: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_pool($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)`,
    [
      randomUUID(),
      input.definitionId,
      input.versionId,
      input.name,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_pool ?? {};
}

export async function createPoolWorker(
  client: SqlClient,
  input: {
    poolId: string;
    principalId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_pool_worker: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_pool_worker($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
    [randomUUID(), input.poolId, input.principalId, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_create_pool_worker ?? {};
}

export async function createDeployment(
  client: SqlClient,
  input: {
    tenantId: string;
    installationId: string;
    poolId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_deployment: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_deployment($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6)`,
    [
      randomUUID(),
      input.tenantId,
      input.installationId,
      input.poolId,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_deployment ?? {};
}
