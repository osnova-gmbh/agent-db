import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalFixture,
  probePaths,
  schemas,
  validate,
} from '../../packages/contracts/src/internal/models.mjs';
import { check, generatedArtifacts } from '../../packages/contracts/scripts/generate-contracts.mjs';
import { PRISTINE_STEPS } from '../../scripts/verify-pristine.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const restore = new Map<string, string>();

afterEach(async () => {
  for (const [path, contents] of restore) await writeFile(path, contents);
  restore.clear();
});

describe('generated contracts', () => {
  it('is deterministic and the committed files have no drift', async () => {
    expect(await generatedArtifacts()).toEqual(await generatedArtifacts());
    await expect(check()).resolves.toBeUndefined();
  });

  it('describes only the existing GET and HEAD probe surface and observed responses', async () => {
    const openapi = JSON.parse(
      (await generatedArtifacts())['packages/contracts/generated/openapi.json'],
    );
    expect(openapi.openapi).toBe('3.1.0');
    expect(Object.keys(openapi.paths)).toEqual(Object.keys(probePaths));
    expect(Object.keys(openapi.paths['/ready'])).toEqual(['get', 'head']);
    expect(Object.keys(openapi.paths['/ready'].get.responses)).toEqual(['200', '503']);
  });

  it('validates the smallest fixture against source and generated OpenAPI schemas', async () => {
    const openapi = JSON.parse(
      (await generatedArtifacts())['packages/contracts/generated/openapi.json'],
    );
    expect(validate(schemas.RequestIdentity, canonicalFixture)).toEqual([]);
    expect(validate(openapi.components.schemas.RequestIdentity, canonicalFixture)).toEqual([]);
    expect(
      validate(schemas.RequestIdentity, { ...canonicalFixture, tenant_id: 'wrong' }),
    ).not.toEqual([]);
  });

  it('records lowercase SHA-256 checksums of every committed artifact', async () => {
    const manifest = JSON.parse(
      await readFile(join(repoRoot, 'docs/release-manifest.json'), 'utf8'),
    );
    for (const [path, checksum] of Object.entries(manifest.contracts.checksums)) {
      const actual = createHash('sha256')
        .update(await readFile(join(repoRoot, path)))
        .digest('hex');
      expect(checksum).toMatch(/^[0-9a-f]{64}$/);
      expect(actual).toBe(checksum);
    }
  });

  it.each([
    'packages/contracts/generated/schema.json',
    'packages/contracts/generated/openapi.json',
    'packages/contracts/fixtures/request-identity.min.json',
    'docs/release-manifest.json',
  ])('fails non-mutating drift verification after tampering with %s', async (relative) => {
    const path = join(repoRoot, relative);
    const original = await readFile(path, 'utf8');
    restore.set(path, original);
    await writeFile(path, `${original} `);
    await expect(check()).rejects.toThrow(relative);
  });

  it('is a blocking pristine gate', () => {
    expect(PRISTINE_STEPS.find((step) => step.name === 'contracts:check')?.args).toContain(
      '--check',
    );
  });
});
