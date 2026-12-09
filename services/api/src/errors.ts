import { isErrorCode, type AgentDbError } from '@agentdb/contracts';

export class HttpCommandError extends Error {
  readonly code: string;
  readonly status: number | undefined;
  constructor(code: string, message?: string, status?: number) {
    super(message ?? code);
    this.code = code;
    this.status = status;
  }
}

export function errorBody(code: string, correlationId: string, retryable = false): AgentDbError {
  const publicCode = isErrorCode(code) ? code : 'internal_error';
  return {
    code: publicCode,
    message: 'request failed',
    correlationId,
    retryable: publicCode === 'internal_error' ? false : retryable,
    details: {},
  };
}

export function statusFor(code: string, status?: number): number {
  if (!isErrorCode(code) || code === 'internal_error') return 500;
  if (status) return status;
  if (code === 'authentication_required') return 401;
  if (code === 'overloaded' || code === 'budget_exhausted') return 429;
  if (code === 'caller_suspended') return 403;
  if (code === 'database_timeout') return 503;
  if (code === 'database_response_timeout') return 504;
  if (code === 'permission_denied' || code === 'tenant_scope_violation') return 403;
  if (code === 'not_found' || code === 'route_not_found') return 404;
  if (
    code === 'version_conflict' ||
    code === 'idempotency_conflict' ||
    code === 'invalid_transition' ||
    code === 'stale_attempt' ||
    code === 'ambiguous_route' ||
    code === 'completion_requirements_unmet' ||
    code === 'action_reconciliation_required'
  ) {
    return 409;
  }
  if (code === 'capability_not_installed' || code === 'approval_required') return 403;
  if (code === 'validation_failed' && status === 413) return 413;
  return 400;
}
