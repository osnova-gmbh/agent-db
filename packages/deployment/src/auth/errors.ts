export type AuthErrorCode = 'authentication_required' | 'permission_denied';

export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(redactAuthMessage(message));
    this.name = 'AuthError';
    this.code = code;
  }
}

const REDACT_PATTERNS: readonly RegExp[] = [
  /Bearer\s+\S+/gi,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /(?:secret|token|credential|password|signature)[=:]\s*\S+/gi,
];

/** Removes bearer tokens, JWTs, and secret-like fragments from auth error text. */
export function redactAuthMessage(message: string): string {
  let redacted = message;
  for (const pattern of REDACT_PATTERNS) {
    redacted = redacted.replace(pattern, '[redacted]');
  }
  return redacted;
}

export function authenticationRequired(message: string): AuthError {
  return new AuthError('authentication_required', message);
}

export function permissionDenied(message: string): AuthError {
  return new AuthError('permission_denied', message);
}
