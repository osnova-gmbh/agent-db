/**
 * Control-plane contracts for `POST /v1/admin/model-prices` and
 * `POST /v1/admin/installations/{installationId}/successor` (slice 2B).
 * Pure parsers: no I/O. Route/barrel wiring is owned by W2-INT.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DIGEST_RE = /^sha256:[0-9a-f]{64}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;
const PRICE_VERSION_RE = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const MODEL_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/;
const DECIMAL_RE = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,9})?$/;
const WORKER_NAME_RE = /^[^\s](.{0,126}[^\s])?$/;

export type PriceCurrency = 'EUR' | 'USD';

/** Per-1M-token rates as exact decimal strings in the version's currency. */
export interface ModelRate {
  readonly inputPerMillionTokens: string;
  readonly outputPerMillionTokens: string;
  readonly cachedInputPerMillionTokens?: string;
}

export interface PublishModelPriceRequest {
  readonly priceVersion: string;
  readonly currency: PriceCurrency;
  readonly rates: Readonly<Record<string, ModelRate>>;
  readonly reviewedBy: string;
}

export interface PublishModelPriceResponse {
  readonly priceVersion: string;
  readonly currency: PriceCurrency;
  readonly contentSha256: string;
  readonly reviewedBy: string;
  readonly reviewedAt: string;
  readonly deduplicated: boolean;
}

export interface ReleaseConfigFingerprint {
  readonly policy_set_digest: string;
  readonly hook_spec_digest: string;
  readonly agent_version_id: string;
  readonly model_id: string;
  readonly prompt_digest: string;
}

export interface WorkerTokenRotation {
  readonly workerName: string;
  /** Lower-case hex SHA-256 of the new bearer token; the token itself never reaches the DB. */
  readonly tokenSha256: string;
}

export interface InstallationSuccessorRequest {
  readonly installationId: string;
  readonly semanticVersion: string;
  readonly artifactDigest?: string;
  /** Manifest digest of the new cohort; defaults to the predecessor version's. */
  readonly manifestSha256?: string;
  readonly policySetDigest: string;
  readonly hookSpecDigest: string;
  readonly modelId: string;
  readonly promptDigest: string;
  readonly workerTokens: readonly WorkerTokenRotation[];
  /** Optional new agent principal; grants of the predecessor principal are copied to it. */
  readonly principalId?: string;
}

export interface InstallationSuccessorResponse {
  readonly predecessorInstallationId: string;
  readonly installationId: string;
  readonly definitionId: string;
  readonly versionId: string;
  readonly queueName: string;
  readonly deploymentId: string;
  readonly configFingerprint: ReleaseConfigFingerprint & { readonly released_at: string };
  readonly rotatedWorkers: readonly string[];
  readonly handedOffProcessingItems: number;
  readonly carriedGrants: number;
  readonly carriedBudgetCounters: number;
  readonly predecessorLifecycle: 'draining' | 'retired';
}

export class InstallationControlValidationError extends Error {
  constructor(readonly field: string) {
    super('validation_failed');
    this.name = 'InstallationControlValidationError';
  }
}

function fail(field: string): never {
  throw new InstallationControlValidationError(field);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(field);
  return value as Record<string, unknown>;
}

function exactKeys(obj: Record<string, unknown>, allowed: readonly string[], field: string): void {
  for (const key of Object.keys(obj)) if (!allowed.includes(key)) fail(`${field}.${key}`);
}

function text(obj: Record<string, unknown>, key: string, re: RegExp): string {
  const v = obj[key];
  if (typeof v !== 'string' || !re.test(v)) fail(key);
  return v;
}

export function parseUuid(value: unknown, field = 'id'): string {
  if (typeof value !== 'string' || !UUID_RE.test(value)) fail(field);
  return value.toLowerCase();
}

