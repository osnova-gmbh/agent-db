import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyAllowlist, findBreakingChanges } from '../../scripts/openapi-compat.mjs';
import { checkOpenapiCompat } from '../../scripts/check-openapi-compat.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

type Json = Record<string, unknown>;

function doc(overrides: { body?: Json; response?: Json; operationId?: string } = {}): Json {
  const body = overrides.body ?? {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string' }, mode: { type: 'string', enum: ['a', 'b'] } },
  };
  const response = overrides.response ?? {
    type: 'object',
    properties: { id: { type: 'string' }, count: { type: 'integer' } },
  };
  return {
    openapi: '3.1.0',
    paths: {
      '/v1/things': {
        post: {
          operationId: overrides.operationId ?? 'createThing',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Req' } } },
          },
          responses: {
            '200': {
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Res' } } },
            },
          },
        },
      },
    },
    components: { schemas: { Req: body, Res: response } },
  };
}

const base = doc();
const find = (current: Json) => findBreakingChanges(base, current) as string[];

describe('OpenAPI breaking-change detection', () => {
  it('passes the committed document against the committed baseline', () => {
    const result = checkOpenapiCompat(repoRoot);
    expect(result.blocking).toEqual([]);
    expect(result.problems).toEqual([]);
  });

  it('flags a removed operation and a removed path', () => {
    const noPost = structuredClone(base) as { paths: Record<string, Json> };
    noPost.paths['/v1/things'] = {};
    expect(find(noPost)).toEqual(['operation-removed POST /v1/things']);
    expect(find({ ...base, paths: {} })).toEqual(['path-removed /v1/things']);
  });

  it('flags a changed operationId', () => {
    expect(find(doc({ operationId: 'makeThing' }))).toEqual([
      'operationId-changed POST /v1/things: createThing -> makeThing',
    ]);
  });

  it('flags request fields that become required', () => {
    const body = {
      type: 'object',
      required: ['name', 'mode'],
      properties: { name: { type: 'string' }, mode: { type: 'string', enum: ['a', 'b'] } },
    };
    expect(find(doc({ body }))).toEqual(['request-field-newly-required POST /v1/things body.mode']);
  });

  it('flags a request body that becomes required, even when newly added', () => {
    const next = structuredClone(base) as {
      paths: Record<string, { post: Record<string, unknown> }>;
    };
    const post = next.paths['/v1/things']!.post;
    const old = structuredClone(base) as typeof next;
    delete old.paths['/v1/things']!.post['requestBody'];
    expect(findBreakingChanges(old, next)).toEqual(['request-body-newly-required POST /v1/things']);
    expect(post['requestBody']).toBeDefined();
  });

  it('flags response fields removed or changed in type', () => {
    expect(
      find(doc({ response: { type: 'object', properties: { id: { type: 'string' } } } })),
    ).toEqual(['response-field-removed POST /v1/things 200.count']);
    const retyped = {
      type: 'object',
      properties: { id: { type: 'string' }, count: { type: 'string' } },
    };
    expect(find(doc({ response: retyped }))).toEqual([
      'response-field-type-changed POST /v1/things 200.count: integer -> string',
    ]);
  });

  it('flags narrowed enums', () => {
    const body = {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string' }, mode: { type: 'string', enum: ['a'] } },
    };
    expect(find(doc({ body }))).toEqual(['enum-narrowed POST /v1/things body.mode: "b" removed']);
  });

  it('accepts additive optional fields, widened enums and new operations', () => {
    const body = {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' },
        mode: { type: 'string', enum: ['a', 'b', 'c'] },
        extra: { type: 'string' },
      },
    };
    const response = {
      type: 'object',
      properties: { id: { type: 'string' }, count: { type: 'integer' }, more: { type: 'string' } },
    };
    const next = doc({ body, response }) as { paths: Record<string, Json> };
    next.paths['/v1/others'] = { get: { operationId: 'listOthers', responses: {} } };
    expect(find(next)).toEqual([]);
  });

  it('accepts an intentional break only through an allowlist entry with a reason', () => {
    const findings = find(doc({ operationId: 'makeThing' }));
    const change = findings[0] as string;
    expect(applyAllowlist(findings, { allow: [] }).blocking).toEqual(findings);
    expect(applyAllowlist(findings, { allow: [{ change, reason: 'renamed in v2' }] })).toEqual({
      blocking: [],
      problems: [],
    });
    expect(applyAllowlist(findings, { allow: [{ change, reason: ' ' }] }).problems).toHaveLength(1);
    expect(applyAllowlist(findings, { allow: [{ change, reason: ' ' }] }).blocking).toEqual(
      findings,
    );
    expect(
      applyAllowlist([], { allow: [{ change: 'path-removed /gone', reason: 'x' }] }).problems,
    ).toEqual(['stale allowlist entry: path-removed /gone']);
  });

  it('runs byte-deterministically from the command line and fails on a break', () => {
    const run = () =>
      execFileSync('node', ['scripts/check-openapi-compat.mjs'], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
    expect(run()).toBe(run());

    const root = mkdtempSync(join(tmpdir(), 'openapi-compat-'));
    try {
      mkdirSync(join(root, 'docs'));
      writeFileSync(join(root, 'docs/openapi.baseline.json'), JSON.stringify(base));
      writeFileSync(join(root, 'docs/openapi.json'), JSON.stringify(doc({ operationId: 'x' })));
      const result = checkOpenapiCompat(root) as { blocking: string[] };
      expect(result.blocking).toHaveLength(1);
      writeFileSync(
        join(root, 'docs/openapi-compat-allowlist.json'),
        JSON.stringify({ allow: [{ change: result.blocking[0], reason: 'intentional rename' }] }),
      );
      expect(checkOpenapiCompat(root)).toMatchObject({ blocking: [], problems: [] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
