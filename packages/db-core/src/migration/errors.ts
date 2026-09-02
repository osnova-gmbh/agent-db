/**
 * Typed migration-input failures.
 *
 * Filename grammar (quoted from this Slice A corpus contract; Proposal 012
 * requires immutable checksummed SQL but does not name a regex):
 *   ^(\d{6})__([a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.sql$
 * Sequence is a unique slot from 000001 through 999999. Gaps are reserved and
 * valid; discovery executes populated slots in ascending numeric order.
 *
 * Exit mapping used by later migrator CLI (this module is side-effect free):
 *   0 success
 *   2 MALFORMED
 *   3 DUPLICATE
 *   4 SEQUENCE
 *   5 CHECKSUM
 *   6 LOCK
 *   7 CONFIG
 *   8 UNEXPECTED
 */
export const MIGRATION_EXIT = {
  success: 0,
  MALFORMED: 2,
  DUPLICATE: 3,
  SEQUENCE: 4,
  CHECKSUM: 5,
  LOCK: 6,
  CONFIG: 7,
  UNEXPECTED: 8,
} as const;

export type MigrationErrorCode = Exclude<keyof typeof MIGRATION_EXIT, 'success'>;

export type MigrationErrorSafe = {
  code: MigrationErrorCode;
  exitCode: number;
  message: string;
  identity?: string;
  digest?: string;
};

export class MigrationInputError extends Error {
  readonly code: MigrationErrorCode;
  readonly exitCode: number;
  readonly identity?: string;
  readonly digest?: string;

  constructor(
    code: MigrationErrorCode,
    message: string,
    extras: { identity?: string; digest?: string } = {},
  ) {
    super(message);
    this.name = 'MigrationInputError';
    this.code = code;
    this.exitCode = MIGRATION_EXIT[code];
    if (extras.identity) {
      this.identity = extras.identity;
    }
    if (extras.digest) {
      this.digest = extras.digest;
    }
  }

  toSafeJSON(): MigrationErrorSafe {
    const safe: MigrationErrorSafe = {
      code: this.code,
      exitCode: this.exitCode,
      message: this.message,
    };
    if (this.identity) {
      safe.identity = this.identity;
    }
    if (this.digest) {
      safe.digest = this.digest;
    }
    return safe;
  }
}

export function redactMigrationText(text: string): string {
  return text
    .replace(/postgres:\/\/[^\s]+/gi, 'postgres://REDACTED')
    .replace(/password\s*=\s*\S+/gi, 'password=REDACTED');
}
