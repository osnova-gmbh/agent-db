import type { AgentDbId } from './ids.js';

export const ERROR_CODES = [
  'authentication_required',
  'overloaded',
  'permission_denied',
  'tenant_scope_violation',
  'not_found',
  'version_conflict',
  'idempotency_conflict',
  'stale_attempt',
  'invalid_transition',
  'policy_denied',
  'approval_required',
  'validation_failed',
  'internal_error',
  'database_timeout',
  'database_response_timeout',
  'route_not_found',
  'ambiguous_route',
  'completion_requirements_unmet',
  'action_reconciliation_required',
  'capability_not_installed',
  'budget_exhausted',
  'caller_suspended',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface AgentDbError {
  code: ErrorCode | string;
  message: string;
  correlationId: AgentDbId;
  retryable: boolean;
  details: Readonly<Record<string, string | number | boolean | null>>;
}

export function isErrorCode(value: string): value is ErrorCode {
  return (ERROR_CODES as readonly string[]).includes(value);
}
