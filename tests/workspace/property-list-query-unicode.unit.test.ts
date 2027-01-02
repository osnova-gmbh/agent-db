import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  parseListExperimentsQuery,
  parseListLearningsQuery,
} from '../../packages/contracts/src/evolution-parse.ts';
import { EVOLUTION_LIMITS } from '../../packages/contracts/src/evolution-types.ts';
import {
  MAX_QUEUE_CLEANUP_PAGE,
  parseDeadOutboundListQuery,
  parseDeadQueueListQuery,
  parseQueueCleanupRequest,
} from '../../packages/contracts/src/queue-cleanup.ts';
import { requireExactNonBlankString } from '../../packages/contracts/src/signal-exact-string.ts';
import { parseListSignalsQuery } from '../../packages/contracts/src/signal-v2-parse.ts';
import { SIGNAL_V2_LIMITS } from '../../packages/contracts/src/signal-v2-types.ts';
import {
  assertStorableJsonText,
  isStorableText,
} from '../../packages/contracts/src/storable-text.ts';

const RUNS = { numRuns: 300, seed: 20270102 };
const ROLES = ['worker', 'orchestrator', 'owner', 'auditor'] as const;

/** Any sequence of UTF-16 code units, lone surrogates and U+0000 included. */
const codeUnits = fc
  .array(
    fc.oneof(
      fc.integer({ min: 0, max: 0xffff }),
      fc.integer({ min: 0xd800, max: 0xdfff }),
      fc.constant(0),
    ),
    { maxLength: 24 },
  )
  .map((units) => String.fromCharCode(...units));

function rejects(fn: () => unknown, prefix = 'validation_failed'): boolean {
  try {
    fn();
  } catch (error) {
    return error instanceof Error && error.message.startsWith(prefix);
  }
  return false;
}

/** Reference oracle: UTF-8 round trip is the identity exactly for well-formed UTF-16. */
function storableOracle(text: string): boolean {
  return !text.includes('\u0000') && Buffer.from(text, 'utf8').toString('utf8') === text;
}

function jsonOracle(value: unknown): boolean {
  if (typeof value === 'string') return storableOracle(value);
  if (Array.isArray(value)) return value.every(jsonOracle);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).every(([key, item]) => storableOracle(key) && jsonOracle(item));
  }
  return true;
}

describe('storable text (property)', () => {
  it('isStorableText agrees with the UTF-8 round-trip oracle on arbitrary code units', async () => {
    await fc.assert(
      fc.property(codeUnits, (text) => {
        expect(isStorableText(text)).toBe(storableOracle(text));
      }),
      RUNS,
    );
  });

  it('accepts every well-formed string without U+0000, astral planes included', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 40 }), (text) => {
        fc.pre(!text.includes('\u0000'));
        expect(isStorableText(text)).toBe(true);
      }),
      RUNS,
    );
    for (const text of [
      '😀',
      'e\u0301',
      '\u{10ffff}',
      '\ufeff',
      '\ud83d\ude00x',
      'x\udbff\udfff',
    ]) {
      expect(isStorableText(text)).toBe(true);
    }
    for (const text of ['\u0000', 'a\u0000', '\ud800', '\udfff', '\ude00\ud83d', 'x\ud83d']) {
      expect(isStorableText(text)).toBe(false);
    }
  });

  it('assertStorableJsonText rejects exactly the values with an unstorable key or string', async () => {
    const tree = fc.letrec((tie) => ({
      node: fc.oneof(
        { depthSize: 'small' },
        codeUnits,
        fc.integer(),
        fc.boolean(),
        fc.constant(null),
        fc.array(tie('node'), { maxLength: 4 }),
        fc.dictionary(codeUnits, tie('node'), { maxKeys: 4 }),
      ),
    })).node;
    await fc.assert(
      fc.property(tree, (value) => {
        if (jsonOracle(value)) expect(() => assertStorableJsonText(value)).not.toThrow();
        else expect(rejects(() => assertStorableJsonText(value))).toBe(true);
      }),
      RUNS,
    );
  });

  it('survives nesting deeper than the call stack without a RangeError', () => {
    const depth = 200_000;
    const clean = JSON.parse('['.repeat(depth) + '"ok"' + ']'.repeat(depth)) as unknown;
    expect(() => assertStorableJsonText(clean)).not.toThrow();
    const dirty = JSON.parse('['.repeat(depth) + '"\\u0000"' + ']'.repeat(depth)) as unknown;
    expect(rejects(() => assertStorableJsonText(dirty))).toBe(true);
  });

  it('checks keys as well as values, including JSON-escaped lone surrogates', () => {
    expect(rejects(() => assertStorableJsonText(JSON.parse('{"\\ud800":1}')))).toBe(true);
    expect(rejects(() => assertStorableJsonText(JSON.parse('{"a":["\\udc00"]}')))).toBe(true);
    expect(() => assertStorableJsonText(JSON.parse('{"\\ud83d\\ude00":"\\u00e9"}'))).not.toThrow();
  });
});

