import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { models, validate } from '../../packages/contracts/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('generated contracts', () => {
  it('validates every smallest fixture and UTC timestamps', async () => {
    for (const name of Object.keys(models) as (keyof typeof models)[]) {
      const fixture = JSON.parse(
        await readFile(join(root, 'packages/contracts/generated/fixtures', `${name}.json`), 'utf8'),
      );
      expect(validate(name, fixture)).toBe(true);
    }
    expect(validate('IsoTimestamp', '2026-09-01T12:30:00.123Z')).toBe(true);
    for (const invalid of ['2026-09-01T12:30:00+01:00', '2026-09-01', 'not-a-time'])
      expect(validate('IsoTimestamp', invalid)).toBe(false);
    expect(validate('AgentDbError', { ...models.AgentDbError.fixture, futureField: true })).toBe(
      true,
    );
  });

  it('matches every release checksum and committed runtime manifest', async () => {
    const manifestText = await readFile(join(root, 'docs/release-manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestText);
    for (const [path, expected] of Object.entries(manifest.artifacts)) {
      const contents = await readFile(join(root, path));
      expect(createHash('sha256').update(contents).digest('hex')).toBe(expected);
    }
    expect(RELEASE_MANIFEST).toEqual(manifest);
  });

  it('documents the current probe surface', async () => {
    const api = JSON.parse(
      await readFile(join(root, 'packages/contracts/generated/openapi.json'), 'utf8'),
    );
    expect(api.openapi).toBe('3.1.0');
    for (const path of ['/health', '/ready', '/version']) {
      expect(Object.keys(api.paths[path])).toEqual(['get', 'head']);
      expect(api.paths[path].get.responses['405']).toBeDefined();
    }
    expect(api.paths['/ready'].get.responses['503']).toBeDefined();
    expect(api.components.responses.NotFound).toBeDefined();
    expect(api.components.responses.MethodNotAllowed.headers.Allow.schema.const).toBe('GET, HEAD');
  });

  it('reports drift without modifying the changed artifact', async () => {
    const path = join(root, 'packages/contracts/generated/fixtures/AgentDbId.json');
    const original = await readFile(path, 'utf8');
    try {
      await writeFile(path, `${original} `);
      const result = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
        const child = spawn(
          process.execPath,
          ['packages/contracts/scripts/generate.mjs', '--check'],
          {
            cwd: root,
            shell: false,
          },
        );
        let stderr = '';
        child.stderr.on('data', (chunk) => (stderr += chunk));
        child.on('close', (code) => resolve({ code, stderr }));
      });
      expect(result.code).not.toBe(0);
      expect(await readFile(path, 'utf8')).toBe(`${original} `);
    } finally {
      await writeFile(path, original);
    }
  });
});
