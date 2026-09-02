import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  verifyExtensionCatalog,
  type ExtensionCatalogRow,
  type ExtensionManifest,
} from '../../packages/deployment/src/index.ts';

const manifest = JSON.parse(
  await readFile(
    fileURLToPath(new URL('../../docs/release-manifest.json', import.meta.url)),
    'utf8',
  ),
).extensions as ExtensionManifest;

const baseline: ExtensionCatalogRow[] = manifest.baseline.map(({ name, version }) => ({
  extname: name,
  extversion: version,
}));

describe('PostgreSQL extension release contract', () => {
  it('accepts the pinned baseline and enabled optional profiles', () => {
    expect(
      verifyExtensionCatalog(
        manifest,
        [],
        [{ extname: 'plpgsql', extversion: '1.0' }, ...baseline],
      ),
    ).toEqual({ ok: true, violations: [] });
    expect(
      verifyExtensionCatalog(
        manifest,
        ['compliance', 'derived/context-search'],
        [
          ...baseline,
          { extname: 'pgaudit', extversion: '1.7' },
          { extname: 'vector', extversion: '0.8.1' },
        ],
      ),
    ).toEqual({ ok: true, violations: [] });
  });

  it.each([
    [baseline.slice(1), [], 'missing baseline extension: pgcrypto'],
    [
      [...baseline.slice(0, -1), { extname: 'pg_stat_statements', extversion: '1.10' }],
      [],
      'extension version mismatch: pg_stat_statements',
    ],
    [[...baseline, { extname: 'pgaudit', extversion: '1.7' }], [], 'unapproved extension: pgaudit'],
    [[...baseline, { extname: 'pg_cron', extversion: '1.6' }], [], 'prohibited extension: pg_cron'],
    [
      [...baseline, { extname: 'plpython3u', extversion: '1.0' }],
      [],
      'prohibited extension: plpython3u',
    ],
    [
      [...baseline, { extname: 'postgres_fdw', extversion: '1.1' }],
      [],
      'prohibited extension: postgres_fdw',
    ],
    [[...baseline, { extname: 'hstore', extversion: '1.8' }], [], 'unapproved extension: hstore'],
  ] as const)('rejects invalid catalog state %#', (rows, profiles, diagnostic) => {
    const result = verifyExtensionCatalog(manifest, profiles, rows);
    expect(result.ok).toBe(false);
    expect(result.violations.some((violation) => violation.startsWith(diagnostic))).toBe(true);
  });

  it('aggregates violations in stable extension-named order', () => {
    const result = verifyExtensionCatalog(
      manifest,
      [],
      [
        { extname: 'z_unknown', extversion: '1' },
        { extname: 'pg_cron', extversion: '1' },
      ],
    );
    expect(result.violations).toEqual([...result.violations].sort());
    expect(result.violations.join('\n')).toContain('z_unknown');
    expect(result.violations.join('\n')).toContain('pg_cron');
  });
});
