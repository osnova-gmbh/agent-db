export type ArtifactStoreErrorCode =
  | 'invalid_config'
  | 'not_found'
  | 'hash_mismatch'
  | 'size_mismatch'
  | 'size_exceeded'
  | 'fenced_delete'
  | 'unavailable';

export class ArtifactStoreError extends Error {
  readonly code: ArtifactStoreErrorCode;

  constructor(code: ArtifactStoreErrorCode, message: string) {
    super(message);
    this.name = 'ArtifactStoreError';
    this.code = code;
  }
}

const SECRET_PATTERN =
  /(?:access[_-]?key|secret[_-]?key|authorization|credential|password|token)\s*[:=]\s*\S+/gi;

function sanitizeMessage(message: string): string {
  return message.replace(SECRET_PATTERN, '[redacted]').slice(0, 240);
}

function errorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return String((error as { name: unknown }).name);
  }
  return '';
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'Code' in error) {
    return String((error as { Code: unknown }).Code);
  }
  if (typeof error === 'object' && error !== null && '$metadata' in error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return 'NotFound';
    if (status === 412) return 'PreconditionFailed';
  }
  return undefined;
}

export function wrapObjectStoreError(error: unknown, fallback: string): ArtifactStoreError {
  if (error instanceof ArtifactStoreError) return error;
  const code = errorCode(error);
  const name = errorName(error);
  const message = sanitizeMessage(error instanceof Error ? error.message : fallback);
  if (code === 'NotFound' || code === 'NoSuchKey' || name === 'NotFound') {
    return new ArtifactStoreError('not_found', message || 'object missing');
  }
  if (code === 'PreconditionFailed' || name === 'PreconditionFailed') {
    return new ArtifactStoreError('fenced_delete', 'object changed before deletion');
  }
  return new ArtifactStoreError('unavailable', message || fallback);
}
