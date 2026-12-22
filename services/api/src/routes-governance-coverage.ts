import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Result = Promise<{ status: number; body: unknown }>;
type Query = (name: string, input: Record<string, unknown>) => Result;

const ENFORCEMENT_POINT = /^[a-z][a-z0-9_.:-]{0,255}$/;

/**
 * `GET /v1/governance/coverage?enforcement_point=` (CONTEXT §3.3): the coverage report
 * derived from the four-plane rules and decisions. It replaces the v1 worker
 * governance coverage route.
 */
export async function dispatchGovernanceCoverageHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  query: Query,
  rawQuery?: Readonly<Record<string, string>>,
): Promise<{ status: number; body: unknown } | undefined> {
  if (method !== 'GET' || path !== '/v1/governance/coverage') return undefined;
  if (identity.scope !== 'tenant' || !identity.tenantId) {
    throw new HttpCommandError('permission_denied', 'tenant scope required');
  }
  const input: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawQuery ?? {})) {
    if (key !== 'enforcement_point') throw new HttpCommandError('validation_failed', key);
    if (!ENFORCEMENT_POINT.test(value)) {
      throw new HttpCommandError('validation_failed', 'enforcement_point');
    }
    input['enforcementPoint'] = value;
  }
  return query('governance.coverage', input);
}
