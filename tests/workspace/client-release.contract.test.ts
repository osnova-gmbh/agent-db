import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { SDK_SURFACE } from '../../packages/contracts/src/catalog.ts';
import { checkClientPackageVersions } from '../../scripts/check-generated-contracts.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixtures: string[] = [];

afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture(typescript: string, python: string): string {
  const root = mkdtempSync(join(tmpdir(), 'agentdb-client-release-'));
  fixtures.push(root);
  mkdirSync(join(root, 'packages/sdk'), { recursive: true });
  mkdirSync(join(root, 'clients/python'), { recursive: true });
  writeFileSync(join(root, 'packages/sdk/package.json'), JSON.stringify({ version: typescript }));
  writeFileSync(join(root, 'clients/python/pyproject.toml'), python);
  return root;
}

describe('client release coordination', () => {
  it('matches installable package versions to the advertised SDK surface', () => {
    expect(() => checkClientPackageVersions(repoRoot, SDK_SURFACE)).not.toThrow();
  });

  it('rejects stale Python metadata even when generated contracts match', () => {
    const root = fixture('0.1.12', '[project]\nversion = "0.1.11"\n');
    expect(() => checkClientPackageVersions(root, '1/0.1.12')).toThrow('Python client');
  });

  it('rejects stale TypeScript package metadata', () => {
    const root = fixture('0.1.11', '[project]\nversion = "0.1.12"\n');
    expect(() => checkClientPackageVersions(root, '1/0.1.12')).toThrow('TypeScript SDK');
  });

  it('does not mistake another TOML table version for the Python package version', () => {
    const root = fixture(
      '0.1.12',
      '[project]\nname = "agentdb-client"\n[tool.example]\nversion = "0.1.12"\n',
    );
    expect(() => checkClientPackageVersions(root, '1/0.1.12')).toThrow('Python client');
  });

  it('registers baseline timestamped migrations matching schema readiness', () => {
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));
    expect(manifest.core.minRequiredVersion).toBe(manifest.core.migrations.at(-1).slice(0, 14));
    // The manifest lists exactly the corpus on disk, in timestamp order.
    expect(manifest.core.migrations).toEqual(
      readdirSync(join(repoRoot, 'migrations/core'))
        .filter((name) => name.endsWith('.sql'))
        .map((name) => name.slice(0, -'.sql'.length))
        .sort(),
    );
    expect(manifest.core.migrations.at(-1)).toBe(manifest.components.schema);
    for (const identity of manifest.core.migrations as string[]) {
      const sql = readFileSync(join(repoRoot, `migrations/core/${identity}.sql`), 'utf8');
      expect(sql.length).toBeGreaterThan(0);
    }
  });
});
