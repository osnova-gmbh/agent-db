import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  globToPythonRegex,
  sha256Hex,
  toolPatternToPythonRegex,
} from '../../packages/hook-compiler/src/canonical.ts';

const RUNS = { numRuns: 200, seed: 20260101 };

const jsonValue = fc.jsonValue({ maxDepth: 4 });

/** Reorders object keys recursively using the supplied permutation seed. */
function shuffleKeys(value: unknown, rotate: number): unknown {
  if (Array.isArray(value)) return value.map((item) => shuffleKeys(item, rotate));
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value as object);
    const r = keys.length === 0 ? 0 : rotate % keys.length;
    const order = [...keys.slice(r), ...keys.slice(0, r)].reverse();
    const out: Record<string, unknown> = {};
    for (const key of order)
      out[key] = shuffleKeys((value as Record<string, unknown>)[key], rotate);
    return out;
  }
  return value;
}

/** Translates the Python regex dialect emitted by the compiler to a JS RegExp. */
function toJs(pattern: string, flags = ''): RegExp {
  return new RegExp(pattern, flags);
}

describe('canonicalJson (property)', () => {
  it('is independent of object key insertion order', async () => {
    await fc.assert(
      fc.property(jsonValue, fc.nat(7), (value, rotate) => {
        expect(canonicalJson(shuffleKeys(value, rotate))).toBe(canonicalJson(value));
      }),
      RUNS,
    );
  });

  it('round-trips through JSON.parse to an equivalent value', async () => {
    await fc.assert(
      fc.property(jsonValue, (value) => {
        const text = canonicalJson(value);
        expect(canonicalJson(JSON.parse(text))).toBe(text);
        expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(value)));
      }),
      RUNS,
    );
  });

  it('emits no insignificant whitespace and sorted keys', async () => {
    await fc.assert(
      fc.property(
        fc.dictionary(
          fc.string({ maxLength: 6 }).map((k) => 'k' + k),
          fc.integer(),
          { minKeys: 2 },
        ),
        (record) => {
          const parsedKeys = Object.keys(JSON.parse(canonicalJson(record)) as object);
          const sorted = [...parsedKeys].sort();
          expect(parsedKeys).toEqual(sorted);
          expect(canonicalJson(record)).toBe(
            `{${sorted.map((k) => `${JSON.stringify(k)}:${JSON.stringify(record[k])}`).join(',')}}`,
          );
        },
      ),
      RUNS,
    );
  });

  it('omits undefined properties and rejects undefined array elements', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 6 }), fc.integer(), (key, n) => {
        expect(canonicalJson({ [key]: undefined, z: n })).toBe(canonicalJson({ z: n }));
        expect(() => canonicalJson([n, undefined])).toThrow(TypeError);
      }),
      RUNS,
    );
  });

  it('rejects non-finite numbers and unsupported values', async () => {
    for (const bad of [Number.NaN, Infinity, -Infinity]) {
      expect(() => canonicalJson(bad)).toThrow(RangeError);
      expect(() => canonicalJson([bad])).toThrow(RangeError);
    }
    for (const bad of [1n, Symbol('x'), () => 1, new Date(0), new Map(), Object.create({ a: 1 })]) {
      expect(() => canonicalJson(bad)).toThrow(TypeError);
    }
    expect(canonicalJson(-0)).toBe('0');
    expect(canonicalJson(Object.create(null))).toBe('{}');
    expect(canonicalJson(null)).toBe('null');
    expect(canonicalJson(true)).toBe('true');
    expect(canonicalJson(false)).toBe('false');
  });

  it('distinguishes values that differ', async () => {
    await fc.assert(
      fc.property(jsonValue, jsonValue, (a, b) => {
        fc.pre(JSON.stringify(shuffleKeys(a, 0)) !== undefined);
        const same = canonicalJson(a) === canonicalJson(b);
        expect(same).toBe(JSON.stringify(sortDeep(a)) === JSON.stringify(sortDeep(b)));
      }),
      RUNS,
    );
  });
});

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort())
      out[key] = sortDeep((value as Record<string, unknown>)[key]);
    return out;
  }
  return value;
}

describe('sha256Hex (property)', () => {
  it('returns 64 lowercase hex chars and agrees for string and byte input', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 64 }), (text) => {
        const digest = sha256Hex(text);
        expect(digest).toMatch(/^[0-9a-f]{64}$/);
        expect(sha256Hex(new TextEncoder().encode(text))).toBe(digest);
      }),
      RUNS,
    );
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});

