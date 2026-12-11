import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped .mjs script
import { checkCompat, compareOpenApi } from '../../scripts/check-openapi-compat.mjs';

type Doc = Record<string, unknown>;

function parent(d: Doc, path: string): [Record<string, unknown>, string] {
  const parts = path.split('.');
  const last = parts.pop() as string;
  let cur: Record<string, unknown> = d;
  for (const part of parts) cur = cur[part] as Record<string, unknown>;
  return [cur, last];
}
function set(d: Doc, path: string, value: unknown): void {
  const [o, k] = parent(d, path);
  o[k] = value;
}
function del(d: Doc, path: string): void {
  const [o, k] = parent(d, path);
  delete o[k];
}
function push(d: Doc, path: string, value: unknown): void {
  const [o, k] = parent(d, path);
  (o[k] as unknown[]).push(value);
}

function fixture(): Doc {
  return {
    openapi: '3.1.0',
    paths: {
      '/v1/items': {
        post: {
          operationId: 'createItem',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Req' } } },
          },
          responses: {
            '200': {
              description: 'ok',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Res' } } },
            },
            '404': { description: 'missing' },
          },
        },
        get: { operationId: 'listItems', responses: { '200': { description: 'ok' } } },
      },
      '/v1/other': {
        get: {
          operationId: 'other',
          parameters: [{ name: 'q', in: 'query', required: false, schema: { type: 'string' } }],
          requestBody: {
            required: false,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
          responses: { '200': { description: 'ok' } },
        },
      },
    },
    components: {
      schemas: {
        Req: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string' },
            kind: { type: 'string', enum: ['a', 'b'] },
            note: { type: 'string' },
            choice: { anyOf: [{ type: 'string' }, { type: 'integer' }] },
          },
        },
        Res: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string' },
            count: { type: 'integer' },
            state: { type: 'string', enum: ['x', 'y'] },
            result: { oneOf: [{ type: 'string' }, { type: 'integer' }] },
          },
        },
      },
    },
  };
}

function mutated(fn: (d: Doc) => void): Doc {
  const d = fixture();
  fn(d);
  return d;
}

function codes(current: Doc): string[] {
  return compareOpenApi(fixture(), current).map((f: { code: string }) => f.code);
}

const REQ = 'components.schemas.Req';
const RES = 'components.schemas.Res';
const ITEMS = 'paths./v1/items';

describe('OpenAPI compatibility check', () => {
  it('passes for an identical document', () => {
    expect(codes(fixture())).toEqual([]);
  });

  const breaking: [string, (d: Doc) => void, string][] = [
    ['path removed', (d) => del(d, 'paths./v1/other'), 'path-removed'],
    ['operation removed', (d) => del(d, `${ITEMS}.get`), 'operation-removed'],
    [
      'operationId changed',
      (d) => set(d, `${ITEMS}.post.operationId`, 'makeItem'),
      'operation-id-changed',
    ],
    [
      'request field newly required',
      (d) => push(d, `${REQ}.required`, 'note'),
      'request-field-newly-required',
    ],
    [
      'new required request field',
      (d) => {
        set(d, `${REQ}.properties.extra`, { type: 'string' });
        push(d, `${REQ}.required`, 'extra');
      },
      'request-field-newly-required',
    ],
    [
      'request enum narrowed',
      (d) => set(d, `${REQ}.properties.kind.enum`, ['a']),
      'request-enum-narrowed',
    ],
    [
      'request type narrowed',
      (d) => set(d, `${REQ}.properties.name.type`, 'integer'),
      'request-type-narrowed',
    ],
    ['response field removed', (d) => del(d, `${RES}.properties.count`), 'response-field-removed'],
    [
      'response type changed',
      (d) => set(d, `${RES}.properties.id.type`, 'integer'),
      'response-type-changed',
    ],
    [
      'response enum narrowed',
      (d) => set(d, `${RES}.properties.state.enum`, ['x']),
      'response-enum-narrowed',
    ],
    [
      'parameter newly required',
      (d) => set(d, 'paths./v1/other.get.parameters', [{ name: 'q', in: 'query', required: true }]),
      'parameter-newly-required',
    ],
    [
      'request body newly required',
      (d) => set(d, 'paths./v1/other.get.requestBody.required', true),
      'request-body-newly-required',
    ],
    [
      'request variant removed',
      (d) => set(d, `${REQ}.properties.choice.anyOf`, [{ type: 'string' }]),
      'request-variant-removed',
    ],
    [
      'response variant added',
      (d) => push(d, `${RES}.properties.result.oneOf`, { type: 'boolean' }),
      'response-variant-added',
    ],
    ['response status removed', (d) => del(d, `${ITEMS}.post.responses.404`), 'response-removed'],
  ];

  it.each(breaking)('fails on %s', (_name, mutate, code) => {
    expect(codes(mutated(mutate))).toContain(code);
  });

  it('passes for additive optional fields and new operations', () => {
    const doc = mutated((d) => {
      set(d, `${REQ}.properties.extra`, { type: 'string' });
      set(d, `${RES}.properties.extra`, { type: 'string' });
      set(d, `${REQ}.properties.kind.enum`, ['a', 'b', 'c']);
      set(d, `${ITEMS}.delete`, { operationId: 'deleteItem', responses: {} });
      set(d, 'paths./v1/new', { get: { operationId: 'newOp', responses: {} } });
    });
    expect(codes(doc)).toEqual([]);
  });

  it('accepts an intentional break only via an allowlist entry with a reason', () => {
    const doc = mutated((d) => del(d, 'paths./v1/other'));
    expect(checkCompat(fixture(), doc, []).errors).toHaveLength(1);
    const entry = { code: 'path-removed', location: '/v1/other', reason: 'endpoint retired' };
    const ok = checkCompat(fixture(), doc, [entry]);
    expect(ok.errors).toHaveLength(0);
    expect(ok.report).toContain('ALLOWED path-removed /v1/other: endpoint retired');
    expect(() => checkCompat(fixture(), doc, [{ ...entry, reason: '  ' }])).toThrow(/reason/);
    expect(checkCompat(fixture(), fixture(), [entry]).stale).toHaveLength(1);
  });

  it('passes for the committed document against the committed baseline, deterministically', () => {
    const run = () =>
      execFileSync('node', ['scripts/check-openapi-compat.mjs'], { encoding: 'utf8' });
    const first = run();
    expect(first).toContain('0 breaking');
    expect(run()).toBe(first);
    const baseline = readFileSync('docs/openapi.baseline.json', 'utf8');
    expect(JSON.parse(baseline).openapi).toBe('3.1.0');
  });
});
