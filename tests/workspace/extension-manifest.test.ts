import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXACT_ROLE_NAMES } from '../../scripts/check-role-contract.mjs';
import {
  EXTENSION_AUTHORITY_ROLE,
  PINNED_EXTENSION_VERSIONS,
  RUNTIME_ROLES,
  validateExtensionManifest,
  verifyExtensionCatalog,
  verifyExtensionManifestCli,
} from '../../scripts/verify-extension-manifest.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const manifest = JSON.parse(await readFile(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));

const BASELINE_CATALOG = ['pgcrypto', 'citext', 'pg_trgm', 'btree_gist', 'pg_stat_statements'].map(
  (name) => ({ name, version: PINNED_EXTENSION_VERSIONS[name] }),
);

const roles = EXACT_ROLE_NAMES.map((name) => ({
  name,
  rolsuper: false,
  memberOfExtensionOwner: false,
}));

function verify(overrides: Record<string, unknown> = {}) {
  return verifyExtensionCatalog({
    manifest,
    enabledProfiles: [],
    available: BASELINE_CATALOG,
    installed: BASELINE_CATALOG,
    roles,
    ...overrides,
  });
}

describe('PostgreSQL extension release manifest', () => {
  it('accepts the pinned baseline and enabled optional profiles', () => {
    expect(verify()).toBe(true);
    const selected = [
      ...BASELINE_CATALOG,
      { name: 'pgaudit', version: PINNED_EXTENSION_VERSIONS.pgaudit },
      { name: 'vector', version: PINNED_EXTENSION_VERSIONS.vector },
    ];
    expect(
      verify({
        enabledProfiles: ['compliance', 'context-search'],
        available: selected,
        installed: selected,
      }),
    ).toBe(true);
  });

  it('rejects unknown, prohibited, and category-prohibited installed extensions by name', () => {
    expect(() =>
      verify({ installed: [...BASELINE_CATALOG, { name: 'hstore', version: '1.8' }] }),
    ).toThrow(/hstore/);
    expect(() =>
      verify({ installed: [...BASELINE_CATALOG, { name: 'pg_cron', version: '1.6' }] }),
    ).toThrow(/pg_cron/);
    expect(() =>
      verify({
        installed: [
          ...BASELINE_CATALOG,
          { name: 'plpython3u', version: '1.0', category: 'untrusted-procedural-language' },
        ],
      }),
    ).toThrow(/plpython3u/);
    expect(() =>
      verify({
        installed: [
          ...BASELINE_CATALOG,
          { name: 'postgres_fdw', version: '1.1', category: 'arbitrary-foreign-data-wrapper' },
        ],
      }),
    ).toThrow(/postgres_fdw/);
  });

  it('rejects version drift, optional extensions without their profile, and altered pins', () => {
    expect(() =>
      verify({
        installed: BASELINE_CATALOG.map((row) =>
          row.name === 'citext' ? { ...row, version: '1.5' } : row,
        ),
      }),
    ).toThrow(/citext version mismatch/);
    expect(() =>
      verify({
        installed: [
          ...BASELINE_CATALOG,
          { name: 'pgaudit', version: PINNED_EXTENSION_VERSIONS.pgaudit },
        ],
      }),
    ).toThrow(/pgaudit/);
    const altered = structuredClone(manifest);
    const citext = altered.postgres.extensions.baseline.find(
      (row: { name: string }) => row.name === 'citext',
    );
    citext.version = '9.9';
    expect(() =>
      verifyExtensionCatalog({
        manifest: altered,
        enabledProfiles: [],
        available: BASELINE_CATALOG,
        installed: BASELINE_CATALOG,
        roles,
      }),
    ).toThrow(/citext/);
  });

  it('rejects malformed, weakened, or conflicting manifests', () => {
    const copy = () => structuredClone(manifest);
    const missingApproval = copy();
    missingApproval.postgres.extensions.baseline.pop();
    expect(() => validateExtensionManifest(missingApproval)).toThrow(/baseline approvals/);
    const missingProhibition = copy();
    missingProhibition.postgres.extensions.prohibitedByDefault.names = [];
    expect(() => validateExtensionManifest(missingProhibition)).toThrow(/pg_cron/);
    const missingPin = copy();
    delete missingPin.postgres.extensions.baseline[0].version;
    expect(() => validateExtensionManifest(missingPin)).toThrow(/version/);
    const duplicate = copy();
    duplicate.postgres.extensions.baseline.push({ ...duplicate.postgres.extensions.baseline[0] });
    expect(() => validateExtensionManifest(duplicate)).toThrow(/duplicate extension/);
  });

  it('accepts only catalog-derived deployment extension authority', () => {
    expect(verify()).toBe(true);
    expect(() =>
      verify({
        roles: roles.map((role) =>
          role.name === 'agentdb_api' ? { ...role, rolsuper: true } : role,
        ),
      }),
    ).toThrow(/agentdb_api/);
    expect(() =>
      verify({
        roles: roles.map((role) =>
          role.name === 'agentdb_api' ? { ...role, memberOfExtensionOwner: true } : role,
        ),
      }),
    ).toThrow(/agentdb_api/);
    for (const name of RUNTIME_ROLES) {
      expect(roles.find((role) => role.name === name)?.rolsuper, name).toBe(false);
    }
    expect(roles.some((role) => role.name === EXTENSION_AUTHORITY_ROLE)).toBe(true);
  });

  it('runs the executable against PostgreSQL catalog input', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'agentdb-ext-catalog-'));
    const catalogPath = join(directory, 'pg_catalog.json');
    await writeFile(
      catalogPath,
      JSON.stringify({
        available: BASELINE_CATALOG,
        installed: BASELINE_CATALOG,
        roles,
      }),
    );
    expect(await verifyExtensionManifestCli(['--catalog', catalogPath], {}, repoRoot)).toBe(
      'extension catalog ok',
    );
    const spawned = spawnSync(
      process.execPath,
      [join(repoRoot, 'scripts/verify-extension-manifest.mjs'), '--catalog', catalogPath],
      { encoding: 'utf8', cwd: repoRoot },
    );
    expect(spawned.status).toBe(0);
    expect(spawned.stdout).toMatch(/extension catalog ok/);
    const missing = spawnSync(
      process.execPath,
      [join(repoRoot, 'scripts/verify-extension-manifest.mjs')],
      {
        encoding: 'utf8',
        cwd: repoRoot,
        env: { ...process.env, AGENTDB_PASSWORD_agentdb_migrator: '', AGENTDB_PG_PASSWORD: '' },
      },
    );
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toMatch(/PostgreSQL catalog required/);
  });
});