describe('glob compilation (property)', () => {
  const segment = fc.string({
    unit: fc.constantFrom(...'abcXYZ019_-.()[]{}+^$|'.split('')),
    minLength: 1,
    maxLength: 8,
  });

  it('a literal glob matches only itself', async () => {
    await fc.assert(
      fc.property(fc.array(segment, { minLength: 1, maxLength: 4 }), segment, (parts, extra) => {
        const path = parts.join('/');
        const re = toJs(globToPythonRegex(path));
        expect(re.test(path)).toBe(true);
        expect(re.test(`${path}${extra}`)).toBe(false);
        expect(re.test(`${extra}${path}`)).toBe(false);
      }),
      RUNS,
    );
  });

  it('single star stays inside one segment; double star crosses segments', async () => {
    await fc.assert(
      fc.property(segment, segment, segment, (dir, a, b) => {
        const star = toJs(globToPythonRegex(`${dir}/*`));
        expect(star.test(`${dir}/${a}`)).toBe(true);
        expect(star.test(`${dir}/${a}/${b}`)).toBe(false);
        const deep = toJs(globToPythonRegex(`${dir}/**`));
        expect(deep.test(dir)).toBe(true);
        expect(deep.test(`${dir}/${a}`)).toBe(true);
        expect(deep.test(`${dir}/${a}/${b}`)).toBe(true);
        const mid = toJs(globToPythonRegex(`**/${b}`));
        expect(mid.test(b)).toBe(true);
        expect(mid.test(`${a}/${dir}/${b}`)).toBe(true);
        const q = toJs(globToPythonRegex(`${dir}/?`));
        expect(q.test(`${dir}/x`)).toBe(true);
        expect(q.test(`${dir}/`)).toBe(false);
        expect(q.test(`${dir}/xy`)).toBe(false);
      }),
      RUNS,
    );
  });

  it('normalizes backslashes and surrounding whitespace', async () => {
    await fc.assert(
      fc.property(segment, segment, (a, b) => {
        expect(globToPythonRegex(`  ${a}\\${b}  `)).toBe(globToPythonRegex(`${a}/${b}`));
        expect(globToPythonRegex(a).startsWith('^')).toBe(true);
        expect(globToPythonRegex(a).endsWith('$')).toBe(true);
      }),
      RUNS,
    );
  });

  it('tool patterns are anchored; star spans anything, question mark one char', async () => {
    await fc.assert(
      fc.property(segment, segment, (a, b) => {
        const lit = toJs(toolPatternToPythonRegex(a), 'i');
        expect(lit.test(a)).toBe(true);
        expect(lit.test(a.toUpperCase())).toBe(true);
        expect(lit.test(`${a}${b}`)).toBe(false);
        const star = toJs(toolPatternToPythonRegex(`${a}*`), 'i');
        expect(star.test(`${a}${b}/anything`)).toBe(true);
        const q = toJs(toolPatternToPythonRegex(`${a}?`), 'i');
        expect(q.test(`${a}z`)).toBe(true);
        expect(q.test(a)).toBe(false);
        expect(q.test(`${a}zz`)).toBe(false);
        expect(toolPatternToPythonRegex(`  ${a}  `)).toBe(toolPatternToPythonRegex(a));
      }),
      RUNS,
    );
  });
});

it('accepts null-prototype records and distinguishes invalid JSON values', () => {
  expect(canonicalJson(Object.assign(Object.create(null), { a: 1 }))).toBe('{"a":1}');
  expect(() => canonicalJson([undefined])).toThrow(
    'canonicalJson does not permit undefined array elements',
  );
  expect(() => canonicalJson(Infinity)).toThrow('canonicalJson does not permit non-finite numbers');
  expect(() => canonicalJson(new Date(0))).toThrow('canonicalJson only accepts plain objects');
  expect(() => canonicalJson(1n)).toThrow('canonicalJson does not support values of type bigint');
});

it('distinguishes rooted, embedded and terminal recursive globs', () => {
  const root = toJs(globToPythonRegex('/**'));
  expect(root.test('/')).toBe(true);
  expect(root.test('')).toBe(false);
  expect(root.test('relative')).toBe(false);
  const nested = toJs(globToPythonRegex('src/**/a.ts'));
  expect(nested.test('src/a.ts')).toBe(true);
  expect(nested.test('src/lib/a.ts')).toBe(true);
  expect(nested.test('src/lib/b.ts')).toBe(false);
  expect(nested.test('src/aXts')).toBe(false);
  expect(toJs(globToPythonRegex('a**z')).test('a/b/cz')).toBe(true);
  expect(toJs(toolPatternToPythonRegex('read.v1')).test('readXv1')).toBe(false);
});
