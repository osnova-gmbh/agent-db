import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/contracts';
import {
  createAdminHttpServer,
  HttpCommandError,
  parseListQuery,
} from '../../services/api/src/http.ts';
import { parseModuleQuery } from '../../services/api/src/module-routes.ts';
import {
  isWellFormedPercentEncoding,
  parseDecimalLimit,
} from '../../services/api/src/query-params.ts';

const RUNS = { numRuns: 300, seed: 20270102 };
const correlationId = '55555555-5555-4555-8555-555555555555';
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: '22222222-2222-4222-8222-222222222222',
  principalId: '33333333-3333-4333-8333-333333333333',
  requestId: '44444444-4444-4444-8444-444444444444',
  correlationId,
};
const NON_CANONICAL = [
  '0x10',
  '0b1',
  '0o7',
  '1e2',
  ' 7',
  '7 ',
  '+7',
  '07',
  '7.0',
  '٧',
  '',
  '-1',
  '0',
];

function rejects(fn: () => unknown): boolean {
  try {
    fn();
  } catch (error) {
    return error instanceof HttpCommandError && error.code === 'validation_failed';
  }
  return false;
}

function url(query: string): URL {
  return new URL(`http://api.local/v1/tenant/timeline?${query}`);
}

describe('list query parameters at the HTTP edge (property)', () => {
  it('parseDecimalLimit returns n for the canonical decimal of every n in [1, max]', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 4096 }), (n) => {
        expect(parseDecimalLimit(String(n), 4096)).toBe(n);
      }),
      RUNS,
    );
    expect(rejects(() => parseDecimalLimit('4097', 4096))).toBe(true);
    for (const raw of NON_CANONICAL) expect(rejects(() => parseDecimalLimit(raw, 4096))).toBe(true);
  });

  it('parseDecimalLimit only ever accepts the string that prints its result', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 12 }), (raw) => {
        try {
          expect(String(parseDecimalLimit(raw, Number.MAX_SAFE_INTEGER))).toBe(raw);
        } catch (error) {
          expect(error).toBeInstanceOf(HttpCommandError);
        }
      }),
      RUNS,
    );
  });

  it('parseListQuery applies the canonical limit rule to limit and edgeLimit', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -5, max: 5000 }), (n) => {
        for (const key of ['limit', 'edgeLimit'] as const) {
          const parse = () => parseListQuery(url(`${key}=${n}`));
          if (n >= 1 && n <= 4096) expect(parse()[key]).toBe(n);
          else expect(rejects(parse)).toBe(true);
        }
      }),
      RUNS,
    );
    for (const raw of NON_CANONICAL) {
      const encoded = encodeURIComponent(raw);
      expect(rejects(() => parseListQuery(url(`limit=${encoded}`)))).toBe(true);
      expect(rejects(() => parseListQuery(url(`edgeLimit=${encoded}`)))).toBe(true);
    }
  });

  it('parseListQuery round-trips any Unicode cursor of 1..512 UTF-16 units and bounds the rest', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'grapheme', minLength: 1, maxLength: 200 }), (after) => {
        const params = new URLSearchParams({ after, edgeAfter: after });
        const parsed = parseListQuery(url(params.toString()));
        expect(parsed.after).toBe(after);
        expect(parsed.edgeAfter).toBe(after);
      }),
      RUNS,
    );
    expect(parseListQuery(url(`after=${'😀'.repeat(256)}`)).after).toHaveLength(512);
    expect(rejects(() => parseListQuery(url(`after=${'😀'.repeat(256)}x`)))).toBe(true);
    expect(rejects(() => parseListQuery(url('after=')))).toBe(true);
    expect(rejects(() => parseListQuery(url('edgeAfter=')))).toBe(true);
  });

  it('parseListQuery purpose is an ASCII key, never a Unicode lookalike', () => {
    expect(parseListQuery(url('purpose=review.v1:x-y')).purpose).toBe('review.v1:x-y');
    for (const purpose of ['Review', 'r\u0435view', 'review\u200b', '1review', 'a'.repeat(129)]) {
      expect(rejects(() => parseListQuery(url(`purpose=${encodeURIComponent(purpose)}`)))).toBe(
        true,
      );
    }
  });

  it('parseModuleQuery rejects non-canonical limits and JSON escapes for U+0000 or lone surrogates', () => {
    const module = (query: string) => new URL(`http://api.local/v1/data/x?${query}`);
    expect(parseModuleQuery(module('limit=25'))).toEqual({ limit: 25 });
    for (const raw of NON_CANONICAL) {
      expect(rejects(() => parseModuleQuery(module(`limit=${encodeURIComponent(raw)}`)))).toBe(
        true,
      );
    }
    const filters = (json: string) => module(`filters=${encodeURIComponent(json)}`);
    expect(parseModuleQuery(filters('{"name":"caf\\u00e9 😀"}'))).toEqual({
      filters: { name: 'café 😀' },
    });
    for (const json of [
      '{"name":"\\u0000"}',
      '{"name":"\\ud800"}',
      '{"\\udc00":1}',
      '["\\ud83d"]',
    ]) {
      expect(rejects(() => parseModuleQuery(filters(json)))).toBe(true);
    }
  });
});

