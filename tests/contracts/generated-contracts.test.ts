import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  CONTRACT_VERSION,
  OPENAPI_VERSION,
  contractModels,
  createOpenApiDocument,
} from '../../packages/contracts/src/index.ts';
import { RELEASE_MANIFEST, createProbeServer } from '../../packages/platform-runtime/src/index.ts';

const root = resolve(import.meta.dirname, '../..');
const generated = join(root, 'packages/contracts/generated');
const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));

type SchemaNode = {
  const?: unknown;
  type?: string;
  minLength?: number;
  pattern?: string;
  minimum?: number;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, SchemaNode>;
};

function validates(schema: SchemaNode, value: unknown): boolean {
  if (schema.const !== undefined && value !== schema.const) return false;
  if (schema.type === 'string') {
    if (typeof value !== 'string') return false;
    if (schema.minLength !== undefined && value.length < schema.minLength) return false;
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return false;
  }
  if (schema.type === 'integer') {
    if (!Number.isInteger(value)) return false;
    if (schema.minimum !== undefined && Number(value) < schema.minimum) return false;
  }
  if (schema.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const record = value as Record<string, unknown>;
    if (schema.required?.some((key: string) => !(key in record))) return false;
    if (
      schema.additionalProperties === false &&
      Object.keys(record).some((key) => !(key in (schema.properties ?? {})))
    )
      return false;
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (key in record && !validates(child, record[key])) return false;
    }
  }
  return true;
}

describe('generated contracts', () => {
  it('validates every smallest fixture through its model and committed JSON Schema', async () => {
    for (const [name, model] of Object.entries(contractModels)) {
      const fixture = await json(join(generated, 'fixtures', `${name}.json`));
      const schema = (await json(join(generated, 'schemas', `${name}.schema.json`))) as SchemaNode;
      expect(model.is(fixture), name).toBe(true);
      expect(validates(schema, fixture), name).toBe(true);
      expect(schema).toMatchObject(model.schema);
    }
  });

  it('describes the current GET/HEAD probe surface and reusable errors', async () => {
    const openapi = (await json(join(generated, 'openapi.json'))) as ReturnType<
      typeof createOpenApiDocument
    >;
    expect(openapi).toEqual(createOpenApiDocument());
    expect(openapi.openapi).toBe('3.1.0');
    for (const path of ['/health', '/ready', '/version']) {
      expect(Object.keys(openapi.paths[path])).toEqual(['get', 'head']);
      for (const method of ['get', 'head']) {
        expect(openapi.paths[path][method].responses['200'].content).toHaveProperty(
          'application/json',
        );
        expect(openapi.paths[path][method].responses['404']).toEqual(
          openapi.components.responses.NotFound,
        );
        expect(openapi.paths[path][method].responses['405'].headers.Allow.schema.const).toBe(
          'GET, HEAD',
        );
      }
    }
    expect(openapi.paths['/ready'].get.responses).toHaveProperty('503');
    expect(openapi.paths['/{unknown}'].get.responses['404']).toEqual(
      openapi.components.responses.NotFound,
    );
    const versionSchema = openapi.paths['/version'].get.responses['200'].content['application/json']
      .schema as SchemaNode;
    expect(validates(versionSchema, RELEASE_MANIFEST)).toBe(true);
    expect(versionSchema.additionalProperties).toBe(false);
    expect(versionSchema.properties?.api?.properties?.package?.const).toBe('@agentdb/api');
    expect(
      contractModels.RequestIdentity.is({ ...contractModels.RequestIdentity.fixture, extra: 1 }),
    ).toBe(false);
    expect(contractModels.IsoTimestamp.is('2026-02-30T00:00:00Z')).toBe(false);
  });

  it('matches live probe /version and unknown-path 404 bodies', async () => {
    const openapi = createOpenApiDocument() as {
      paths: Record<
        string,
        {
          get: {
            responses: Record<string, { content: { 'application/json': { schema: SchemaNode } } }>;
          };
        }
      >;
    };
    const port = 41000 + (process.pid % 1000);
    const pools = {
      core: { query: async () => ({ rows: [{ '?column?': 1 }] }) },
      queue: { query: async () => ({ rows: [{ '?column?': 1 }] }) },
    };
    const server = createProbeServer({
      service: 'api',
      pools,
      port,
    });
    await server.listen();
    try {
      const version = await fetch(`http://127.0.0.1:${port}/version`);
      expect(version.status).toBe(200);
      const body = await version.json();
      expect(body).toEqual(RELEASE_MANIFEST);
      const versionSchema =
        openapi.paths['/version'].get.responses['200'].content['application/json'].schema;
      expect(validates(versionSchema, body)).toBe(true);
      const missing = await fetch(`http://127.0.0.1:${port}/no-such-probe`);
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ status: 'not_found' });
      const notFoundSchema =
        openapi.paths['/{unknown}'].get.responses['404'].content['application/json'].schema;
      expect(validates(notFoundSchema, { status: 'not_found' })).toBe(true);
    } finally {
      await server.close();
    }
  });

  it('keeps release versions and checksums synchronized', async () => {
    const manifest = (await json(
      join(root, 'docs/release-manifest.json'),
    )) as typeof RELEASE_MANIFEST;
    expect(RELEASE_MANIFEST).toEqual(manifest);
    expect(manifest.contracts.version).toBe(CONTRACT_VERSION);
    expect(manifest.openapi.version).toBe(OPENAPI_VERSION);
    expect(manifest.openapi.artifact).toBe('packages/contracts/generated/openapi.json');
    for (const [path, digest] of Object.entries(manifest.contracts.artifacts)) {
      const contents = await readFile(join(root, path.split('\\').join('/')));
      expect(createHash('sha256').update(contents).digest('hex'), path).toBe(digest);
    }
  });

  it('generates repeatably and detects drift without rewriting it', async () => {
    const temporary = await mkdtemp(join(root, '.contract-test-'));
    for (const path of [
      'packages/contracts/dist',
      'packages/contracts/generated',
      'packages/platform-runtime/src/release-manifest.ts',
      'docs/release-manifest.json',
    ]) {
      await cp(join(root, path), join(temporary, path), { recursive: true });
    }
    const generator = join(temporary, 'packages/contracts/dist/generate.js');
    const run = (...arguments_: string[]) =>
      spawnSync(process.execPath, [generator, ...arguments_], { encoding: 'utf8' });
    expect(run().status).toBe(0);
    const first = await readFile(join(temporary, 'packages/contracts/generated/openapi.json'));
    expect(run().status).toBe(0);
    expect(await readFile(join(temporary, 'packages/contracts/generated/openapi.json'))).toEqual(
      first,
    );

    const fixture = join(temporary, 'packages/contracts/generated/fixtures/AgentDbId.json');
    await writeFile(fixture, '"drift"\n');
    const drift = run('--check');
    expect(drift.status).not.toBe(0);
    expect(await readFile(fixture, 'utf8')).toBe('"drift"\n');
    await rm(temporary, { recursive: true, force: true });
  });
});
