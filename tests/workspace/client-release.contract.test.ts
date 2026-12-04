import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

  it('registers a forward migration matching readiness and claim compatibility', () => {
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));
    const identity = '000224__messaging_client_release';
    expect(manifest.core.migrations).toContain(identity);
    const migration = readFileSync(join(repoRoot, `migrations/core/${identity}.sql`), 'utf8');
    expect(migration).toContain(`version='${manifest.components.sdk}'`);
    expect(migration).toContain(`'sdkSurface','${SDK_SURFACE}'`);
    const queryRelease = '000225__messaging_query_contract';
    // The query contract follows the client release; later migrations may follow it.
    const order: string[] = manifest.core.migrations;
    expect(order.indexOf(queryRelease)).toBe(order.indexOf(identity) + 1);
    const queryMigration = readFileSync(
      join(repoRoot, `migrations/core/${queryRelease}.sql`),
      'utf8',
    );
    expect(queryMigration).toContain(`version='${manifest.components.openapi}'`);
  });
});
