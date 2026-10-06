import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { ROLE_CANARY_ENV } from '../../packages/db-core/src/index.ts';
import { beginRequest } from '../../packages/database/src/index.ts';
import { appendEventAttributed } from '../../packages/database/src/index.ts';
import { composePaths, composeQuery } from '../../scripts/compose.mjs';
import { fileURLToPath } from 'node:url';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';
import { seedWorkerSettlementArtifacts } from './artifact-finalize-required.helpers.ts';
import {
  seedAllocatedUpload,
  seedFinalizedArtifact,
  seedHashOnlyArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  compileCanonicalUtf8,
  createContextItem,
  createManifest as createContextManifest,
  sha256Hex,
} from './compiled-context-exact.helpers.ts';
import { acceptRunQuery, claimDispatch } from './work-lineage-settlement-kind.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';

export const CONFIG_DIGEST = 'd'.repeat(64);
export const REDACTION_DIGEST = 'e'.repeat(64);

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const paths = composePaths(repoRoot);
export const port = 55480;
export const upgradePort = 55481;
export const upgradeConflictPort = 55682;
export const CANARY = 'CANARY_agentdb-ws1-context-event-producers_do_not_print';
export const UPGRADE_CANARY = 'CANARY_agentdb-ws1-context-event-producers-upgrade_do_not_print';

export const INTERNAL_ATTRIBUTION_HELPERS = [
  'append_event_attributed_internal',
  'register_resource_object',
  'append_tenant_audit_attributed_event',
  'append_action_attributed_event',
  'append_compiled_snapshot_attributed_event',
] as const;

export const PRODUCER_FUNCTIONS = [
  'cmd_allocate_artifact_upload',
  'cmd_finalize_artifact_upload',
  'cmd_claim_orphan_artifacts',
  'cmd_create_context_item',
  'cmd_create_context_manifest',
  'cmd_compile_context_manifest',
  'cmd_record_compiled_context',
  'cmd_prepare_action',
  'cmd_transition_action',
  'cmd_compensate_action',
  'cmd_claim_action_dispatch',
  'cmd_record_action_result',
  'cmd_record_action_reconciliation',
  'cmd_provider_callback',
] as const;

export const PUBLIC_TENANT_COMMANDS = [
  'cmd_allocate_artifact_upload',
  'cmd_finalize_artifact_upload',
  'cmd_create_context_item',
  'cmd_create_context_manifest',
  'cmd_compile_context_manifest',
  'cmd_record_compiled_context',
  'cmd_prepare_action',
  'cmd_transition_action',
  'cmd_compensate_action',
] as const;

export const PUBLIC_COORDINATOR_COMMANDS = [
  'cmd_claim_orphan_artifacts',
  'cmd_provider_callback',
] as const;

export const RETIRED_COORDINATOR_ACTION_COMMANDS = [
  'cmd_claim_action_dispatch',
  'cmd_claim_action_reconcile',
  'cmd_record_action_result',
  'cmd_record_action_reconciliation',
] as const;

export type ContextEventStack = ActionArtifactStack;

export function requestHash(key: string) {
  return createHash('sha256').update(key, 'utf8').digest();
}

export async function startContextEventStack(): Promise<ContextEventStack> {
  const stack = await startActionArtifactStack({
    project: 'agentdb-ws1-context-event-producers',
    port,
    adminPort: 18133,
  });
  try {
    await seedWorkerSettlementArtifacts(stack.ownerQuery.bind(stack), stack.ids.tenantA);
    return stack;
  } catch (error) {
    try {
      await stack.stop();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Context event fixture setup and cleanup failed',
      );
    }
    throw error;
  }
}

