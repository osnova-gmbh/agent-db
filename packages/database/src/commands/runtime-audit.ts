import { createHash } from 'node:crypto';

import { CommandError, queryOne, type SqlClient } from '../sql.js';

export function dispatchRuntimeAuditCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
): Promise<unknown> | undefined {
  if (name !== 'runtime.audit.record') return undefined;
  return record(client, input, key);
}

async function record(client: SqlClient, input: Record<string, unknown>, key: string) {
  const {
    executionId,
    idempotencyKey,
    generation,
    eventKey,
    kind,
    phase,
    details,
    payloadArtifact,
  } = input;
  if (idempotencyKey !== key || typeof executionId !== 'string')
    throw new CommandError('validation_failed');
  // The HTTP contract validates the shape. Project the permitted fields explicitly.
  if (
    typeof eventKey !== 'string' ||
    typeof kind !== 'string' ||
    typeof phase !== 'string' ||
    typeof generation !== 'number'
  )
    throw new CommandError('validation_failed');
  const event = {
    generation,
    eventKey,
    kind,
    phase,
    details,
    payloadArtifact: payloadArtifact as Record<string, unknown> | undefined,
  };
  return appendExecutionEvent(
    client,
    input,
    key,
    'runtime.audit',
    eventKey,
    event,
    { eventKey, kind, phase },
    event.payloadArtifact ? [event.payloadArtifact] : [],
  );
}

export async function appendExecutionEvent(
  client: SqlClient,
  input: Record<string, unknown>,
  key: string,
  eventType: 'runtime.audit' | 'processing.stage',
  identity: string,
  event: Record<string, unknown>,
  receipt: Record<string, unknown>,
  refs: Record<string, unknown>[],
) {
  const { executionId, attemptToken } = input;
  if (
    typeof executionId !== 'string' ||
    typeof attemptToken !== 'string' ||
    input['idempotencyKey'] !== key
  )
    throw new CommandError('validation_failed');
  // Bind the bearer before locking the execution. Never include it in the ledger.
  const bound = await queryOne(
    client,
    `SELECT core.bind_worker_attempt(attempt_id,$2)
    FROM core.executions WHERE tenant_id=core.current_tenant_id() AND execution_id=$1::uuid`,
    [executionId, attemptToken],
  );
  if (!bound) throw new CommandError('not_found', 'execution');
  const live = await queryOne(
    client,
    `SELECT e.execution_id
    FROM core.executions e JOIN core.work_attempts a USING(tenant_id,attempt_id,generation)
    JOIN core.pool_workers w USING(tenant_id,worker_id)
    WHERE e.tenant_id=core.current_tenant_id() AND e.execution_id=$1::uuid AND e.generation=$2
      AND e.status='running' AND a.lifecycle='active' AND a.lease_expires_at>clock_timestamp()
      AND a.attempt_id=current_setting('agentdb.attempt_id')::uuid
      AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
      AND w.worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid
    FOR UPDATE OF a,e`,
    [executionId, event['generation']],
  );
  if (!live) throw new CommandError('stale_attempt');
  for (const ref of refs) {
    if (
      ref &&
      !(await queryOne(
        client,
        `SELECT artifact_id FROM core.artifacts
      WHERE tenant_id=core.current_tenant_id() AND metadata->>'executionId'=$1
      AND artifact_id=$2::uuid AND status='finalized' AND content_sha256=decode($3,'hex')
      AND byte_size=$4 AND media_type=$5`,
        [executionId, ref['artifactId'], ref['sha256'], ref['byteLength'], ref['mediaType']],
      ))
    )
      throw new CommandError('not_found', 'audit artifact');
  }
  const source = `${eventType}:${executionId}:${identity}`;
  const digest = createHash('sha256').update(key).digest('hex');
  const payload = JSON.stringify(event);
  const old = await queryOne(
    client,
    `SELECT event_id, payload=$3::jsonb AS matches,source_identity
    FROM core.events WHERE tenant_id=core.current_tenant_id() AND execution_id=$1::uuid
      AND (source_identity=$2 OR request_id=$4) AND event_type=$5`,
    [executionId, source, payload, digest, eventType],
  );
  if (old && (!old['matches'] || old['source_identity'] !== source))
    throw new CommandError('idempotency_conflict');
  const row =
    old ??
    (await queryOne(
      client,
      `INSERT INTO core.events
     (tenant_id,run_id,work_item_id,execution_id,event_type,actor_principal_id,request_id,
      config_fingerprint,source_identity,payload,payload_sha256)
     SELECT tenant_id,run_id,work_item_id,execution_id,$5,core.current_principal_id(),
       $4,config_fingerprint,$2,$3::jsonb,sha256(convert_to($3::jsonb::text,'UTF8'))
     FROM core.executions WHERE tenant_id=core.current_tenant_id() AND execution_id=$1::uuid
     RETURNING event_id`,
      [executionId, source, payload, digest, eventType],
    ));
  if (!row) throw new CommandError('internal_error');
  return {
    eventId: row['event_id'],
    executionId,
    ...receipt,
    replayed: Boolean(old),
  };
}
