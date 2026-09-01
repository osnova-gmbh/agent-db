import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXACT_ROLE_NAMES } from '../../scripts/check-role-contract.mjs';
import {
  EXTENSION_AUTHORITY_ROLE,
  validateExtensionManifest,
  verifyExtensionCatalog,
} from '../../scripts/verify-extension-manifest.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const manifest = JSON.parse(await readFile(join(repoRoot, 'docs/release-manifest.json'), 'utf8'));
const baseline = manifest.postgres.extensions.baseline;
const optional = manifest.postgres.extensions.optionalProfiles;
const roles = EXACT_ROLE_NAMES.map((name) => ({
  name,
  canCreateExtension: name === EXTENSION_AUTHORITY_ROLE,
}));

function verify(overrides: Record<string, unknown> = {}) {
  return verifyExtensionCatalog({
    manifest,
    enabledProfiles: [],
    available: baseline,
    installed: baseline,
    roles,
    ...overrides,
  });
}

describe('PostgreSQL extension release manifest', () => {
  it('accepts the pinned baseline and enabled optional profiles', () => {
    expect(verify()).toBe(true);
    const selected = [...baseline, ...optional.compliance, ...optional['context-search']];
    expect(
      verify({
        enabledProfiles: ['compliance', 'context-search'],
        available: selected,
        installed: selected,
      }),
    ).toBe(true);
  });

  it('rejects unknown, prohibited, and category-prohibited installed extensions by name', () => {
    expect(() => verify({ installed: [...baseline, { name: 'hstore', version: '1.8' }] })).toThrow(
      /hstore/,
    );
    expect(() => verify({ installed: [...baseline, { name: 'pg_cron', version: '1.6' }] })).toThrow(
      /pg_cron/,
    );
    expect(() =>
      verify({
        installed: [
          ...baseline,
          { name: 'plpython3u', version: '1.0', category: 'untrusted-procedural-language' },
        ],
      }),
    ).toThrow(/plpython3u/);
    expect(() =>
      verify({
        installed: [
          ...baseline,
          { name: 'postgres_fdw', version: '1.1', category: 'arbitrary-foreign-data-wrapper' },
        ],
      }),
    ).toThrow(/postgres_fdw/);
  });

  it('rejects version drift and optional extensions without their profile', () => {
    expect(() =>
      verify({
        installed: baseline.map((row) =>
          row.name === 'citext' ? { ...row, version: '1.5' } : row,
        ),
      }),
    ).toThrow(/citext version mismatch/);
    expect(() => verify({ installed: [...baseline, ...optional.compliance] })).toThrow(/pgaudit/);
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

  it('accepts only deployment-owned extension creation authority', () => {
    expect(verify()).toBe(true);
    expect(() =>
      verify({
        roles: roles.map((role) =>
          role.name === 'agentdb_api' ? { ...role, canCreateExtension: true } : role,
        ),
      }),
    ).toThrow(/agentdb_api/);
    expect(() =>
      verify({
        roles: roles.map((role) =>
          role.name === EXTENSION_AUTHORITY_ROLE ? { ...role, canCreateExtension: false } : role,
        ),
      }),
    ).toThrow(new RegExp(EXTENSION_AUTHORITY_ROLE));
  });
});
