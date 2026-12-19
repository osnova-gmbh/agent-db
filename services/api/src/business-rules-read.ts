import type { RequestIdentity } from '@agentdb/contracts';
import {
  parseActiveBusinessRulesQuery,
  parseEvaluateBusinessRulesRequest,
} from '@agentdb/contracts';
import type { ApiReadOnlyRequestScope, ApiRequestUnitOfWorkPort } from '@agentdb/application';

const ACTIVE_PATH = /^\/v1\/business-rules\/sets\/([^/]+)\/active$/;

function readOnly<T>(
  unitOfWork: ApiRequestUnitOfWorkPort,
  identity: RequestIdentity,
  work: (scope: ApiReadOnlyRequestScope) => Promise<T>,
): Promise<T> {
  return unitOfWork.runReadOnly
    ? unitOfWork.runReadOnly(identity, work)
    : unitOfWork.run(identity, work);
}

export interface BusinessRulesReadResult {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Record<string, string>;
}

/** True when `If-None-Match` lists the strong validator (or `*`). Weak validators never match. */
export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined) return false;
  return ifNoneMatch
    .split(',')
    .map((v) => v.trim())
    .some((v) => v === '*' || v === `"${etag}"`);
}

/**
 * Read-only business-rule routes: the deterministic evaluation (POST) and the ETag-cached
 * effective-rules GET. Both run in `runReadOnly` (zero XID, zero WAL); an evaluation that
 * matches a shadow (`signal`) rule additionally records its signals in a write transaction.
 * Returns undefined for any other path.
 */
export async function handleBusinessRulesRead(input: {
  readonly method: string;
  readonly path: string;
  readonly url: URL;
  readonly body: unknown;
  readonly identity: RequestIdentity;
  readonly ifNoneMatch: string | undefined;
  readonly unitOfWork: ApiRequestUnitOfWorkPort;
}): Promise<BusinessRulesReadResult | undefined> {
  const { method, path } = input;
  if (method === 'POST' && path === '/v1/business-rules/evaluations') {
    const request = parseEvaluateBusinessRulesRequest(input.body);
    const evaluated = (await readOnly(input.unitOfWork, input.identity, (scope) =>
      scope.queries.execute({ name: 'business_rules.evaluate', input: { ...request } }),
    )) as { signals?: readonly unknown[] };
    // Common path stays zero-XID. Only a matched `effect = 'signal'` shadow trial re-evaluates
    // in a write transaction that records deduplicated `policy.shadow_hit` signals.
    const body =
      (evaluated.signals?.length ?? 0) === 0
        ? evaluated
        : await input.unitOfWork.run(input.identity, (scope) =>
            scope.commands.execute({
              name: 'business_rules.record_shadow_hits',
              input: {
                ...request,
                requestId: input.identity.requestId,
                idempotencyKey: `business-rule-shadow:${input.identity.requestId}`,
              },
            }),
          );
    return { status: 200, body, headers: { 'cache-control': 'no-store' } };
  }
  const active = method === 'GET' ? ACTIVE_PATH.exec(path) : null;
  if (!active) return undefined;
  const query = parseActiveBusinessRulesQuery(
    decodeURIComponent(active[1] ?? ''),
    input.url.searchParams,
  );
  const body = (await readOnly(input.unitOfWork, input.identity, (scope) =>
    scope.queries.execute({ name: 'business_rules.active', input: { ...query } }),
  )) as { etag: string };
  const headers = {
    etag: `"${body.etag}"`,
    'cache-control': 'private, no-cache',
    vary: 'authorization',
  };
  if (etagMatches(input.ifNoneMatch, body.etag)) return { status: 304, body: undefined, headers };
  return { status: 200, body, headers };
}
