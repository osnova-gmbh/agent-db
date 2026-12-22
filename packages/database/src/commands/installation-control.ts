import { createHash } from 'node:crypto';
import { CommandError, queryOne, type SqlClient } from '../sql.js';

/**
 * Control-plane commands (slice 2B): model price publication and the atomic
 * single-queue installation successor, both SECURITY DEFINER commands of the platform
 * scope (the runtime roles may only SELECT the price and installation tables). The whole
 * successor is one command, so a failure leaves the predecessor untouched.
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

/**
 * Publishes an immutable price version through core.cmd_publish_model_price (platform
 * scope). The command digests the canonical JSON of currency and rates, as canonical()
 * writes it; replaying identical content is idempotent, other content is a version conflict.
 */
export async function publishModelPrice(
  client: SqlClient,
  input: PublishModelPriceCommandInput,
): Promise<Record<string, unknown>> {
  if (!input.priceVersion || !input.reviewedBy || !input.rates)
    throw new CommandError('validation_failed');
  const row = await queryOne<{ r: Record<string, unknown> }>(
    client,
    'SELECT core.cmd_publish_model_price($1, $2, $3::jsonb, $4) AS r',
    [input.priceVersion, input.currency, JSON.stringify(input.rates), input.reviewedBy],
  );
  if (!row?.r) throw new CommandError('internal_error');
  return row.r;
}

/**
 * Atomically succeeds an installation on the single stable logical service queue through
 * core.cmd_succeed_installation (platform scope): new agent version + installation,
 * deployment swap, per-pool worker token rotation with `agentdb_revocation` notifications,
 * grants/budgets carry-forward, and handoff of every unclaimed queue row. A replay with the
 * same idempotency key returns the original result.
 */
export async function succeedInstallation(
  client: SqlClient,
  input: InstallationSuccessorCommandInput & { idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const request: Record<string, unknown> = {
    semanticVersion: input.semanticVersion,
    policySetDigest: input.policySetDigest,
    hookSpecDigest: input.hookSpecDigest,
    modelId: input.modelId,
    promptDigest: input.promptDigest,
    workerTokens: input.workerTokens,
  };
  if (input.artifactDigest !== undefined) request['artifactDigest'] = input.artifactDigest;
  if (input.manifestSha256 !== undefined) request['manifestSha256'] = input.manifestSha256;
  if (input.principalId !== undefined) request['principalId'] = input.principalId;
  const row = await queryOne<{ r: Record<string, unknown> }>(
    client,
    'SELECT core.cmd_succeed_installation($1::uuid, $2::uuid, $3::jsonb, $4, $5) AS r',
    [
      input.tenantId,
      input.installationId,
      JSON.stringify(request),
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  if (!row?.r) throw new CommandError('internal_error');
  return row.r;
}

export function dispatchInstallationControlCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const { idempotencyKey, ...payload } = input;
  switch (name) {
    case 'admin.model-prices.publish':
      return publishModelPrice(client, payload as unknown as PublishModelPriceCommandInput);
    case 'admin.installations.successor':
      if (typeof idempotencyKey !== 'string' || idempotencyKey.length === 0)
        return Promise.reject(new CommandError('validation_failed', 'idempotencyKey'));
      return succeedInstallation(client, {
        ...(payload as unknown as InstallationSuccessorCommandInput),
        idempotencyKey,
        requestHash: createHash('sha256')
          .update(canonical({ name, input: payload }))
          .digest(),
      });
    default:
      return undefined;
  }
}