describe('percent-encoded query bytes (property)', () => {
  function percentEncode(bytes: Uint8Array): string {
    return [...bytes].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('');
  }

  it('accepts exactly the byte runs that are well-formed UTF-8', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 12 }), (bytes) => {
        // Node's decoder replaces malformed input, so a round trip is the identity exactly for valid UTF-8.
        const valid = Buffer.from(Buffer.from(bytes).toString('utf8'), 'utf8').equals(
          Buffer.from(bytes),
        );
        expect(isWellFormedPercentEncoding(`?a=${percentEncode(bytes)}`)).toBe(valid);
      }),
      RUNS,
    );
  });

  it('accepts every encodeURIComponent output, U+FFFD included', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 20 }), (text) => {
        expect(isWellFormedPercentEncoding(`?k=${encodeURIComponent(text)}`)).toBe(true);
      }),
      RUNS,
    );
    expect(isWellFormedPercentEncoding('?a=%EF%BF%BD&b=%ef%bf%bd')).toBe(true);
    expect(isWellFormedPercentEncoding('?a=100%25&b=%zz&c=%')).toBe(true);
    for (const bad of ['%FF', '%C3', '%E2%82', '%C0%80', '%ED%A0%80', '%F4%90%80%80', '%80']) {
      expect(isWellFormedPercentEncoding(`?a=x${bad}y`)).toBe(false);
      expect(isWellFormedPercentEncoding(`?${bad}=1`)).toBe(false);
    }
  });
});