export async function producerUsesLegacyAppend(
  name: string,
  customPort = port,
  stack?: ContextEventStack,
) {
  const sql = `SELECT pg_get_functiondef(p.oid) AS def
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'core' AND p.proname = $1
      ORDER BY pg_get_function_identity_arguments(p.oid) DESC
      LIMIT 1;`;
  if (stack) {
    const result = await stack.ownerQuery(sql, [name]);
    return /core\.append_event\s*\(/.test(String(result.rows[0]?.['def'] ?? ''));
  }
  const out = await composeQuery(sql.replace('$1', `'${name}'`), {
    paths,
    env: {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: 'agentdb-ws1-context-event-producers',
      POSTGRES_HOST_PORT: String(customPort),
      [ROLE_CANARY_ENV]: CANARY,
    },
  });
  return /core\.append_event\s*\(/.test(out.stdout);
}

export async function roleCanExecuteFunction(
  role: 'PUBLIC' | 'agentdb_api' | 'agentdb_coordinator',
  functionName: string,
  customPort = port,
  connection?: pg.ClientConfig,
) {
  const grantee = role === 'PUBLIC' ? 'public' : role;
  const client = new pg.Client({
    host: '127.0.0.1',
    port: customPort,
    password: CANARY,
    database: 'agentdb',
    ...connection,
    user: 'agentdb_migrator',
  });
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    const rows = await client.query<{ can: boolean }>(
      `SELECT has_function_privilege($1, p.oid, 'EXECUTE') AS can
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'core' AND p.proname = $2
        ORDER BY pg_get_function_identity_arguments(p.oid) DESC
        LIMIT 1`,
      [grantee, functionName],
    );
    return rows.rows[0]?.can === true;
  } finally {
    await client.end();
  }
}

export async function sqlRows<T extends Record<string, unknown>>(
  stack: ContextEventStack,
  sql: string,
  params: unknown[] = [],
) {
  return (await stack.ownerQuery<T>(sql, params)).rows;
}

export async function sqlScalar<T>(
  stack: ContextEventStack,
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await sqlRows<Record<string, T>>(stack, sql, params);
  const first = rows[0];
  if (!first) return undefined;
  return Object.values(first)[0];
}

export async function streamPositions(stack: ContextEventStack, tenantId: string, eventId: string) {
  const rows = await sqlRows<{ stream_id: string; stream_key: string; position: number }>(
    stack,
    `SELECT es.stream_id::text, es.stream_key, se.position::int
       FROM core.event_stream_entries se
       JOIN core.event_streams es ON es.stream_id = se.stream_id
      WHERE se.tenant_id = $1::uuid AND se.event_id = $2::uuid
      ORDER BY es.stream_key`,
    [tenantId, eventId],
  );
  return rows.map((row) => ({
    streamId: row.stream_id,
    streamKey: row.stream_key,
    position: row.position,
  }));
}

export async function objectLinks(stack: ContextEventStack, tenantId: string, eventId: string) {
  const rows = await sqlRows<{ object_id: string; role_name: string }>(
    stack,
    `SELECT object_id::text, role_name
       FROM core.event_objects
      WHERE tenant_id = $1::uuid AND event_id = $2::uuid
      ORDER BY role_name`,
    [tenantId, eventId],
  );
  return rows.map((row) => ({ objectId: row.object_id, roleName: row.role_name }));
}

export async function latestEventId(
  stack: ContextEventStack,
  tenantId: string,
  typeKey: string,
  extraWhere = 'true',
) {
  const eventId = await sqlScalar<string>(
    stack,
    `SELECT event_id::text FROM core.events
      WHERE tenant_id = $1::uuid AND type_key = $2 AND ${extraWhere}
      ORDER BY accepted_at DESC LIMIT 1`,
    [tenantId, typeKey],
  );
  if (!eventId) throw new Error(`missing event ${typeKey}`);
  return eventId;
}

export async function eventPayload(
  stack: ContextEventStack,
  tenantId: string,
  eventId: string,
): Promise<Record<string, unknown>> {
  const raw = await sqlScalar<string>(
    stack,
    `SELECT payload::text FROM core.events WHERE tenant_id = $1::uuid AND event_id = $2::uuid`,
    [tenantId, eventId],
  );
  return JSON.parse(raw ?? '{}') as Record<string, unknown>;
}

export async function runPlusTaskFlow(stack: ContextEventStack, key: string) {
  const opened = await stack.post('/v1/cases', { title: `${key} case` }, stack.ada(`${key}-case`));
  const caseId = String(opened.body['caseId']);
  const task = await stack.post(
    `/v1/cases/${caseId}/tasks`,
    { title: `${key} task` },
    stack.ada(`${key}-task`),
  );
  const taskId = String(task.body['taskId']);
  const accepted = await acceptRunQuery(stack, key, { caseId, taskId });
  if (accepted.status !== 202) throw new Error(`accept failed: ${accepted.status}`);
  await stack.publishPending();
  const claim = await claimDispatch(stack, String(accepted.body['dispatchId']), `${key}-claim`);
  if (claim.status !== 201) throw new Error(`claim failed: ${claim.status}`);
  const exec = await stack.post(
    `/v1/worker/attempts/${claim.body['attemptId']}/executions`,
    { generation: claim.body['generation'] },
    stack.workerAttempt(String(claim.body['token']), `${key}-exec`),
  );
  if (exec.status !== 201) throw new Error(`execution failed: ${exec.status}`);
  return {
    runId: String(accepted.body['runId']),
    caseId,
    taskId,
    workItemId: String(accepted.body['workItemId']),
    dispatchId: String(accepted.body['dispatchId']),
    attemptId: String(claim.body['attemptId']),
    generation: Number(claim.body['generation']),
    token: String(claim.body['token']),
    executionId: String(exec.body['executionId']),
  };
}

export async function recordCompiledContextExact(
  stack: ContextEventStack,
  input: {
    manifestId: string;
    snapshotId?: string;
    renderedArtifactId: string;
    renderedSha256: string;
    itemVersions: unknown[];
    executionId?: string;
    idempotencyKey?: string;
    requestHash?: Buffer;
  },
) {
  return withTenantRequest(stack, async (client) => {
    const snapshotId = input.snapshotId ?? randomUUID();
    const idempotencyKey = input.idempotencyKey ?? `record-${snapshotId}`;
    const requestHash =
      input.requestHash ?? createHash('sha256').update(idempotencyKey, 'utf8').digest();
    const row = await client.query(
      `SELECT core.cmd_record_compiled_context(
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 1, 1, $6, 1,
         $7::jsonb, $8::jsonb, NULL, NULL, 12, $9::jsonb, $10, $11
       ) AS body`,
      [
        input.manifestId,
        snapshotId,
        input.executionId ?? null,
        input.renderedArtifactId,
        input.renderedSha256,
        CONFIG_DIGEST,
        JSON.stringify({ redactedFieldCount: 0, digest: REDACTION_DIGEST }),
        JSON.stringify([{ policyKey: 'default', policyVersion: 1 }]),
        JSON.stringify(input.itemVersions),
        idempotencyKey,
        requestHash,
      ],
    );
    return { snapshotId, body: row.rows[0]?.['body'] as Record<string, unknown> };
  });
}

export async function snapshotCounts(stack: ContextEventStack, tenantId: string) {
  const snapshots = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.compiled_context_snapshots WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  const compiledEvents = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.events
        WHERE tenant_id = $1::uuid AND type_key = 'context.snapshot.compiled'`,
      [tenantId],
    ),
  );
  return { snapshots, compiledEvents };
}

export async function queryCounts(stack: ContextEventStack, tenantId: string) {
  const events = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.events WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  const links = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.event_objects WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  const positions = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.event_stream_entries WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  const objects = Number(
    await sqlScalar<number>(
      stack,
      `SELECT count(*)::int FROM core.objects WHERE tenant_id = $1::uuid`,
      [tenantId],
    ),
  );
  return { events, links, positions, objects };
}

export async function withTenantRequest<T>(
  stack: ContextEventStack,
  fn: (client: pg.Client) => Promise<T>,
  options?: { failpoint?: string; principalId?: string },
): Promise<T> {
  const client = new pg.Client({
    ...stack.apiConnection,
    user: 'agentdb_api',
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    if (options?.failpoint) {
      await client.query(`SELECT set_config('agentdb.failpoint', $1, true)`, [options.failpoint]);
    }
    await beginRequest(client, {
      scope: 'tenant',
      tenantId: stack.ids.tenantA,
      principalId: options?.principalId ?? stack.ids.ada,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

export async function allocateUpload(
  stack: ContextEventStack,
  key: string,
  sha256: string,
  uploadId = randomUUID(),
) {
  return withTenantRequest(stack, async (client) => {
    const row = await client.query(
      `SELECT core.cmd_allocate_artifact_upload(
         $1::uuid, 'application/octet-stream', 'internal', $2, 32, $3, $4
       ) AS body`,
      [uploadId, sha256, key, requestHash(key)],
    );
    return { uploadId, body: row.rows[0]?.['body'] as Record<string, unknown> };
  });
}

export async function finalizeUpload(
  stack: ContextEventStack,
  uploadId: string,
  artifactId: string,
  sha256: string,
  key: string,
) {
  return withTenantRequest(stack, async (client) => {
    const row = await client.query(
      `SELECT core.cmd_finalize_artifact_upload($1::uuid, $2::uuid, $3, 32, $4, $5) AS body`,
      [uploadId, artifactId, sha256, key, requestHash(key)],
    );
    return row.rows[0]?.['body'] as Record<string, unknown>;
  });
}

export async function tenantAuditStream(stack: ContextEventStack, tenantId: string) {
  const streamId = await sqlScalar<string>(
    stack,
    `SELECT stream_id::text FROM core.event_streams
      WHERE tenant_id = $1::uuid AND stream_key = 'tenant-audit'`,
    [tenantId],
  );
  if (!streamId) throw new Error('missing tenant audit stream');
  return streamId;
}

export async function appendPayloadArtifactProbe(
  stack: ContextEventStack,
  input: {
    eventId?: string;
    idempotencyKey: string;
    payloadArtifact?: {
      artifactId: string;
      sha256: string;
      byteLength: number;
      mediaType?: string;
    };
    objectId: string;
  },
) {
  const eventId = input.eventId ?? randomUUID();
  const auditId = await tenantAuditStream(stack, stack.ids.tenantA);
  await withTenantRequest(stack, async (client) => {
    await appendEventAttributed(client, {
      tenantId: stack.ids.tenantA,
      eventId,
      typeKey: 'artifact.finalized',
      typeVersion: 1,
      payload: { probe: true },
      objectLinks: [{ objectId: input.objectId, roleName: 'subject' }],
      streamMemberships: [{ streamId: auditId, streamKey: 'tenant-audit' }],
      classification: 'internal',
      classificationRegistryVersion: 1,
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
      payloadArtifact: input.payloadArtifact,
      idempotencyKey: input.idempotencyKey,
    });
  });
  return eventId;
}

export {
  compileCanonicalUtf8,
  createContextItem,
  createContextManifest,
  finalizeArtifactViaApi,
  seedAllocatedUpload,
  seedFinalizedArtifact,
  seedHashOnlyArtifact,
  sha256Hex,
};
