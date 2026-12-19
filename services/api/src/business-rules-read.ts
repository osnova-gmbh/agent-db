import type { ApiReadOnlyRequestScope, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import {
  BUSINESS_RULES_ACTIVE_PATH,
  parseBusinessRuleActiveQuery,
  type RequestIdentity,
} from '@agentdb/contracts';

export interface BusinessRulesReadResult {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Record<string, string>;
}

function readOnly<T>(
  unitOfWork: ApiRequestUnitOfWorkPort,
  identity: RequestIdentity,
  work: (scope: ApiReadOnlyRequestScope) => Promise<T>,
): Promise<T> {
  return unitOfWork.runReadOnly
    ? unitOfWork.runReadOnly(identity, work)
    : unitOfWork.run(identity, work);
}

/**
 * `GET /v1/business-rules/active`: effective rules for a scope with a strong ETag. Runs in the
 * zero-XID, zero-WAL read-only unit of work; `If-None-Match` hits answer 304 without a body.
 * Returns undefined for any other route.
 */
export async function handleBusinessRulesRead(input: {
  readonly method: string;
  readonly path: string;
  readonly url: URL;
  readonly identity: RequestIdentity;
  readonly ifNoneMatch: string | undefined;
  readonly unitOfWork: ApiRequestUnitOfWorkPort;
}): Promise<BusinessRulesReadResult | undefined> {
  if (input.method !== 'GET' || input.path !== BUSINESS_RULES_ACTIVE_PATH) return undefined;
  const query = parseBusinessRuleActiveQuery({
    ...Object.fromEntries(input.url.searchParams.entries()),
    ...(input.ifNoneMatch !== undefined ? { ifNoneMatch: input.ifNoneMatch } : {}),
  });
  const result = (await readOnly(input.unitOfWork, input.identity, (scope) =>
    scope.queries.execute({ name: 'businessRules.active', input: { ...query } }),
  )) as { notModified: boolean; etag: string; rules?: unknown };
  const headers = {
    etag: result.etag,
    'cache-control': 'private, no-cache',
    vary: 'authorization',
  };
  if (result.notModified) return { status: 304, body: undefined, headers };
  return { status: 200, body: { etag: result.etag, rules: result.rules }, headers };
}
