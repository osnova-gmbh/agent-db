import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  contractModels,
  smallestValidFixtures,
  validateContract,
  type ContractName,
} from '../../packages/contracts/src/index.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const readJson = async (path: string) => JSON.parse(await readFile(join(repoRoot, path), 'utf8'));

function runDriftCheck() {
  return new Promise<number | null>((resolve, reject) => {
    const child = spawn('pnpm', ['--filter', '@agentdb/contracts', 'check:generated'], {
      cwd: repoRoot,
      shell: false,
      stdio: 'ignore',
    });
    child.on('error', reject);
    child.on('close', resolve);
  });
}

async function withMutation(path: string, mutate: (text: string) => string): Promise<void> {
  const absolute = join(repoRoot, path);
  const original = await readFile(absolute, 'utf8');
  try {
    await writeFile(absolute, mutate(original));
    expect(await runDriftCheck()).not.toBe(0);
  } finally {
    await writeFile(absolute, original);
  }
}

describe('generated contract pipeline', () => {
  it('keeps every smallest fixture valid against the executable and generated models', async () => {
    const schemas = await readJson('packages/contracts/generated/schemas.json');
    const openapi = await readJson('packages/contracts/generated/openapi.json');
    for (const name of Object.keys(contractModels) as ContractName[]) {
      expect(validateContract(name, smallestValidFixtures[name]), name).toBe(true);
      expect(schemas.$defs[name]).toEqual(contractModels[name]);
      expect(openapi.components.schemas[name]).toEqual(
        JSON.parse(
          JSON.stringify(contractModels[name]).replaceAll('#/$defs/', '#/components/schemas/'),
        ),
      );
    }
  });

  it('requires RFC 3339 UTC timestamps and tolerates additive response fields', () => {
    expect(validateContract('IsoTimestamp', '2026-08-31T21:50:48.123Z')).toBe(true);
    expect(validateContract('IsoTimestamp', '2026-08-31T21:50:48+01:00')).toBe(false);
    expect(validateContract('IsoTimestamp', '2026-08-31 21:50:48Z')).toBe(false);
    expect(
      validateContract('AgentDbError', { ...smallestValidFixtures.AgentDbError, future: true }),
    ).toBe(true);
    expect(
      validateContract('RequestIdentity', {
        ...smallestValidFixtures.RequestIdentity,
        future: true,
      }),
    ).toBe(false);
  });

  it('documents only the current probes, methods, statuses, media type, and Allow header', async () => {
    const openapi = await readJson('packages/contracts/generated/openapi.json');
    expect(openapi.openapi).toBe('3.1.0');
    expect(Object.keys(openapi.paths)).toEqual(['/health', '/ready', '/version']);
    type Operation = {
      responses: Record<
        string,
        {
          content: Record<string, unknown>;
          headers: { Allow: { schema: { const: string } } };
        }
      >;
    };
    for (const path of Object.values(openapi.paths) as Array<Record<string, Operation>>) {
      expect(Object.keys(path)).toEqual(['get', 'head']);
      for (const method of Object.values(path)) {
        expect(method.responses['200'].content).toHaveProperty('application/json');
        expect(method.responses['405'].headers.Allow.schema.const).toBe('GET, HEAD');
      }
    }
    expect(openapi.paths['/ready'].get.responses['503'].content).toHaveProperty('application/json');
    expect(JSON.stringify(openapi)).not.toContain('/v1');
  });

  it('records SHA-256 checksums for every committed generated artifact', async () => {
    const manifest = await readJson('docs/release-manifest.json');
    for (const [path, checksum] of Object.entries(manifest.contracts.artifacts)) {
      const content = await readFile(join(repoRoot, path));
      expect(createHash('sha256').update(content).digest('hex')).toBe(checksum);
    }
  });

  it('passes without writes and rejects schema, OpenAPI, fixture, version, and checksum drift', async () => {
    expect(await runDriftCheck()).toBe(0);
    await withMutation('packages/contracts/generated/openapi.json', (text) =>
      text.replace('AgentDB probe API', 'changed'),
    );
    await withMutation('packages/contracts/fixtures/smallest-valid.json', (text) =>
      text.replace('"tenant"', '"changed"'),
    );
    await withMutation('packages/contracts/generated/schemas.json', (text) =>
      text.replace('https://agentdb.dev/contracts/', 'https://changed.invalid/contracts/'),
    );
    await withMutation('docs/release-manifest.json', (text) =>
      text.replace('"version": "1.0.0"', '"version": "1.0.1"'),
    );
    await withMutation('docs/release-manifest.json', (text) =>
      text.replace(
        /"packages\/contracts\/generated\/schemas\.json": "[a-f0-9]{8}/,
        '"packages/contracts/generated/schemas.json": "00000000',
      ),
    );
  }, 30_000);
});