export function parsePublishModelPriceRequest(input: unknown): PublishModelPriceRequest {
  const obj = record(input, 'body');
  exactKeys(obj, ['priceVersion', 'currency', 'rates', 'reviewedBy'], 'body');
  const priceVersion = text(obj, 'priceVersion', PRICE_VERSION_RE);
  const currency = obj['currency'];
  if (currency !== 'EUR' && currency !== 'USD') fail('currency');
  const reviewedBy = text(obj, 'reviewedBy', /^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$/);
  const ratesIn = record(obj['rates'], 'rates');
  const models = Object.keys(ratesIn);
  if (models.length === 0 || models.length > 256) fail('rates');
  const rates: Record<string, ModelRate> = {};
  for (const model of models.sort()) {
    if (!MODEL_KEY_RE.test(model)) fail(`rates.${model}`);
    const r = record(ratesIn[model], `rates.${model}`);
    exactKeys(
      r,
      ['inputPerMillionTokens', 'outputPerMillionTokens', 'cachedInputPerMillionTokens'],
      `rates.${model}`,
    );
    const entry: { -readonly [K in keyof ModelRate]: ModelRate[K] } = {
      inputPerMillionTokens: text(r, 'inputPerMillionTokens', DECIMAL_RE),
      outputPerMillionTokens: text(r, 'outputPerMillionTokens', DECIMAL_RE),
    };
    if (r['cachedInputPerMillionTokens'] !== undefined)
      entry.cachedInputPerMillionTokens = text(r, 'cachedInputPerMillionTokens', DECIMAL_RE);
    rates[model] = entry;
  }
  return { priceVersion, currency, rates, reviewedBy };
}

export function parseInstallationSuccessorRequest(
  installationId: unknown,
  input: unknown,
): InstallationSuccessorRequest {
  const obj = record(input, 'body');
  exactKeys(
    obj,
    [
      'semanticVersion',
      'artifactDigest',
      'manifestSha256',
      'policySetDigest',
      'hookSpecDigest',
      'modelId',
      'promptDigest',
      'workerTokens',
      'principalId',
    ],
    'body',
  );
  const tokensIn = obj['workerTokens'];
  if (!Array.isArray(tokensIn) || tokensIn.length > 1024) fail('workerTokens');
  const seenNames = new Set<string>();
  const seenHashes = new Set<string>();
  const workerTokens = tokensIn.map((t, i): WorkerTokenRotation => {
    const w = record(t, `workerTokens[${i}]`);
    exactKeys(w, ['workerName', 'tokenSha256'], `workerTokens[${i}]`);
    const workerName = text(w, 'workerName', WORKER_NAME_RE);
    const tokenSha256 = text(w, 'tokenSha256', HEX64_RE);
    if (seenNames.has(workerName) || seenHashes.has(tokenSha256)) fail(`workerTokens[${i}]`);
    seenNames.add(workerName);
    seenHashes.add(tokenSha256);
    return { workerName, tokenSha256 };
  });
  const out: {
    -readonly [K in keyof InstallationSuccessorRequest]: InstallationSuccessorRequest[K];
  } = {
    installationId: parseUuid(installationId, 'installationId'),
    semanticVersion: text(obj, 'semanticVersion', /^[^\s](.{0,62}[^\s])?$/),
    policySetDigest: text(obj, 'policySetDigest', DIGEST_RE),
    hookSpecDigest: text(obj, 'hookSpecDigest', DIGEST_RE),
    modelId: text(obj, 'modelId', MODEL_KEY_RE),
    promptDigest: text(obj, 'promptDigest', DIGEST_RE),
    workerTokens,
  };
  if (obj['artifactDigest'] !== undefined)
    out.artifactDigest = text(obj, 'artifactDigest', HEX64_RE);
  if (obj['manifestSha256'] !== undefined)
    out.manifestSha256 = text(obj, 'manifestSha256', HEX64_RE);
  if (obj['principalId'] !== undefined)
    out.principalId = parseUuid(obj['principalId'], 'principalId');
  return out;
}
