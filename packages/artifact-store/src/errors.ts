export type ArtifactStoreErrorCode =
  | 'invalid_config'
  | 'invalid_handle'
  | 'not_found'
  | 'hash_mismatch'
  | 'size_mismatch'
  | 'size_exceeded'
  | 'storage_full'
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

function httpStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && '$metadata' in error) {
    return (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  }
  return undefined;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'Code' in error) {
    return String((error as { Code: unknown }).Code);
  }
  const status = httpStatus(error);
  if (status === 404) return 'NotFound';
  if (status === 412) return 'PreconditionFailed';
  if (status === 507) return 'InsufficientStorage';
  return undefined;
}

const STORAGE_FULL_CODES = /^(?:InsufficientStorage|XMinioStorageFull|StorageFull|QuotaExceeded)$/i;

export function wrapObjectStoreError(error: unknown, fallback: string): ArtifactStoreError {
  if (error instanceof ArtifactStoreError) return error;
  const code = errorCode(error);
  const name = errorName(error);
  const message = sanitizeMessage(error instanceof Error ? error.message : fallback);
  if (code === 'NotFound' || code === 'NoSuchKey' || name === 'NotFound' || name === 'NoSuchKey') {
    return new ArtifactStoreError('not_found', message || 'object missing');
  }
  if (code === 'PreconditionFailed' || name === 'PreconditionFailed') {
    return new ArtifactStoreError('fenced_delete', 'object changed before deletion');
  }
  if (
    httpStatus(error) === 507 ||
    (code !== undefined && STORAGE_FULL_CODES.test(code)) ||
    STORAGE_FULL_CODES.test(name)
  ) {
    return new ArtifactStoreError('storage_full', 'object store has insufficient storage');
  }
  if (code === 'EntityTooLarge' || name === 'EntityTooLarge') {
    return new ArtifactStoreError('size_exceeded', 'artifact body exceeds object store limit');
  }
  return new ArtifactStoreError('unavailable', message || sanitizeMessage(fallback));
}

function systemErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Maps a Node.js filesystem error to an artifact store error. Messages carry the
 * operation and the system error code only, never host paths.
 */
export function mapFilesystemError(
  error: unknown,
  operation: string,
  options: { readonly missing?: 'not_found' | 'unavailable' } = {},
): ArtifactStoreError {
  if (error instanceof ArtifactStoreError) return error;
  const code = systemErrorCode(error);
  switch (code) {
    case 'ENOENT':
    case 'ENOTDIR':
      return (options.missing ?? 'not_found') === 'not_found'
        ? new ArtifactStoreError('not_found', 'artifact missing')
        : new ArtifactStoreError(
            'unavailable',
            `artifact ${operation} failed: storage path missing`,
          );
    case 'ENOSPC':
    case 'EDQUOT':
      return new ArtifactStoreError('storage_full', `artifact ${operation} failed: storage full`);
    case 'ELOOP':
      return new ArtifactStoreError(
        'unavailable',
        `artifact ${operation} refused: symbolic link in storage path`,
      );
    case undefined:
      return new ArtifactStoreError('unavailable', `artifact ${operation} failed`);
    default:
      return new ArtifactStoreError(
        'unavailable',
        `artifact ${operation} failed: ${code.replace(/[^A-Z0-9_]/gi, '').slice(0, 32)}`,
      );
  }
}
