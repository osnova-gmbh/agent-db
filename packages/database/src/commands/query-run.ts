import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
import { type TimelineQuery } from './event-timelines.js';

export async function acceptQuery(
  client: SqlClient,
  input: {
    installationId?: string;
    caseId?: string;
    taskId?: string;
    inputSha256?: string;
    inputText?: string;
    inputAttachments?: unknown[];
    modelSpend?: { currency: string; maxCost: string };
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_accept_query: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_accept_query($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7::uuid, $8, $9, $10::uuid, $11::uuid, $12::jsonb, $13::jsonb)`,
    [
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
      input.inputSha256 ?? null,
      input.inputText ?? null,
      input.installationId ?? null,
      input.idempotencyKey,
      input.requestHash,
      input.caseId ?? null,
      input.taskId ?? null,
      JSON.stringify(input.inputAttachments ?? []),
      input.modelSpend ? JSON.stringify(input.modelSpend) : null,
    ],
  );
  return row?.cmd_accept_query ?? {};
}

// The query input artifact identifies its submitter. Do not expose another
// member's work, even inside the same tenant.
export async function getRun(client: SqlClient, runId: string): Promise<Record<string, unknown>> {
  const row = await queryOne(
    client,
    `SELECT r.run_id AS "runId",r.lifecycle,r.version::int AS version,
    r.installation_id AS "installationId",r.version_id AS "versionId"
    FROM core.runs r JOIN core.artifacts a USING(tenant_id,run_id)
    WHERE r.tenant_id=core.current_tenant_id() AND core.current_scope()='tenant'
      AND r.run_id=$1::uuid AND a.artifact_id=(r.input->>'artifactId')::uuid
      AND a.created_by_principal_id=core.current_principal_id()`,
    [runId],
  );
  if (!row) throw new CommandError('not_found', 'run');
  return row;
}

export async function getRunEvents(
  client: SqlClient,
  runId: string,
  query?: TimelineQuery,
): Promise<Record<string, unknown>> {
  await getRun(client, runId);
  const limit = query?.limit ?? 64;
  const cursor = query?.after ?? '0';
  if (!/^[0-9]{1,18}$/.test(cursor)) throw new CommandError('validation_failed', 'cursor');
  const { rows } = await client.query(
    `SELECT event_id AS "eventId", event_type AS "typeKey",
   occurred_at AS "occurredAt", seq::text AS position, encode(payload_sha256,'hex') AS digest,
   payload FROM core.events WHERE tenant_id=core.current_tenant_id() AND seq>$2::bigint
   AND ((run_id=$1::uuid AND event_type IN ('runtime.audit','processing.stage'))
     OR (payload->>'runId'=$1::text AND event_type IN ('run.accepted','attempt.completed')))
   ORDER BY seq LIMIT $3`,
    [runId, cursor, limit + 1],
  );
  const items = rows
    .slice(0, limit)
    .map(({ digest, position, ...event }) => ({
      ...event,
      position: Number(position),
      typeVersion: 1,
      classification: 'internal',
      classificationRegistryVersion: 1,
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
      objectLinks: [],
      streamKey: 'run:' + runId,
      redaction: {
        policyVersion: 1,
        payloadRedacted: false,
        linksRedacted: false,
        payloadArtifactRedacted: false,
        digest,
      },
    }));
  return {
    scopeId: runId,
    scopeKind: 'run',
    redactionPolicyVersion: 1,
    items,
    ...(rows.length > limit ? { after: rows[limit - 1]?.['position'] } : {}),
  };
}

export async function getRunResult(
  client: SqlClient,
  runId: string,
): Promise<Record<string, unknown>> {
  await getRun(client, runId);
  const row = await queryOne(
    client,
    `SELECT r.run_id AS "runId",r.lifecycle,a.artifact_id AS "resultArtifactId",
    encode(a.content_sha256,'hex') AS sha256 FROM core.runs r JOIN core.artifacts a USING(tenant_id,run_id)
    JOIN core.executions e ON e.tenant_id=r.tenant_id AND e.run_id=r.run_id
       AND e.execution_id::text=a.metadata->>'executionId' AND e.status='succeeded'
    WHERE r.tenant_id=core.current_tenant_id() AND r.run_id=$1::uuid AND r.lifecycle='succeeded'
      AND a.status='finalized' AND encode(a.content_sha256,'hex')=r.output->>'sha256'
    ORDER BY a.finalized_at DESC,a.artifact_id LIMIT 1`,
    [runId],
  );
  if (!row) throw new CommandError('not_found', 'result');
  return row;
}

export async function cancelRun(
  client: SqlClient,
  input: {
    runId: string;
    expectedVersion: number;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_cancel_run: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_cancel_run($1::uuid, $2, $3, $4)`,
    [input.runId, input.expectedVersion, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_cancel_run ?? {};
}

export async function grantRunAccess(
  client: SqlClient,
  input: {
    runId: string;
    principalId: string;
    permissions: string[];
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_grant_run_access: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_grant_run_access($1::uuid, $2::uuid, $3::uuid, $4::text[], $5, $6)`,
    [
      randomUUID(),
      input.runId,
      input.principalId,
      input.permissions,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_grant_run_access ?? {};
}

export async function revokeRunGrant(
  client: SqlClient,
  input: {
    runId: string;
    grantId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_revoke_run_grant: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_revoke_run_grant($1::uuid, $2::uuid, $3, $4)`,
    [input.runId, input.grantId, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_revoke_run_grant ?? {};
}
