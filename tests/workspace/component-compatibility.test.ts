import { describe, expect, it, vi } from 'vitest';
import {
  COMPONENT_KEYS,
  evaluateComponentCompatibility,
  loadComponentCompatibility,
  type ComponentManifest,
  type ComponentVersionRow,
} from '../../packages/db-core/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';

const manifest: ComponentManifest = RELEASE_MANIFEST.components;
const matchingRows = (): ComponentVersionRow[] =>
  COMPONENT_KEYS.map((component) => ({ component, version: manifest[component], metadata: {} }));

describe('six-surface component compatibility', () => {
  it('accepts exactly one exact row for every manifest component', () => {
    expect(evaluateComponentCompatibility(manifest, matchingRows())).toEqual({
      compatible: true,
      failures: [],
    });
  });

  it.each(COMPONENT_KEYS)('identifies an independently missing %s component', (component) => {
    const result = evaluateComponentCompatibility(
      manifest,
      matchingRows().filter((row) => row.component !== component),
    );
    expect(result).toMatchObject({
      compatible: false,
      failures: [{ component, reason: 'missing' }],
    });
  });

  it.each(COMPONENT_KEYS)('identifies an independently mismatched %s component', (component) => {
    const rows = matchingRows().map((row) =>
      row.component === component ? { ...row, version: `${row.version}-drift` } : row,
    );
    const result = evaluateComponentCompatibility(manifest, rows);
    expect(result).toMatchObject({
      compatible: false,
      failures: [{ component, reason: 'mismatch', actual: `${manifest[component]}-drift` }],
    });
  });

  it('reports duplicate, unsupported, and blank rows deterministically without masking', () => {
    const rows = matchingRows();
    rows.push({ ...rows[0]! }, { component: 'release', version: '1' });
    rows.find((row) => row.component === 'sdk')!.version = '  ';
    expect(evaluateComponentCompatibility(manifest, rows)).toMatchObject({
      compatible: false,
      failures: [
        { component: 'release', reason: 'unsupported' },
        { component: 'product', reason: 'duplicate' },
        { component: 'sdk', reason: 'blank' },
      ],
    });
  });

  it('loads only compatibility state and never consults the migration ledger', async () => {
    const query = vi.fn().mockResolvedValue({ rows: matchingRows() });
    await expect(loadComponentCompatibility({ query }, manifest)).resolves.toMatchObject({
      compatible: true,
    });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]![0]).toContain('core.component_versions');
    expect(query.mock.calls[0]![0]).not.toContain('schema_migrations');
  });
});
