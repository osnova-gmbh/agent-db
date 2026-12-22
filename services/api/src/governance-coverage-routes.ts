import { parseGovernanceCoverageQuery, type RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Result = Promise<{ status: number; body: unknown }>;
type Query = (name: string, input: Record<string, unknown>) => Result;

/**
 * `GET /v1/governance/coverage?enforcement_point=` (CONTEXT §3.3): the coverage report
 * derived from the four-plane rules and decisions of the caller's tenant. Read-only.
 */
export function dispatchGovernanceCoverageHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  query: Query,
  rawQuery?: Readonly<Record<string, string>>,
): Result | undefined {
  if (method !== 'GET' || path !== '/v1/governance/coverage') return undefined;
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new HttpCommandError('permission_denied', 'tenant scope required');
  }
  let input: Record<string, unknown>;
  try {
    input = { ...parseGovernanceCoverageQuery(rawQuery ?? {}) };
  } catch {
    throw new HttpCommandError('validation_failed', 'enforcement_point');
  }
  return query('governance.coverage.report', input);
}
