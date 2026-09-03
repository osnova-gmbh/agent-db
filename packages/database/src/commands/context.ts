import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

export async function createContextItem(
  client: SqlClient,
  input: {
    authorityClass: string;
    provenance: string;
    classification: string;
    purpose?: string;
    slot?: string;
    content?: string;
    artifactId?: string;
    itemId?: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_context_item: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_context_item($1::uuid, $2, $3, $4, $5, $6, $7, $8::uuid, $9, $10)`,
    [
      input.itemId ?? randomUUID(),
      input.authorityClass,
      input.provenance,
      input.classification,
      input.purpose ?? null,
      input.slot ?? null,
      input.content ?? null,
      input.artifactId ?? null,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_context_item ?? {};
}

export async function createContextManifest(
  client: SqlClient,
  input: {
    caseId?: string;
    maxClassification: string;
    purpose?: string;
    budgetBytes?: number;
    budgetItems?: number;
    budgetTokens?: number;
    itemIds?: string[];
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_context_manifest: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_context_manifest($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::uuid[], $9, $10)`,
    [
      randomUUID(),
      input.caseId ?? null,
      input.maxClassification,
      input.purpose ?? null,
      input.budgetBytes ?? null,
      input.budgetItems ?? null,
      input.budgetTokens ?? null,
      input.itemIds ?? null,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_context_manifest ?? {};
}

export async function compileContextManifest(
  client: SqlClient,
  input: { manifestId: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_compile_context_manifest: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_compile_context_manifest($1::uuid, $2::uuid, $3, $4)`,
    [input.manifestId, randomUUID(), input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_compile_context_manifest ?? {};
}
