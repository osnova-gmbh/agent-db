import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCaseBoundedStateInput } from '../../packages/contracts/src/case-bounded-state-parse.ts';
import { CASE_TYPE_LIMITS as limits } from '../../packages/contracts/src/case-type-types.ts';
import { verifyAppliedSet } from '../../packages/db-core/src/migration/runner.ts';
import { parseBearerAuthorization } from '../../packages/deployment/src/auth/bearer.ts';
import { redactAuthMessage } from '../../packages/deployment/src/auth/errors.ts';

const runs = { seed: 20260101, numRuns: 100 };

describe('bounded case state', () => {
  const state = (values: unknown) => ({ stateVersion: 2, values });
  const fields = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, i]));

  it('preserves scalars at the final depth and optional timestamp presence', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.boolean(),
          fc.constant(null),
          fc.double({ noNaN: true, noDefaultInfinity: true }),
          fc.string(),
        ),
        (leaf) => {
          const input = state({ items: [{ nested: [leaf] }] });
          expect(parseCaseBoundedStateInput(structuredClone(input))).toStrictEqual(input);
        },
      ),
      runs,
    );
    const input = {
      ...state({ bounds: [-Number.MAX_VALUE, Number.MAX_VALUE] }),
      updatedAt: '2026-01-01T00:00:00Z',
    };
    expect(parseCaseBoundedStateInput(structuredClone(input))).toStrictEqual(input);
  });

  it('requires a positive 32-bit state version even when values are empty', () => {
    for (const stateVersion of [1, 2_147_483_647]) {
      expect(parseCaseBoundedStateInput({ stateVersion, values: {} })).toStrictEqual({
        stateVersion,
        values: {},
      });
    }
    for (const stateVersion of [undefined, 0, 1.5, 2_147_483_648]) {
      expect(() => parseCaseBoundedStateInput({ stateVersion, values: {} })).toThrow(
        /^validation_failed$/,
      );
    }
  });

  it('rejects unknown state fields', () => {
    expect(() => parseCaseBoundedStateInput({ ...state({}), extra: true })).toThrow(
      /^validation_failed$/,
    );
  });

  it('accepts inclusive size limits at the root and within values', () => {
    const full = fields(limits.maxStateProperties);
    for (const values of [
      full,
      {
        full,
        items: Array(limits.maxStateArrayItems).fill(true),
        text: 'a'.repeat(limits.maxStateStringLength),
      },
    ]) {
      expect(parseCaseBoundedStateInput(state(structuredClone(values)))).toStrictEqual(
        state(values),
      );
    }
  });

  it('rejects invalid keys, non-finite numbers, oversized values and empty containers at leaf depth', () => {
    const oversized = fields(limits.maxStateProperties + 1);
    for (const values of [
      oversized,
      { oversized },
      { 'bad-key': true },
      { nested: { 'bad-key': false } },
      { items: Array(limits.maxStateArrayItems + 1).fill(null) },
      { text: 'a'.repeat(limits.maxStateStringLength + 1) },
      ...[NaN, Infinity, -Infinity, [], {}].map((leaf) => ({ items: [{ nested: [leaf] }] })),
    ]) {
      expect(() => parseCaseBoundedStateInput(state(values))).toThrow(/^validation_failed$/);
    }
  });
});

describe('bearer authorization', () => {
  it('redacts opaque credentials even when their values are ordinary words', () => {
    expect(redactAuthMessage('Bearer abc123')).toBe('[redacted]');
    expect(redactAuthMessage('Bearer scheme and bearer token')).toBe('[redacted] and [redacted]');
  });

  it('accepts a single non-whitespace character after the separator', () => {
    expect(parseBearerAuthorization('Bearer X')).toBe('X');
  });

  it('preserves token case and accepts the inclusive size limit', () => {
    const token = 'Ab'.repeat(8192);
    expect(parseBearerAuthorization('  bEaReR \t' + token + '  ')).toBe(token);
  });

  it.each([
    [undefined, 'missing authorization header'],
    ['', 'missing authorization header'],
    ['Basic abc', 'authorization scheme must be Bearer'],
    ['Bearer   ', 'authorization scheme must be Bearer'],
    ['Bearer', 'authorization scheme must be Bearer'],
    ['Bearerabc', 'authorization scheme must be Bearer'],
    ['Bearer a b', 'authorization scheme must be Bearer'],
    ['Other Bearer abc', 'authorization scheme must be Bearer'],
    ['Bearer ' + 'a'.repeat(16385), 'access token exceeds size limit'],
  ] as const)('reports the expected authentication error for case %#', (header, message) => {
    expect(() => parseBearerAuthorization(header)).toThrow(
      expect.objectContaining({ name: 'AuthError', code: 'authentication_required', message }),
    );
  });
});

describe('migration ledger', () => {
  const migrations = ['01', '02', '03', '04'].map((day) => {
    const version = '202601' + day + '000000';
    const slug = 'change' + day;
    const identity = version + '__' + slug;
    const filename = identity + '.sql';
    const sha256 = day.repeat(32);
    return { version, slug, identity, filename, path: filename, sha256, digest: sha256 };
  });

  // Applied rows come from the ledger independently of the discovered files.
  function appliedRow({
    version,
    slug,
    sha256,
  }: Pick<(typeof migrations)[number], 'version' | 'slug' | 'sha256'>) {
    return { version, slug, sha256, identity: version + '__' + slug, digest: sha256 };
  }

  it('returns only pending migrations in timestamp order across discovery and application orders', async () => {
    const permutation = fc.shuffledSubarray(migrations, { minLength: 4 });
    await fc.assert(
      fc.property(permutation, fc.shuffledSubarray(migrations), (files, applied) => {
        const rows = applied.map(appliedRow);
        const versions = new Set(rows.map((row) => row.version));
        const expected = migrations.filter((m) => !versions.has(m.version));
        expect(verifyAppliedSet(structuredClone(files), rows)).toStrictEqual(expected);
      }),
      runs,
    );
  });

  it('keeps a later version pending even when it repeats the same slug and checksum', () => {
    const first = migrations[0]!;
    const version = migrations[1]!.version;
    const identity = version + '__' + first.slug;
    const filename = identity + '.sql';
    const later = { ...first, version, identity, filename, path: filename };
    expect(verifyAppliedSet([{ ...later }, first], [appliedRow(first)])).toStrictEqual([later]);
  });

  it('identifies each independent mismatch after a valid applied row', () => {
    for (const change of [
      { version: '20270101000000' },
      { slug: 'renamed' },
      { sha256: 'f'.repeat(64) },
    ]) {
      const row = appliedRow({ ...migrations[1]!, ...change });
      const identity = row.version + '__' + row.slug;
      expect(() => verifyAppliedSet(migrations, [appliedRow(migrations[0]!), row])).toThrow(
        expect.objectContaining({
          code: 'CHECKSUM',
          exitCode: 5,
          identity,
          digest: row.sha256,
          message: 'applied migration mismatch at ' + identity,
        }),
      );
    }
  });
});
