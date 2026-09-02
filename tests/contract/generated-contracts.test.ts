import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { contractJsonSchema } from '../../packages/contracts/src/index.ts';
import { check, generate } from '../../packages/contracts/generate-contracts.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const generated = join(root, 'packages', 'contracts', 'generated');
const temporary = new Set<string>();
afterEach(async () =>
  Promise.all([...temporary].map((path) => rm(path, { recursive: true, force: true }))),
);

interface JsonSchema {
  readonly type?: string;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly minLength?: number;
  readonly pattern?: string;
  readonly minimum?: number;
}

function validates(schema: JsonSchema, value: unknown): boolean {
  if (schema.type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const record = value as Record<string, unknown>;
    if ((schema.required ?? []).some((key) => !(key in record))) return false;
    if (
      schema.additionalProperties === false &&
      Object.keys(record).some((key) => !(key in (schema.properties ?? {})))
    )
      return false;
    return Object.entries(schema.properties ?? {}).every(
      ([key, child]) => !(key in record) || validates(child, record[key]),
    );
  }
  if (schema.type === 'string')
    return (
      typeof value === 'string' &&
      (!schema.minLength || value.length >= schema.minLength) &&
      (!schema.pattern || new RegExp(schema.pattern).test(value))
    );
  if (schema.type === 'integer')
    return Number.isInteger(value) && (schema.minimum === undefined || value >= schema.minimum);
  return true;
}

describe('generated contracts', () => {
  it('regenerates byte-identically and agrees with release metadata', async () => {
    const output = await mkdtemp(join(tmpdir(), 'agentdb-contract-test-'));
    temporary.add(output);
    await generate(output);
    for (const name of [
      'json-schema.json',
      'openapi.json',
      'compatibility-fixtures.json',
      'checksums.json',
    ]) {
      expect(await readFile(join(output, name), 'utf8')).toBe(
        await readFile(join(generated, name), 'utf8'),
      );
    }
    await expect(check()).resolves.toBeUndefined();
    const manifest = JSON.parse(
      await readFile(join(root, 'docs', 'release-manifest.json'), 'utf8'),
    );
    for (const [key, name] of [
      ['jsonSchema', 'json-schema.json'],
      ['openapi', 'openapi.json'],
      ['fixtures', 'compatibility-fixtures.json'],
    ]) {
      const body = await readFile(join(generated, name), 'utf8');
      expect(manifest.contracts[key].sha256).toBe(createHash('sha256').update(body).digest('hex'));
      expect(manifest.contracts[key].version).toBe('1.0.0');
    }
  });

  it('validates every round-trip fixture, optional attempt fields, and generic payloads', async () => {
    const fixtures = JSON.parse(
      await readFile(join(generated, 'compatibility-fixtures.json'), 'utf8'),
    );
    for (const [name, values] of Object.entries(fixtures) as Array<[string, unknown[]]>) {
      const schema = contractJsonSchema.$defs[name as keyof typeof contractJsonSchema.$defs];
      for (const value of values)
        expect(validates(schema, JSON.parse(JSON.stringify(value)))).toBe(true);
    }
    expect(fixtures.RequestIdentity[1]).toMatchObject({
      attemptId: 'attempt-1',
      attemptToken: 'opaque-token',
    });
    expect(fixtures.EventEnvelope[0].payload).toEqual({ any: ['JSON', 1, true] });
  });

  it('emits OpenAPI 3.1 components that reference the generated schemas', async () => {
    const document = JSON.parse(await readFile(join(generated, 'openapi.json'), 'utf8'));
    expect(document.openapi).toBe('3.1.0');
    expect(document.paths).toEqual({});
    expect(Object.keys(document.components.schemas)).toEqual(Object.keys(contractJsonSchema.$defs));
    for (const schema of Object.values(document.components.schemas) as Array<{ $ref: string }>)
      expect(schema.$ref).toMatch(/^\.\/json-schema\.json#\/\$defs\//);
  });
});
