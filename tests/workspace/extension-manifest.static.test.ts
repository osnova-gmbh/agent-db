import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  verifyInstalledExtensions,
  type ExtensionManifestPolicy,
  type InstalledExtensionCatalogRow,
} from '../../packages/deployment/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';

const policy: ExtensionManifestPolicy = RELEASE_MANIFEST.postgres.extensions;
const baseline: InstalledExtensionCatalogRow[] = policy.required.map(({ name, version }) => ({
  name,
  version,
}));

function verify(
  installedExtensions: readonly InstalledExtensionCatalogRow[],
  enabledProfiles: readonly string[] = [],
) {
  return verifyInstalledExtensions({ policy, installedExtensions, enabledProfiles });
}

describe('PostgreSQL extension release manifest', () => {
  it('keeps the compiled release manifest exactly synchronized with the JSON authority', async () => {
    const manifest = JSON.parse(
      await readFile(
        fileURLToPath(new URL('../../docs/release-manifest.json', import.meta.url)),
        'utf8',
      ),
    );
    expect(RELEASE_MANIFEST).toEqual(manifest);
  });

  it('pins the required, optional, and prohibited extension policy', () => {
    expect(policy.required.map(({ name }) => name)).toEqual([
      'pgcrypto',
      'citext',
      'pg_trgm',
      'btree_gist',
      'pg_stat_statements',
    ]);
    expect(policy.required.every(({ version }) => version.length > 0)).toBe(true);
    expect(policy.optional).toEqual([
      { name: 'pgaudit', version: '17.1', profile: 'compliance' },
      { name: 'vector', version: '0.8.0', profile: 'derived/context-search' },
    ]);
    expect(policy.prohibited.names).toContain('pg_cron');
    expect(policy.prohibited.categories).toEqual([
      'untrusted-procedural-languages',
      'arbitrary-foreign-data-wrappers',
      'routine-runtime-superuser-authority',
    ]);
  });

  it('accepts the pinned baseline and extensions for enabled optional profiles', () => {
    expect(verify(baseline)).toEqual({ ok: true, diagnostics: [] });
    expect(verify([{ name: 'plpgsql', version: '1.0' }, ...baseline])).toEqual({
      ok: true,
      diagnostics: [],
    });
    expect(
      verify([...baseline, ...policy.optional], ['compliance', 'derived/context-search']),
    ).toEqual({ ok: true, diagnostics: [] });
  });

  it.each(policy.required)('rejects missing required extension $name', (extension) => {
    const result = verify(baseline.filter(({ name }) => name !== extension.name));
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'missing-required', extension: extension.name }),
    );
  });

  it.each([...policy.required, ...policy.optional])(
    'rejects a version mismatch for $name',
    (extension) => {
      const installed = [
        ...baseline.filter(({ name }) => name !== extension.name),
        { name: extension.name, version: 'wrong' },
      ];
      const profiles = 'profile' in extension ? [extension.profile] : [];
      expect(verify(installed, profiles).diagnostics).toContainEqual(
        expect.objectContaining({ code: 'version-mismatch', extension: extension.name }),
      );
    },
  );

  it.each(policy.optional)('rejects $name when profile $profile is disabled', (extension) => {
    expect(verify([...baseline, extension]).diagnostics).toContainEqual(
      expect.objectContaining({ code: 'disabled-profile', extension: extension.name }),
    );
  });

  it('rejects prohibited and unmanifested extensions with deterministic named diagnostics', () => {
    const result = verify([
      { name: 'z_unknown', version: '1.0' },
      ...baseline,
      { name: 'pg_cron', version: '1.6' },
      { name: 'file_fdw', version: '1.0' },
      { name: 'plpython3u', version: '1.0' },
    ]);
    expect(result).toEqual({
      ok: false,
      diagnostics: [
        {
          code: 'unmanifested-extension',
          extension: 'file_fdw',
          message: 'extension file_fdw is not in the release manifest',
        },
        {
          code: 'prohibited-extension',
          extension: 'pg_cron',
          message: 'extension pg_cron is explicitly prohibited',
        },
        {
          code: 'unmanifested-extension',
          extension: 'plpython3u',
          message: 'extension plpython3u is not in the release manifest',
        },
        {
          code: 'unmanifested-extension',
          extension: 'z_unknown',
          message: 'extension z_unknown is not in the release manifest',
        },
      ],
    });
  });
});
