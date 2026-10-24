/** Read-only, bounded evidence for the disposable policy acceptance fixture. */
import { createHash, randomUUID } from 'node:crypto';
import { writeFile, mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';

const cache = new Map();
let savedBytes = 0;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const redact = (value) => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        /^(authorization|password|secret|accessToken|refreshToken|apiKey|api_key|workerToken|integrityKey)$/i.test(
          key,
        )
          ? '[redacted]'
          : redact(item),
      ]),
    );
  if (typeof value === 'string')
    return value
      .replace(/sk-[a-zA-Z0-9_-]{16,}/g, '[redacted-key]')
      .replace(/Bearer [a-zA-Z0-9._~-]{8,}/g, 'Bearer [redacted]');
  return value;
};
const writeJson = async (path, body) => {
  const temporary = path + '.tmp';
  await writeFile(temporary, JSON.stringify(body, null, 2), { mode: 0o600 });
  await rename(temporary, path);
};
const artifactRefs = (value, output = new Map()) => {
  if (!value || typeof value !== 'object') return output;
  const id = value.artifact_id ?? value.artifactId;
  if (typeof id === 'string' && uuid.test(id)) output.set(id, value);
  for (const item of Object.values(value)) artifactRefs(item, output);
  return output;
};

async function artifact(client, ready, directory, artifactId) {
  if (cache.has(artifactId)) return cache.get(artifactId);
  const row = (
    await client.query(
      "SELECT artifact_id,encode(sha256,'hex') AS sha256,byte_length,media_type FROM core.artifacts WHERE tenant_id=$1 AND artifact_id=$2",
      [ready.tenantId, artifactId],
    )
  ).rows[0];
  if (!row) return { artifactId, status: 'metadata_missing' };
  const record = {
    artifactId,
    sha256: row.sha256,
    byteLength: Number(row.byte_length),
    mediaType: row.media_type,
  };
  if (record.byteLength > 5000000 || savedBytes + record.byteLength > 134217728)
    return { ...record, status: 'export_byte_limit' };
  const response = await fetch(`${ready.url}/v1/artifacts/${artifactId}/bytes`, {
    headers: { authorization: 'Bearer ada', 'x-agentdb-correlation-id': randomUUID() },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 200) return { ...record, status: `read_${response.status}` };
  const data = Buffer.from(await response.arrayBuffer());
  if (
    data.length !== record.byteLength ||
    createHash('sha256').update(data).digest('hex') !== record.sha256
  )
    throw new Error('Fixture evidence artifact commitment mismatch');
  let body;
  try {
    body = redact(JSON.parse(data.toString('utf8')));
  } catch {
    return { ...record, status: 'non_json_metadata_only' };
  }
  const name = `artifact-${artifactId}.json`;
  await writeJson(join(directory, name), body);
  savedBytes += data.length;
  const result = { ...record, status: 'verified_original_sanitized_json_export', file: name };
  cache.set(artifactId, result);
  return result;
}

export async function exportProofEvidence(client, ready, directory, runIds) {
  if (runIds.length > 100 || runIds.some((id) => !uuid.test(id)))
    throw new Error('Bounded accepted fixture runs required');
  await mkdir(directory, { recursive: true });
  const summary = [];
  for (const runId of runIds) {
    const params = [ready.tenantId, runId];
    const run = (
      await client.query(
        'SELECT run_id,installation_id,version_id,lifecycle,result_artifact_id,created_at,updated_at FROM core.runs WHERE tenant_id=$1 AND run_id=$2',
        params,
      )
    ).rows[0];
    if (!run) continue;
    const executions = (
      await client.query(
        'SELECT execution_id,attempt_id,lifecycle,created_at,updated_at FROM core.executions WHERE tenant_id=$1 AND run_id=$2 ORDER BY created_at',
        params,
      )
    ).rows;
    const calls = (
      await client.query(
        'SELECT i.call_id,i.request_id,i.execution_id,i.model_key,i.created_at,r.outcome,r.actual_input_tokens,r.actual_output_tokens,r.actual_cost FROM core.model_call_intents i LEFT JOIN core.model_call_resolutions r USING(tenant_id,run_id,call_id) WHERE i.tenant_id=$1 AND i.run_id=$2 ORDER BY i.created_at',
        params,
      )
    ).rows;
    const events = (
      await client.query(
        "SELECT event_id,occurred_at,payload->>'executionId' AS execution_id,payload->>'kind' AS kind,payload->>'phase' AS phase,payload->'details' AS details FROM core.events WHERE tenant_id=$1 AND type_key='runtime.audit' AND payload->>'runId'=$2 ORDER BY occurred_at LIMIT 5000",
        params,
      )
    ).rows;
    const policies = (
      await client.query(
        "SELECT evaluation_id,execution_id,binding_id,binding_version,policy_version_id,enforcement_point,outcome,reason_code,encode(input_sha256,'hex') AS input_sha256,created_at FROM core.policy_evaluations WHERE tenant_id=$1 AND run_id=$2 ORDER BY created_at LIMIT 5000",
        params,
      )
    ).rows;
    const checkpoints = (
      await client.query(
        'SELECT DISTINCT ON(c.execution_id) c.checkpoint_id,c.execution_id,c.created_at,c.payload FROM core.checkpoints c JOIN core.executions e USING(tenant_id,execution_id) WHERE e.tenant_id=$1 AND e.run_id=$2 ORDER BY c.execution_id,c.created_at DESC',
        params,
      )
    ).rows;
    const references = artifactRefs(checkpoints);
    if (run.result_artifact_id)
      references.set(run.result_artifact_id, { artifactId: run.result_artifact_id });
    const artifacts = [];
    for (const id of references.keys())
      artifacts.push(await artifact(client, ready, directory, id));
    const report = {
      run,
      executions,
      modelCalls: calls,
      toolAndLifecycleEvents: redact(events),
      policyEvaluations: policies,
      checkpointReferences: checkpoints,
      artifacts,
    };
    await writeJson(join(directory, `run-${runId}.json`), report);
    summary.push({
      runId,
      lifecycle: run.lifecycle,
      executions: executions.length,
      modelCalls: calls.length,
      inputTokens: calls.reduce((n, r) => n + Number(r.actual_input_tokens ?? 0), 0),
      outputTokens: calls.reduce((n, r) => n + Number(r.actual_output_tokens ?? 0), 0),
      toolEvents: events
        .filter((e) => e.kind === 'tool')
        .map(({ phase, details }) => ({ phase, details })),
      policyEvaluations: policies.length,
      policyDenials: policies.filter((p) => p.outcome === 'denied').length,
      artifactCount: artifacts.length,
      resultArtifactId: run.result_artifact_id,
      report: `run-${runId}.json`,
    });
  }
  await writeJson(join(directory, 'proof-status.json'), {
    observedAt: new Date().toISOString(),
    evidenceSource: 'canonical_agentdb_records_read_only',
    runs: summary,
  });
}