describe('list limits and cursors in contract parsers (property)', () => {
  const listParsers = [
    [
      'signals',
      (limit: unknown) => parseListSignalsQuery({ role: 'owner', limit }),
      SIGNAL_V2_LIMITS,
    ],
    ['learnings', (limit: unknown) => parseListLearningsQuery({ limit }), EVOLUTION_LIMITS],
    ['experiments', (limit: unknown) => parseListExperimentsQuery({ limit }), EVOLUTION_LIMITS],
  ] as const;

  it.each(listParsers)(
    '%s: accepts an integer limit exactly within [1, max]',
    async (_n, parse, limits) => {
      await fc.assert(
        fc.property(fc.integer({ min: -10, max: limits.maxListLimit + 10 }), (limit) => {
          if (limit >= 1 && limit <= limits.maxListLimit) expect(parse(limit).limit).toBe(limit);
          else expect(rejects(() => parse(limit))).toBe(true);
        }),
        RUNS,
      );
      expect(parse(undefined).limit).toBe(limits.defaultListLimit);
    },
  );

  it.each(listParsers)(
    '%s: rejects non-integer, string and non-finite limits',
    async (_n, parse) => {
      await fc.assert(
        fc.property(
          fc.oneof(
            fc.double({ noInteger: true, noNaN: true, noDefaultInfinity: true }),
            fc.constantFrom(Number.NaN, Infinity, -Infinity, '10', true, null, [10], { limit: 1 }),
          ),
          (limit) => {
            expect(rejects(() => parse(limit))).toBe(true);
          },
        ),
        RUNS,
      );
    },
  );

  it('signals: cursorRecordedAt is a calendar-valid UTC timestamp or rejected', async () => {
    const accepted = parseListSignalsQuery({
      role: 'owner',
      cursorRecordedAt: '2024-02-29T23:59:59.123456Z',
    });
    expect(accepted.cursorRecordedAt).toBe('2024-02-29T23:59:59.123456Z');
    for (const cursor of [
      '2023-02-29T00:00:00Z',
      '2024-01-01T00:00:00+00:00',
      '2024-01-01 00:00:00Z',
      '２０２４-01-01T00:00:00Z',
      '2024-01-01T00:00:00Z\u0000',
      '',
      1_704_067_200_000,
    ]) {
      expect(
        rejects(() => parseListSignalsQuery({ role: 'owner', cursorRecordedAt: cursor })),
      ).toBe(true);
    }
  });

  it('signals: cursorSignalId is a UUID and only travels with cursorRecordedAt', async () => {
    const at = '2026-06-01T10:00:00.123456Z';
    await fc.assert(
      fc.property(fc.uuid(), (id) => {
        expect(
          parseListSignalsQuery({ role: 'owner', cursorRecordedAt: at, cursorSignalId: id }),
        ).toMatchObject({ cursorRecordedAt: at, cursorSignalId: id });
        expect(rejects(() => parseListSignalsQuery({ role: 'owner', cursorSignalId: id }))).toBe(
          true,
        );
      }),
      RUNS,
    );
    for (const id of ['', 'not-a-uuid', '00000000-0000-0000-0000-000000000000', 7, null]) {
      expect(
        rejects(() =>
          parseListSignalsQuery({ role: 'owner', cursorRecordedAt: at, cursorSignalId: id }),
        ),
      ).toBe(true);
    }
    expect(parseListSignalsQuery({ role: 'owner', cursorRecordedAt: at })).not.toHaveProperty(
      'cursorSignalId',
    );
  });

  it('signals: filter enums match exactly, with no case folding, padding or lookalikes', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...ROLES),
        fc.constantFrom(' ', '\u00a0', '\u200b', '\ufeff'),
        (role, pad) => {
          expect(parseListSignalsQuery({ role }).role).toBe(role);
          expect(rejects(() => parseListSignalsQuery({ role: role.toUpperCase() }))).toBe(true);
          expect(rejects(() => parseListSignalsQuery({ role: pad + role }))).toBe(true);
          expect(rejects(() => parseListSignalsQuery({ role: role + pad }))).toBe(true);
        },
      ),
      RUNS,
    );
    // Cyrillic "о" looks like Latin "o".
    expect(rejects(() => parseListSignalsQuery({ role: '\u043ewner' }))).toBe(true);
    expect(rejects(() => parseListSignalsQuery({ role: 'owner', status: 'Active' }))).toBe(true);
  });

  it('queue cleanup pages admit a canonical decimal limit up to the page bound only', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.integer({ min: 0, max: 600 }).map(String), codeUnits), (limit) => {
        const canonical =
          /^[1-9][0-9]{0,2}$/.test(limit) && Number(limit) <= MAX_QUEUE_CLEANUP_PAGE;
        for (const parse of [parseDeadQueueListQuery, parseDeadOutboundListQuery]) {
          if (canonical) expect(parse({ limit }).limit).toBe(Number(limit));
          else expect(rejects(() => parse({ limit }), 'validation_failed:limit')).toBe(true);
        }
      }),
      RUNS,
    );
    for (const limit of ['0x10', '1e2', ' 7', '7 ', '+7', '07', '7.0', '٧']) {
      expect(rejects(() => parseDeadQueueListQuery({ limit }))).toBe(true);
    }
  });

  it('queue cleanup pages take only lower-case canonical UUID cursors and known keys', async () => {
    await fc.assert(
      fc.property(fc.uuid(), codeUnits, (uuid, junk) => {
        expect(parseDeadQueueListQuery({ after: uuid }).after).toBe(uuid);
        if (uuid !== uuid.toUpperCase()) {
          expect(rejects(() => parseDeadQueueListQuery({ after: uuid.toUpperCase() }))).toBe(true);
        }
        expect(rejects(() => parseDeadQueueListQuery({ after: uuid + junk + ' ' }))).toBe(true);
        fc.pre(!['definition_id', 'limit', 'after'].includes(junk));
        expect(rejects(() => parseDeadQueueListQuery({ [junk]: '1' }))).toBe(true);
      }),
      RUNS,
    );
    expect(
      rejects(() => parseDeadOutboundListQuery({ after: '00000000-0000-4000-8000-000000000000' })),
    ).toBe(true);
  });

  it('queue cleanup reasons are trimmed and bounded by UTF-16 length', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'grapheme', maxLength: 30 }), (reason) => {
        const trimmed = reason.trim();
        if (trimmed.length === 0)
          expect(rejects(() => parseQueueCleanupRequest({ reason }))).toBe(true);
        else expect(parseQueueCleanupRequest({ reason }).reason).toBe(trimmed);
      }),
      RUNS,
    );
    expect(parseQueueCleanupRequest({ reason: '😀'.repeat(256) }).reason).toHaveLength(512);
    expect(rejects(() => parseQueueCleanupRequest({ reason: '😀'.repeat(256) + 'x' }))).toBe(true);
    expect(rejects(() => parseQueueCleanupRequest({ reason: 'ok', extra: 1 }))).toBe(true);
  });
});

describe('exact unpadded strings (property)', () => {
  it('accept exactly the unpadded single-line values within the length bound, never trimmed', async () => {
    const max = 16;
    await fc.assert(
      fc.property(
        fc.oneof(
          codeUnits,
          fc.string({ unit: 'grapheme', maxLength: 20 }),
          fc
            .tuple(
              fc.constantFrom(' ', '\t', '\n', '\u00a0', '\u2028', '\u3000', '\ufeff'),
              fc.string({ maxLength: 8 }),
            )
            .map(([ws, s]) => `a${s}${ws}${s}z`),
        ),
        (value) => {
          const expected =
            value.length >= 1 &&
            value.length <= max &&
            value.trim() === value &&
            !/[\n\r\u2028\u2029]/.test(value);
          if (expected) expect(requireExactNonBlankString({ k: value }, 'k', max)).toBe(value);
          else expect(rejects(() => requireExactNonBlankString({ k: value }, 'k', max))).toBe(true);
        },
      ),
      RUNS,
    );
  });
});