describe('unstorable text never reaches a command or query', () => {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  let server: ReturnType<typeof createAdminHttpServer>;

  beforeAll(async () => {
    const unavailable = async (): Promise<never> => {
      throw new Error('unused authentication port');
    };
    server = createAdminHttpServer({
      port: 0,
      unitOfWork: {
        capability: 'api-request-unit-of-work',
        run: (_identity, work) =>
          work({
            commands: {
              capability: 'api-core-command',
              execute: async (command) => {
                calls.push(command as { name: string; input: Record<string, unknown> });
                throw new HttpCommandError('validation_failed', 'fixture stops here');
              },
            },
            queries: {
              capability: 'api-core-query',
              execute: async (query) => {
                calls.push(query as { name: string; input: Record<string, unknown> });
                return { items: [] };
              },
            },
            authorize: async () => undefined,
          }),
      },
      auth: {
        requestAuthentication: {
          capability: 'request-authentication',
          authenticate: async () => identity,
        },
        poolWorkerCredential: { capability: 'pool-worker-credential', verify: unavailable },
        attemptCredential: { capability: 'attempt-credential', verify: unavailable },
        providerCallbackVerification: {
          capability: 'provider-callback-verification',
          verify: unavailable,
        },
        providerCallbackPrincipalId: identity.principalId,
      },
    });
    await server.listen();
  });

  afterAll(async () => {
    await server.close();
  });

  async function send(
    path: string,
    body?: string | Uint8Array,
  ): Promise<{ status: number; json: unknown }> {
    const response = await fetch(`${server.address()}${path}`, {
      signal: AbortSignal.timeout(5_000),
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: 'Bearer fixture',
        'x-agentdb-correlation-id': correlationId,
        'idempotency-key': 'unicode-edge-fixture',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body }),
    });
    return { status: response.status, json: await response.json() };
  }

  const rejected = {
    code: 'validation_failed',
    message: 'request failed',
    correlationId,
    retryable: false,
    details: {},
  };

  it.each([
    ['U+0000 in a value', '{"title":"a\\u0000b"}'],
    ['a lone high surrogate in a value', '{"title":"a\\ud800"}'],
    ['a lone low surrogate in a nested key', '{"title":"ok","meta":{"\\udc00":1}}'],
    ['U+0000 deep in an array', '{"title":"ok","tags":[["x",["\\u0000"]]]}'],
  ])('rejects a JSON body with %s as validation_failed', async (_label, body) => {
    calls.length = 0;
    const response = await send('/v1/cases', body);
    expect(response).toEqual({ status: 400, json: rejected });
    expect(calls).toEqual([]);
  });

  it('lets a well-formed astral and combining-mark body through to the command', async () => {
    calls.length = 0;
    const response = await send('/v1/cases', JSON.stringify({ title: 'Cafe\u0301 😀 \u{10ffff}' }));
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0]?.input)).toContain('Cafe\u0301 😀 \u{10ffff}');
  });

  it.each([
    '/v1/tenant/timeline?after=a%00b',
    '/v1/tenant/timeline?x%00=1',
    '/v1/tenant/timeline?limit=0x10',
    '/v1/tenant/timeline?limit=1e2',
    '/v1/tenant/timeline?limit=%207',
    '/v1/signals?role=owner&limit=0x10',
    '/v1/signals?role=owner&limit=5.0',
    '/v1/signals?role=owner&requestId=r%00',
    '/v1/evolution/learnings?limit=1e1',
  ])('rejects %s before any query runs', async (path) => {
    calls.length = 0;
    const response = await send(path);
    expect(response).toEqual({ status: 400, json: rejected });
    expect(calls).toEqual([]);
  });

  it('passes canonical limits and Unicode cursors through to the query', async () => {
    calls.length = 0;
    const after = encodeURIComponent('cursor-😀-é');
    expect((await send(`/v1/tenant/timeline?limit=16&after=${after}`)).status).toBe(200);
    expect(calls).toEqual([
      { name: 'tenant.timeline', input: { limit: 16, after: 'cursor-😀-é' } },
    ]);
    calls.length = 0;
    expect((await send('/v1/signals?role=owner&limit=200')).status).toBe(200);
    expect(calls[0]?.input).toMatchObject({ role: 'owner', limit: 200 });
    calls.length = 0;
    expect((await send('/v1/signals?role=owner&limit=201')).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it.each([
    ['a raw 0xFF byte', [0xff]],
    ['a truncated two-byte sequence', [0xc3]],
    ['an overlong encoding of "/"', [0xc0, 0xaf]],
    ['an encoded surrogate', [0xed, 0xa0, 0x80]],
  ])('rejects a JSON body with %s as validation_failed', async (_label, bad) => {
    calls.length = 0;
    const body = Buffer.concat([Buffer.from('{"title":"a'), Buffer.from(bad), Buffer.from('b"}')]);
    expect(await send('/v1/cases', new Uint8Array(body))).toEqual({ status: 400, json: rejected });
    expect(calls).toEqual([]);
  });

  it('rejects a JSON body that starts with a byte order mark, as before', async () => {
    calls.length = 0;
    const body = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"title":"a"}')]);
    expect(await send('/v1/cases', new Uint8Array(body))).toEqual({ status: 400, json: rejected });
    expect(calls).toEqual([]);
  });

  it('keeps a correctly encoded U+FFFD in a body unchanged', async () => {
    calls.length = 0;
    const response = await send(
      '/v1/cases',
      new Uint8Array(Buffer.from('{"title":"a\uFFFDb"}', 'utf8')),
    );
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0]?.input)).toContain('a\uFFFDb');
  });

  it.each([
    '/v1/tenant/timeline?after=a%FFb',
    '/v1/tenant/timeline?after=%C3',
    '/v1/tenant/timeline?after=%ED%A0%80',
    '/v1/tenant/timeline?%FF=1',
    '/v1/signals?role=owner&requestId=r%E2%82',
  ])('rejects malformed percent-encoded UTF-8 in %s before any query runs', async (path) => {
    calls.length = 0;
    expect(await send(path)).toEqual({ status: 400, json: rejected });
    expect(calls).toEqual([]);
  });

  it('keeps a correctly percent-encoded U+FFFD in a query unchanged', async () => {
    calls.length = 0;
    expect((await send('/v1/tenant/timeline?after=a%EF%BF%BDb')).status).toBe(200);
    expect(calls).toEqual([{ name: 'tenant.timeline', input: { after: 'a\uFFFDb' } }]);
  });
});
