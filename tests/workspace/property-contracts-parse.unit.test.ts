import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES, isErrorCode } from '../../packages/contracts/src/errors.ts';
import {
  NORMALIZED_CODE_MAX_LENGTH,
  parseNormalizedCode,
  parseNormalizedCodeField,
} from '../../packages/contracts/src/normalized-code.ts';
import {
  SHA256,
  SLUG,
  asRecord,
  optionalString,
  rejectCallerIdentity,
  requireInteger,
  requireNonNegativeInteger,
  requireString,
} from '../../packages/contracts/src/parse.ts';

const RUNS = { numRuns: 200, seed: 20260101 };
const LOWER = 'abcdefghijklmnopqrstuvwxyz'.split('');
const CODE_TAIL = [...LOWER, ...'0123456789_'.split('')];

const validCode = fc
  .tuple(
    fc.constantFrom(...LOWER),
    fc.array(fc.constantFrom(...CODE_TAIL), { maxLength: NORMALIZED_CODE_MAX_LENGTH - 1 }),
  )
  .map(([head, tail]) => head + tail.join(''));

function rejects(fn: () => unknown, message = 'validation_failed'): boolean {
  try {
    fn();
  } catch (error) {
    return error instanceof Error && error.message === message;
  }
  return false;
}

describe('contract parse helpers (property)', () => {
  it('accepts every well-formed normalized code unchanged', async () => {
    await fc.assert(
      fc.property(validCode, (code) => {
        expect(parseNormalizedCode(code)).toBe(code);
        expect(parseNormalizedCodeField({ k: code }, 'k')).toBe(code);
      }),
      RUNS,
    );
  });

  it('rejects normalized codes that are too long, padded or malformed', async () => {
    await fc.assert(
      fc.property(validCode, fc.constantFrom(' ', '\n', '\t'), (code, pad) => {
        expect(rejects(() => parseNormalizedCode(pad + code))).toBe(true);
        expect(rejects(() => parseNormalizedCode(code + pad))).toBe(true);
        expect(rejects(() => parseNormalizedCode(code + 'A'))).toBe(true);
        expect(rejects(() => parseNormalizedCode('1' + code))).toBe(true);
        expect(rejects(() => parseNormalizedCode('_' + code))).toBe(true);
      }),
      RUNS,
    );
    expect(rejects(() => parseNormalizedCode(''))).toBe(true);
    expect(rejects(() => parseNormalizedCode('a'.repeat(NORMALIZED_CODE_MAX_LENGTH + 1)))).toBe(
      true,
    );
    expect(parseNormalizedCode('a'.repeat(NORMALIZED_CODE_MAX_LENGTH))).toHaveLength(
      NORMALIZED_CODE_MAX_LENGTH,
    );
  });

  it('only returns normalized codes that match the published pattern', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (text) => {
        try {
          const parsed = parseNormalizedCode(text);
          expect(parsed).toBe(text);
          expect(/^[a-z][a-z0-9_]{0,127}$/.test(parsed)).toBe(true);
        } catch (error) {
          expect((error as Error).message).toBe('validation_failed');
        }
      }),
      RUNS,
    );
  });

  it('rejects non-string and missing normalized code fields', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), fc.array(fc.string())),
        (raw) => {
          expect(rejects(() => parseNormalizedCodeField({ k: raw }, 'k'))).toBe(true);
        },
      ),
      RUNS,
    );
    expect(rejects(() => parseNormalizedCodeField({}, 'k'))).toBe(true);
    expect(rejects(() => parseNormalizedCodeField({ k: '' }, 'k'))).toBe(true);
  });

  it('asRecord accepts plain objects only', async () => {
    await fc.assert(
      fc.property(fc.dictionary(fc.string({ maxLength: 8 }), fc.integer()), (record) => {
        expect(asRecord(record)).toBe(record);
      }),
      RUNS,
    );
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.array(fc.integer()),
        ),
        (value) => {
          expect(rejects(() => asRecord(value))).toBe(true);
        },
      ),
      RUNS,
    );
    expect(rejects(() => asRecord(undefined))).toBe(true);
  });

  it('requireString trims, and optionalString agrees except for absence', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (text) => {
        const blank = text.trim().length === 0;
        if (blank) {
          expect(rejects(() => requireString({ k: text }, 'k'))).toBe(true);
          expect(rejects(() => optionalString({ k: text }, 'k'))).toBe(true);
        } else {
          expect(requireString({ k: text }, 'k')).toBe(text.trim());
          expect(optionalString({ k: text }, 'k')).toBe(text.trim());
        }
        expect(optionalString({}, 'k')).toBeUndefined();
        expect(rejects(() => requireString({}, 'k'))).toBe(true);
      }),
      RUNS,
    );
    await fc.assert(
      fc.property(fc.oneof(fc.integer(), fc.boolean(), fc.constant(null)), (raw) => {
        expect(rejects(() => requireString({ k: raw }, 'k'))).toBe(true);
        expect(rejects(() => optionalString({ k: raw }, 'k'))).toBe(true);
      }),
      RUNS,
    );
  });

  it('integer bounds: requireInteger needs >= 1, requireNonNegativeInteger needs >= 0', async () => {
    await fc.assert(
      fc.property(fc.integer(), (n) => {
        if (n >= 1) expect(requireInteger({ k: n }, 'k')).toBe(n);
        else expect(rejects(() => requireInteger({ k: n }, 'k'))).toBe(true);
        if (n >= 0) expect(requireNonNegativeInteger({ k: n }, 'k')).toBe(n);
        else expect(rejects(() => requireNonNegativeInteger({ k: n }, 'k'))).toBe(true);
      }),
      RUNS,
    );
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.double({ noInteger: true, noNaN: true, noDefaultInfinity: true }),
          fc.constantFrom(Number.NaN, Infinity, -Infinity),
          fc.string(),
          fc.constant(null),
        ),
        (raw) => {
          expect(rejects(() => requireInteger({ k: raw }, 'k'))).toBe(true);
          expect(rejects(() => requireNonNegativeInteger({ k: raw }, 'k'))).toBe(true);
        },
      ),
      RUNS,
    );
  });

  it('rejectCallerIdentity refuses tenant and principal injection in any record', async () => {
    const noIdentity = fc.dictionary(
      fc.string({ maxLength: 8 }).filter((key) => key !== 'tenantId' && key !== 'principalId'),
      fc.anything(),
    );
    await fc.assert(
      fc.property(noIdentity, (record) => {
        expect(() => rejectCallerIdentity(record)).not.toThrow();
        for (const key of ['tenantId', 'principalId']) {
          expect(
            rejects(
              () => rejectCallerIdentity({ ...record, [key]: 'x' }),
              'tenant_scope_violation',
            ),
          ).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it('SLUG and SHA256 patterns are anchored and exact', async () => {
    const slug = fc
      .tuple(
        fc.constantFrom(...LOWER),
        fc.array(fc.constantFrom(...[...LOWER, ...'0123456789-'.split('')]), {
          minLength: 1,
          maxLength: 62,
        }),
      )
      .map(([h, t]) => h + t.join(''));
    await fc.assert(
      fc.property(slug, (value) => {
        expect(SLUG.test(value)).toBe(true);
        expect(SLUG.test(`${value}\n`)).toBe(false);
        expect(SLUG.test(`x${value}x`.toUpperCase())).toBe(false);
      }),
      RUNS,
    );
    expect(SLUG.test('a')).toBe(false);
    expect(SLUG.test('a'.repeat(64))).toBe(false);
    await fc.assert(
      fc.property(
        fc.string({
          unit: fc.constantFrom(...'0123456789abcdefABCDEF'.split('')),
          minLength: 64,
          maxLength: 64,
        }),
        (hex) => {
          const lower = hex.toLowerCase();
          expect(SHA256.test(lower)).toBe(true);
          expect(SHA256.test(`${lower}0`)).toBe(false);
          expect(SHA256.test(lower.slice(1))).toBe(false);
          if (lower !== lower.toUpperCase()) expect(SHA256.test(lower.toUpperCase())).toBe(false);
        },
      ),
      RUNS,
    );
  });

  it('isErrorCode is true exactly for the declared codes', async () => {
    for (const code of ERROR_CODES) expect(isErrorCode(code)).toBe(true);
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
    await fc.assert(
      fc.property(fc.string({ maxLength: 30 }), (text) => {
        expect(isErrorCode(text)).toBe((ERROR_CODES as readonly string[]).includes(text));
      }),
      RUNS,
    );
  });
});

it('accepts inclusive integer minima and rejects fractional numbers above them', () => {
  expect(requireInteger({ n: 1 }, 'n')).toBe(1);
  expect(requireNonNegativeInteger({ n: 0 }, 'n')).toBe(0);
  for (const parse of [requireInteger, requireNonNegativeInteger]) {
    expect(() => parse({ n: 1.5 }, 'n')).toThrow(/^validation_failed$/);
  }
});

it('checks normalized code boundaries through both entry points', () => {
  const longest = 'a'.repeat(128);
  expect(parseNormalizedCodeField({ code: longest }, 'code')).toBe(longest);
  for (const code of ['', longest + 'a', ' padded', null, 42, ['valid']]) {
    expect(() => parseNormalizedCodeField({ code }, 'code')).toThrow(/^validation_failed$/);
    expect(() => parseNormalizedCode(code as string)).toThrow(/^validation_failed$/);
  }
});
