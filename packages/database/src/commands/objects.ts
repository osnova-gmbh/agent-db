import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function createObject(
  client: SqlClient,
  input: {
    typeKey: string;
    workspaceId: string;
    idempotencyKey: string;
    requestHash: Buffer;
    objectId?: string;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_object: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_object($1::uuid, $2, $3::uuid, $4, $5)`,
    [
      input.objectId ?? randomUUID(),
      input.typeKey,
      input.workspaceId,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_object ?? {};
}

export async function relateObjects(
  client: SqlClient,
  input: {
    fromObjectId: string;
    toObjectId: string;
    relationshipType: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_relate_objects: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_relate_objects($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)`,
    [
      randomUUID(),
      input.fromObjectId,
      input.toObjectId,
      input.relationshipType,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_relate_objects ?? {};
}

export async function correctAttribution(
  client: SqlClient,
  input: {
    eventId: string;
    objectId: string;
    roleName: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_correct_attribution: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_correct_attribution($1::uuid, $2::uuid, $3, $4, $5)`,
    [input.eventId, input.objectId, input.roleName, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_correct_attribution ?? {};
}
