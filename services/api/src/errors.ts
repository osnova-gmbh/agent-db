import { isErrorCode } from '@agentdb/contracts';

export class HttpCommandError extends Error {
  readonly code: string;
  readonly status: number | undefined;
  constructor(code: string, message?: string, status?: number) {
    super(message ?? code);
    this.code = code;
    this.status = status;
  }
}

/** pg emits this exact message; queryOne may preserve it as a CommandError code. */
export function isDatabaseReadTimeout(error: unknown): boolean {
  if (!(error instanceof Error) || error instanceof HttpCommandError) return false;
  const record = error as Error & { code?: unknown; status?: unknown };
  return (
    error.message === 'Query read timeout' &&
    (record.code === undefined || record.code === 'Query read timeout') &&
    record.status === undefined
  );
}

export function errorBody(
  code: string,
  correlationId: string,
  retryable = false,
): Record<string, unknown> {
  return {
    code: isErrorCode(code) ? code : 'validation_failed',
    message: 'request failed',
    correlationId,
    retryable,
    details: {},
  };
}

export function statusFor(code: string, status?: number): number {
  if (status) return status;
  if (code === 'authentication_required') return 401;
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
