import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  optionalExtensionInstallStatements,
  resolveOptionalProfileExtensions,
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
  requireBaseline = true,
) {
  return verifyInstalledExtensions({
    policy,
    installedExtensions,
    enabledProfiles,
    requireBaseline,
  });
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

  it('pins pgvector 0.8.0 with checksum, proxy CA secret support, and portable OPTFLAGS in the Postgres Dockerfile', async () => {
    const dockerfile = await readFile(
      fileURLToPath(new URL('../../infra/postgres/Dockerfile', import.meta.url)),
      'utf8',
    );
    expect(dockerfile).toContain(
      'https://codeload.github.com/pgvector/pgvector/tar.gz/refs/tags/v0.8.0',
    );
    expect(dockerfile).toContain(
      '867a2c328d4928a5a9d6f052cd3bc78c7d60228a9b914ad32aa3db88e9de27b0',
    );
    expect(dockerfile).toMatch(
      /RUN --mount=type=secret,id=proxy_ca[\s\S]*CURL_CA_BUNDLE=\/run\/secrets\/proxy_ca[\s\S]*pgvector\/tar\.gz\/refs\/tags\/v0\.8\.0/,
    );
    expect(dockerfile).toContain('OPTFLAGS=""');
    expect(dockerfile).toMatch(
      /COPY --from=build \/pgvector-stage\/usr\/lib\/postgresql\/17\/lib\/ \/usr\/lib\/postgresql\/17\/lib\//,
    );
    expect(dockerfile).toMatch(
      /COPY --from=build \/pgvector-stage\/usr\/share\/postgresql\/17\/extension\/ \/usr\/share\/postgresql\/17\/extension\//,
    );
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

  it.each(policy.optional)(
    'rejects missing $name when optional profile $profile is enabled',
    (extension) => {
      const result = verify(baseline, [extension.profile]);
      expect(result.ok).toBe(false);
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'missing-enabled-profile', extension: extension.name }),
      );
    },
  );

  it('rejects unknown optional profiles and supports optional-profile-only live verification', () => {
    expect(verify(baseline, ['unknown-profile']).diagnostics).toContainEqual(
      expect.objectContaining({ code: 'unknown-profile', extension: 'unknown-profile' }),
    );
    expect(
      verify(
        [
          { name: 'plpgsql', version: '1.0', schema: 'pg_catalog' },
          { name: 'vector', version: '0.8.0', schema: 'public' },
        ],
        ['derived/context-search'],
        false,
      ),
    ).toEqual({ ok: true, diagnostics: [] });
    expect(
      verify(
        [
          { name: 'plpgsql', version: '1.0', schema: 'pg_catalog' },
          { name: 'vector', version: '0.8.0', schema: 'custom_ext' },
        ],
        ['derived/context-search'],
        false,
      ),
    ).toEqual({
      ok: false,
      diagnostics: [
        {
          code: 'schema-mismatch',
          extension: 'vector',
          message: 'extension vector is installed in schema custom_ext; expected public',
        },
      ],
    });
    expect(
      verify(
        [
          { name: 'plpgsql', version: '1.0' },
          { name: 'vector', version: '0.8.0' },
        ],
        [],
        false,
      ).diagnostics,
    ).toContainEqual(expect.objectContaining({ code: 'disabled-profile', extension: 'vector' }));
    expect(
      verify([{ name: 'plpgsql', version: '1.0' }], ['derived/context-search'], false).diagnostics,
    ).toContainEqual(
      expect.objectContaining({ code: 'missing-enabled-profile', extension: 'vector' }),
    );
  });

  it('resolves pinned deployment SQL only for manifest optional profiles', () => {
    expect(resolveOptionalProfileExtensions(policy, [])).toEqual([]);
    expect(optionalExtensionInstallStatements(policy, [])).toEqual([]);
    expect(
      resolveOptionalProfileExtensions(policy, [
        'derived/context-search',
        'derived/context-search',
      ]),
    ).toEqual([{ name: 'vector', version: '0.8.0', profile: 'derived/context-search' }]);
    expect(optionalExtensionInstallStatements(policy, ['derived/context-search'])).toEqual([
      `CREATE EXTENSION IF NOT EXISTS "vector" SCHEMA public VERSION '0.8.0';`,
    ]);
    expect(() => optionalExtensionInstallStatements(policy, ['pg_cron'])).toThrow(
      /unsupported extension profile: pg_cron/,
    );
    expect(() => optionalExtensionInstallStatements(policy, ['unmanifested'])).toThrow(
      /unsupported extension profile: unmanifested/,
    );
  });

  it('keeps context-search policy local to each instance without enabling compliance', () => {
    const contextCatalog = [...baseline, { name: 'vector', version: '0.8.0' }];
    expect(verify(contextCatalog, ['derived/context-search'])).toEqual({
      ok: true,
      diagnostics: [],
    });
    expect(verify(baseline)).toEqual({ ok: true, diagnostics: [] });
    expect(verify(contextCatalog).diagnostics).toContainEqual(
      expect.objectContaining({ code: 'disabled-profile', extension: 'vector' }),
    );
    expect(
      verify([...contextCatalog, { name: 'pgaudit', version: '17.1' }], ['derived/context-search'])
        .diagnostics,
    ).toContainEqual(expect.objectContaining({ code: 'disabled-profile', extension: 'pgaudit' }));
  });

  it.each(['pg_cron', 'file_fdw', 'plpython3u'])(
    'still rejects %s when context-search is enabled',
    (name) => {
      const result = verify(
        [...baseline, { name: 'vector', version: '0.8.0' }, { name, version: '1.0' }],
        ['derived/context-search'],
      );
      expect(result.ok).toBe(false);
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          extension: name,
          code: name === 'pg_cron' ? 'prohibited-extension' : 'unmanifested-extension',
        }),
      ]);
    },
  );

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
