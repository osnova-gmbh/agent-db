import { createHash } from 'node:crypto';
import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';

/**
 * Control-plane commands (slice 2B): model price publication and the atomic
 * single-queue installation successor. Run inside a tenant/platform GUC unit of work;
 * the whole successor is one transaction, so a failure leaves the predecessor untouched.
 * Structural input types mirror `@agentdb/contracts` installation-control.
 */
export interface PublishModelPriceCommandInput {
  priceVersion: string;
  currency: 'EUR' | 'USD';
  rates: Record<string, Record<string, string>>;
  reviewedBy: string;
}

export interface InstallationSuccessorCommandInput {
  tenantId: string;
  installationId: string;
  semanticVersion: string;
  artifactDigest?: string;
  manifestSha256?: string;
  policySetDigest: string;
  hookSpecDigest: string;
  modelId: string;
  promptDigest: string;
  workerTokens: readonly { workerName: string; tokenSha256: string }[];
  principalId?: string;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Inserts an immutable price version; replaying identical content is idempotent. */
export async function publishModelPrice(
  client: SqlClient,
  input: PublishModelPriceCommandInput,
): Promise<Record<string, unknown>> {
  if (!input.priceVersion || !input.reviewedBy || !input.rates)
    throw new CommandError('validation_failed');
  const sha = createHash('sha256')
    .update(canonical({ currency: input.currency, rates: input.rates }))
    .digest();
  const inserted = await queryOne<{ reviewed_at: Date }>(
    client,
    `INSERT INTO core.model_price_versions
       (price_version, currency, rates, content_sha256, reviewed_by)
     VALUES ($1, $2, $3::jsonb, $4, $5)
     ON CONFLICT (price_version) DO NOTHING
     RETURNING reviewed_at`,
    [input.priceVersion, input.currency, JSON.stringify(input.rates), sha, input.reviewedBy],
  );
  let reviewedAt = inserted?.reviewed_at;
  let reviewedBy = input.reviewedBy;
  if (!inserted) {
    const existing = await queryOne<{
      content_sha256: Buffer;
      reviewed_at: Date;
      reviewed_by: string;
    }>(
      client,
      `SELECT content_sha256, reviewed_at, reviewed_by
         FROM core.model_price_versions WHERE price_version = $1`,
      [input.priceVersion],
    );
    if (!existing || !existing.content_sha256.equals(sha))
      throw new CommandError(
        'version_conflict',
        'price version already published with other content',
      );
    reviewedAt = existing.reviewed_at;
    reviewedBy = existing.reviewed_by;
  }
  return {
    priceVersion: input.priceVersion,
    currency: input.currency,
    contentSha256: sha.toString('hex'),
    reviewedBy,
    reviewedAt: reviewedAt instanceof Date ? reviewedAt.toISOString() : reviewedAt,
    deduplicated: !inserted,
  };
}

const HANDOFF_STATES = ['queued', 'retry', 'paused', 'held', 'review_required'];

/**
 * Atomically succeeds an installation on the single stable logical service queue:
 * new agent version + installation, deployment swap, per-pool worker token rotation
 * with `agentdb_revocation` notifications, grants/budgets carry-forward, and handoff
 * of every unclaimed processing item.
 */
export async function succeedInstallation(
  client: SqlClient,
  input: InstallationSuccessorCommandInput,
): Promise<Record<string, unknown>> {
  const old = await queryOne<{
    definition_id: string;
    principal_id: string;
    lifecycle: string;
    version_id: string;
  }>(
    client,
    `SELECT definition_id, principal_id, lifecycle, version_id
       FROM core.agent_installations
      WHERE tenant_id = $1 AND installation_id = $2
        FOR UPDATE`,
    [input.tenantId, input.installationId],
  );
  if (!old) throw new CommandError('not_found', 'installation');
  if (old.lifecycle !== 'active')
    throw new CommandError('invalid_transition', 'only the active installation can be succeeded');

  const dep = await queryOne<{ deployment_id: string; pool_id: string; queue_name: string }>(
    client,
    `SELECT deployment_id, pool_id, queue_name
       FROM core.agent_deployments
      WHERE tenant_id = $1 AND installation_id = $2 AND lifecycle = 'active'
        FOR UPDATE`,
    [input.tenantId, input.installationId],
  );
  if (!dep) throw new CommandError('not_found', 'active deployment');

  // Rotate worker tokens first: every non-revoked worker of the pool must be rotated.
  const workers = await queryRows<{ worker_id: string; worker_name: string; principal_id: string }>(
    client,
    `SELECT worker_id, worker_name, principal_id
       FROM core.pool_workers
      WHERE tenant_id = $1 AND pool_id = $2 AND status <> 'revoked' AND revoked_at IS NULL
        FOR UPDATE`,
    [input.tenantId, dep.pool_id],
  );
  const wanted = new Map(input.workerTokens.map((w) => [w.workerName, w.tokenSha256]));
  if (
    wanted.size !== input.workerTokens.length ||
    wanted.size !== workers.length ||
    workers.some((w) => !wanted.has(w.worker_name))
  )
    throw new CommandError('validation_failed', 'workerTokens must cover every active pool worker');
  for (const w of workers) {
    await client.query(
      `UPDATE core.pool_workers
          SET token_sha256 = decode($3, 'hex'), status = 'active', updated_at = clock_timestamp()
        WHERE tenant_id = $1 AND worker_id = $2`,
      [input.tenantId, w.worker_id, wanted.get(w.worker_name)],
    );
    await client.query(`SELECT pg_notify('agentdb_revocation', $1)`, [
      JSON.stringify({
        table: 'pool_workers',
        op: 'UPDATE',
        principalId: w.principal_id,
        tenantId: input.tenantId,
      }),
    ]);
  }

  const principalId = input.principalId ?? old.principal_id;
  const releasedAt = (
    await queryOne<{ now: string }>(
      client,
      `SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS now`,
    )
  )?.now;
  const version = await queryOne<{ version_id: string }>(
    client,
    `INSERT INTO core.agent_versions
       (tenant_id, definition_id, semantic_version, artifact_digest, config_fingerprint)
     VALUES ($1, $2, $3, CASE WHEN $4::text IS NULL THEN NULL ELSE decode($4, 'hex') END, '{}'::jsonb)
     RETURNING version_id`,
    [input.tenantId, old.definition_id, input.semanticVersion, input.artifactDigest ?? null],
  );
  if (!version) throw new CommandError('internal_error');
  const fingerprint = {
    policy_set_digest: input.policySetDigest,
    hook_spec_digest: input.hookSpecDigest,
    agent_version_id: version.version_id,
    model_id: input.modelId,
    prompt_digest: input.promptDigest,
    released_at: releasedAt,
  };
  // The claim route carries the cohort's manifest digest from the version: take the
  // request's, else keep the predecessor version's (the worker's cohort preflight checks it).
  const predecessorVersion = await queryOne<{ manifest_sha256: string | null }>(
    client,
    `SELECT config_fingerprint->>'manifestSha256' AS manifest_sha256
       FROM core.agent_versions WHERE tenant_id = $1 AND version_id = $2`,
    [input.tenantId, old.version_id],
  );
  const manifestSha256 = input.manifestSha256 ?? predecessorVersion?.manifest_sha256 ?? null;
  await client.query(
    `UPDATE core.agent_versions SET config_fingerprint = $3::jsonb, updated_at = clock_timestamp()
      WHERE tenant_id = $1 AND version_id = $2`,
    [
      input.tenantId,
      version.version_id,
      JSON.stringify(manifestSha256 ? { ...fingerprint, manifestSha256 } : fingerprint),
    ],
  );

  const stillProcessing = await queryOne<{ n: string }>(
    client,
    `SELECT count(*)::text AS n FROM core.processing_items
      WHERE tenant_id = $1 AND installation_id = $2 AND state = 'processing'`,
    [input.tenantId, input.installationId],
  );
  const predecessorLifecycle = Number(stillProcessing?.n ?? '0') > 0 ? 'draining' : 'retired';

  // Free the single active slots (partial unique indexes) before inserting the successor.
  await client.query(
    `UPDATE core.agent_deployments
        SET lifecycle = 'retired', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = $1 AND deployment_id = $2`,
    [input.tenantId, dep.deployment_id],
  );
  await client.query(
    `UPDATE core.agent_installations
        SET lifecycle = $3, version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = $1 AND installation_id = $2`,
    [input.tenantId, input.installationId, predecessorLifecycle],
  );
  const inst = await queryOne<{ installation_id: string }>(
    client,
    `INSERT INTO core.agent_installations
       (tenant_id, definition_id, version_id, principal_id, successor_of_installation_id, config_fingerprint)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING installation_id`,
    [
      input.tenantId,
      old.definition_id,
      version.version_id,
      principalId,
      input.installationId,
      JSON.stringify(fingerprint),
    ],
  );
  if (!inst) throw new CommandError('internal_error');
  const newDep = await queryOne<{ deployment_id: string }>(
    client,
    `INSERT INTO core.agent_deployments
       (tenant_id, definition_id, installation_id, pool_id, queue_name)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING deployment_id`,
    [input.tenantId, old.definition_id, inst.installation_id, dep.pool_id, dep.queue_name],
  );
  if (!newDep) throw new CommandError('internal_error');

  await client.query(
    `INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key)
     SELECT tenant_id,$3,module_key FROM core.agent_installation_modules
      WHERE tenant_id=$1 AND installation_id=$2`,
    [input.tenantId, input.installationId, inst.installation_id],
  );
  // Carry forward capability grants when the agent principal changes.
  let carriedGrants = 0;
  if (principalId !== old.principal_id) {
    const copied = await client.query(
      `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
       SELECT tenant_id, $3::uuid, capability, scope
         FROM core.capability_grants
        WHERE tenant_id = $1 AND principal_id = $2 AND revoked_at IS NULL
       RETURNING grant_id`,
      [input.tenantId, old.principal_id, principalId],
    );
    carriedGrants = copied.rows.length;
  } else {
    const n = await queryOne<{ n: string }>(
      client,
      `SELECT count(*)::text AS n FROM core.capability_grants
        WHERE tenant_id = $1 AND principal_id = $2 AND revoked_at IS NULL`,
      [input.tenantId, principalId],
    );
    carriedGrants = Number(n?.n ?? '0');
  }

  // Agent-scoped budget counters follow the installation (usage and limits preserved).
  const budgets = await client.query(
    `UPDATE core.usage_budget_counters
        SET scope_id = $3::uuid, updated_at = clock_timestamp()
      WHERE scope_type = 'agent' AND tenant_id = $1 AND scope_id = $2 AND window_end > clock_timestamp()
      RETURNING counter_id`,
    [input.tenantId, input.installationId, inst.installation_id],
  );

  // Hand off unclaimed work on the single stable logical queue.
  const handed = await client.query(
    `UPDATE core.processing_items
        SET installation_id = $3, queue_name = $4, version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = $1 AND installation_id = $2 AND state = ANY($5::text[])
      RETURNING processing_id`,
    [input.tenantId, input.installationId, inst.installation_id, dep.queue_name, HANDOFF_STATES],
  );

  return {
    predecessorInstallationId: input.installationId,
    installationId: inst.installation_id,
    definitionId: old.definition_id,
    versionId: version.version_id,
    queueName: dep.queue_name,
    deploymentId: newDep.deployment_id,
    configFingerprint: fingerprint,
    rotatedWorkers: workers.map((w) => w.worker_name).sort(),
    handedOffProcessingItems: handed.rows.length,
    carriedGrants,
    carriedBudgetCounters: budgets.rows.length,
    predecessorLifecycle,
  };
}

export function dispatchInstallationControlCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const { idempotencyKey: _ignored, ...payload } = input;
  void _ignored;
  switch (name) {
    case 'admin.model-prices.publish':
      return publishModelPrice(client, payload as unknown as PublishModelPriceCommandInput);
    case 'admin.installations.successor':
      return succeedInstallation(client, payload as unknown as InstallationSuccessorCommandInput);
    default:
      return undefined;
  }
}
