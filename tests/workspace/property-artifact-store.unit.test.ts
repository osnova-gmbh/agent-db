import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ArtifactStoreError,
  wrapObjectStoreError,
} from '../../packages/artifact-store/src/errors.ts';
import {
  assertTenantId,
  tenantKeyPrefix,
} from '../../packages/artifact-store/src/tenant-prefix.ts';

const RUNS = { numRuns: 200, seed: 20260101 };
const HEX = '0123456789abcdef'.split('');

const hex = (n: number) => fc.string({ unit: fc.constantFrom(...HEX), minLength: n, maxLength: n });
const tenantId = fc.tuple(hex(8), hex(4), hex(4), hex(4), hex(12)).map((parts) => parts.join('-'));

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof ArtifactStoreError ? error.code : 'other';
  }
  return undefined;
}

describe('tenant scoping (property)', () => {
  it('canonical lowercase UUIDs are accepted and yield a single-tenant prefix', async () => {
    await fc.assert(
      fc.property(tenantId, (id) => {
        expect(codeOf(() => assertTenantId(id))).toBeUndefined();
        const prefix = tenantKeyPrefix(id);
        expect(prefix).toBe(`t/${id}/`);
        expect(prefix.endsWith('/')).toBe(true);
        expect(prefix.split('/').filter(Boolean)).toEqual(['t', id]);
      }),
      RUNS,
    );
  });

  it('distinct tenants never share a prefix or nest inside one another', async () => {
    await fc.assert(
      fc.property(tenantId, tenantId, (a, b) => {
        fc.pre(a !== b);
        expect(tenantKeyPrefix(a).startsWith(tenantKeyPrefix(b))).toBe(false);
        expect(tenantKeyPrefix(b).startsWith(tenantKeyPrefix(a))).toBe(false);
      }),
      RUNS,
    );
  });

  it('any mutation of a canonical UUID is rejected before storage is touched', async () => {
    await fc.assert(
      fc.property(
        tenantId,
        fc.constantFrom('/', '..', ' ', '\n', '\0', '%2e', 'A', '\\'),
        fc.nat(35),
        (id, junk, at) => {
          const candidates = [
            id.toUpperCase().replace(/[0-9]/g, '') === id.toUpperCase()
              ? `${id}${junk}`
              : id.toUpperCase(),
            `${junk}${id}`,
            `${id}${junk}`,
            id.slice(0, at) + junk + id.slice(at + 1),
            id.slice(0, at),
            id.replaceAll('-', ''),
          ].filter((candidate) => candidate !== id);
          for (const candidate of candidates) {
            expect(codeOf(() => assertTenantId(candidate))).toBe('invalid_config');
            expect(codeOf(() => tenantKeyPrefix(candidate))).toBe('invalid_config');
          }
        },
      ),
      RUNS,
    );
  });

  it('rejects every non-string value', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.constant(undefined),
          fc.array(fc.string()),
        ),
        (value) => {
          expect(codeOf(() => assertTenantId(value))).toBe('invalid_config');
        },
      ),
      RUNS,
    );
  });
});

