import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixtures, probeSchemas, schemas, validate } from '../../packages/contracts/src/index.ts';
import { check, generate } from '../../scripts/contracts.mjs';

describe('generated contracts', () => {
  it('validates every smallest fixture against its executable model', () => {
    for (const [name, fixture] of Object.entries(fixtures)) {
      const schema = schemas[name as keyof typeof schemas] ?? probeSchemas[name];
      expect(validate(schema, fixture), name).toBe(true);
    }
  });

  it('keeps generated schemas identical to the executable definitions', async () => {
    const generated = JSON.parse(
      await readFile(
        new URL('../../packages/contracts/generated/schemas.json', import.meta.url),
        'utf8',
      ),
    );
    expect(generated.$defs).toEqual(schemas);
  });

  it('requires RFC 3339 UTC and tolerates additive response fields', () => {
    expect(validate(schemas.IsoTimestamp, '2026-09-01T12:34:56.123Z')).toBe(true);
    for (const invalid of [
      '2026-09-01T12:34:56+00:00',
      '2026-09-01 12:34:56Z',
      '2026-09-01T12:34:56',
      '2026-02-30T12:34:56Z',
    ]) {
      expect(validate(schemas.IsoTimestamp, invalid), invalid).toBe(false);
    }
    expect(validate(probeSchemas.ReadyResponse, { status: 'ready', future: true })).toBe(true);
  });

  it('commits OpenAPI 3.1 operations and current probe responses', async () => {
    const openapi = JSON.parse(
      await readFile(
        new URL('../../packages/contracts/generated/openapi.json', import.meta.url),
        'utf8',
      ),
    );
    expect(openapi.openapi).toBe('3.1.0');
    expect(Object.keys(openapi.paths)).toEqual(['/health', '/ready', '/version']);
    for (const path of Object.values(openapi.paths) as Array<{
      get: { responses: Record<string, { headers?: { Allow?: { schema: { const: string } } } }> };
      head: { responses: Record<string, { content: Record<string, unknown> }> };
    }>) {
      expect(path.get.responses['404']).toBeDefined();
      expect(path.get.responses['405'].headers.Allow.schema.const).toBe('GET, HEAD');
      expect(path.head.responses['200'].content['application/json']).toBeDefined();
    }
    expect(openapi.paths['/ready'].get.responses['503']).toBeDefined();
  });

  it('generates byte-identical output and detects drift without repairing it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'agentdb-contracts-'));
    await generate(root);
    const path = join(root, 'packages/contracts/generated/schemas.json');
    const first = await readFile(path, 'utf8');
    await generate(root);
    expect(await readFile(path, 'utf8')).toBe(first);

    await writeFile(path, `${first} `);
    await expect(check(root)).rejects.toThrow(/schemas\.json/);
    expect(await readFile(path, 'utf8')).toBe(`${first} `);
  });

  it('records valid checksums and keeps the runtime manifest identical', async () => {
    const manifest = JSON.parse(
      await readFile(new URL('../../docs/release-manifest.json', import.meta.url), 'utf8'),
    );
    expect(manifest.contracts.version).toBe('1.0.0');
    expect(manifest.contracts.openapiVersion).toBe('1.0.0');
    expect(Object.keys(manifest.contracts.artifacts)).toHaveLength(3);
    await expect(check(new URL('../..', import.meta.url).pathname)).resolves.toBeUndefined();
  });
});