describe('wrapObjectStoreError (property)', () => {
  const message = fc.string({ maxLength: 400 });

  it('is idempotent on ArtifactStoreError', async () => {
    const own = new ArtifactStoreError('not_found', 'x');
    expect(wrapObjectStoreError(own, 'fallback')).toBe(own);
  });

  it('maps not-found, precondition and storage signals to stable codes', async () => {
    await fc.assert(
      fc.property(message, (text) => {
        for (const code of ['NotFound', 'NoSuchKey']) {
          expect(
            wrapObjectStoreError(Object.assign(new Error(text), { Code: code }), 'f').code,
          ).toBe('not_found');
          expect(
            wrapObjectStoreError(Object.assign(new Error(text), { name: code }), 'f').code,
          ).toBe('not_found');
        }
        expect(wrapObjectStoreError({ $metadata: { httpStatusCode: 404 } }, 'f').code).toBe(
          'not_found',
        );
        expect(wrapObjectStoreError({ $metadata: { httpStatusCode: 412 } }, 'f').code).toBe(
          'fenced_delete',
        );
        expect(wrapObjectStoreError({ name: 'PreconditionFailed' }, 'f').code).toBe(
          'fenced_delete',
        );
        expect(wrapObjectStoreError({ $metadata: { httpStatusCode: 507 } }, 'f').code).toBe(
          'storage_full',
        );
        for (const code of [
          'InsufficientStorage',
          'XMinioStorageFull',
          'StorageFull',
          'QuotaExceeded',
        ]) {
          expect(wrapObjectStoreError({ Code: code.toLowerCase() }, 'f').code).toBe('storage_full');
          expect(wrapObjectStoreError({ name: code }, 'f').code).toBe('storage_full');
        }
        expect(wrapObjectStoreError({ Code: 'EntityTooLarge' }, 'f').code).toBe('size_exceeded');
        expect(wrapObjectStoreError({ name: 'EntityTooLarge' }, 'f').code).toBe('size_exceeded');
      }),
      RUNS,
    );
  });

  it('unknown failures become unavailable with a bounded, secret-free message', async () => {
    await fc.assert(
      fc.property(message, (text) => {
        const wrapped = wrapObjectStoreError(new Error(text), 'fallback');
        expect(wrapped).toBeInstanceOf(ArtifactStoreError);
        expect(wrapped.code).toBe('unavailable');
        expect(wrapped.message.length).toBeLessThanOrEqual(240);
      }),
      RUNS,
    );
    await fc.assert(
      fc.property(
        fc.constantFrom(
          'password',
          'secret_key',
          'access-key',
          'Authorization',
          'token',
          'credential',
        ),
        fc.constantFrom(':', '='),
        fc.stringMatching(/^[A-Za-z0-9]{4,20}$/),
        (label, sep, secret) => {
          const wrapped = wrapObjectStoreError(new Error(`boom ${label}${sep}${secret} end`), 'f');
          expect(wrapped.message).not.toContain(secret);
          expect(wrapped.message).toContain('[redacted]');
        },
      ),
      RUNS,
    );
  });

  it('non-Error inputs use the fallback message and never throw', async () => {
    await fc.assert(
      fc.property(fc.anything(), (value) => {
        const wrapped = wrapObjectStoreError(value, 'fallback text');
        expect(wrapped).toBeInstanceOf(ArtifactStoreError);
        expect(wrapped.message.length).toBeLessThanOrEqual(240);
      }),
      RUNS,
    );
    expect(wrapObjectStoreError(42, 'fallback text').message).toBe('fallback text');
  });
});

describe('artifact diagnostics', () => {
  it('bounds fallback text even when the original error has an empty message', () => {
    const text = 'x'.repeat(241);
    for (const input of [new Error(), null, { $metadata: undefined }]) {
      expect(wrapObjectStoreError(input, text)).toMatchObject({
        name: 'ArtifactStoreError',
        code: 'unavailable',
        message: 'x'.repeat(240),
      });
    }
  });

  it('preserves context around multiple redactions', () => {
    const error = new Error('start AccessKey = a secretkey:b token: z end');
    expect(wrapObjectStoreError(error, 'fallback').message).toBe(
      'start [redacted] [redacted] [redacted] end',
    );
  });

  it('maps exact store identifiers to stable diagnostics', () => {
    for (const [Code, message] of [
      ['NotFound', 'object missing'],
      ['PreconditionFailed', 'object changed before deletion'],
      ['StorageFull', 'object store has insufficient storage'],
      ['EntityTooLarge', 'artifact body exceeds object store limit'],
    ] as const) {
      expect(wrapObjectStoreError({ Code }, '').message).toBe(message);
    }
    expect(wrapObjectStoreError({ name: 'NoSuchKey' }, 'missing key').message).toBe('missing key');
    for (const Code of ['StorageFullExtra', 'OtherStorageFull']) {
      expect(wrapObjectStoreError({ Code }, 'fallback').code).toBe('unavailable');
      expect(
        wrapObjectStoreError({ Code, $metadata: { httpStatusCode: 507 } }, 'fallback').code,
      ).toBe('storage_full');
    }
  });

  it('requires a string even when a value can stringify to a UUID', () => {
    expect(() => assertTenantId(['00000000-0000-0000-0000-000000000000'])).toThrow(
      'tenant id must be a lowercase canonical UUID',
    );
  });
});
