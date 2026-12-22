import { describe, expect, it, vi } from 'vitest';
import {
  COMPONENT_KEYS,
  SCHEMA_VERSION_PATTERN,
  evaluateSchemaCompatibility,
  loadSchemaCompatibility,
} from '../../packages/db-core/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';

const minRequiredVersion = RELEASE_MANIFEST.core.minRequiredVersion;

describe('schema version readiness compatibility', () => {
  it('accepts max(version) equal to or newer than minRequiredVersion', () => {
    expect(minRequiredVersion).toMatch(SCHEMA_VERSION_PATTERN);
    expect(evaluateSchemaCompatibility(minRequiredVersion, minRequiredVersion)).toEqual({
      compatible: true,
      currentVersion: minRequiredVersion,
      minRequiredVersion,
      failures: [],
    });
    // A newer schema than the minimum stays compatible.
    expect(evaluateSchemaCompatibility(minRequiredVersion, '20991231235959')).toEqual({
      compatible: true,
      currentVersion: '20991231235959',
      minRequiredVersion,
      failures: [],
    });
  });

  it('rejects missing, malformed, and older schema versions', () => {
    expect(evaluateSchemaCompatibility(minRequiredVersion, null)).toEqual({
      compatible: false,
      currentVersion: null,
      minRequiredVersion,
      failures: [{ reason: 'missing', minRequiredVersion }],
    });
    expect(evaluateSchemaCompatibility(minRequiredVersion, '   ')).toEqual({
      compatible: false,
      currentVersion: null,
      minRequiredVersion,
      failures: [{ reason: 'missing', minRequiredVersion }],
    });
    expect(evaluateSchemaCompatibility(minRequiredVersion, '000217')).toEqual({
      compatible: false,
      currentVersion: '000217',
      minRequiredVersion,
      failures: [{ reason: 'invalid_version', minRequiredVersion, actualVersion: '000217' }],
    });
    expect(evaluateSchemaCompatibility(minRequiredVersion, '20261218000800')).toEqual({
      compatible: false,
      currentVersion: '20261218000800',
      minRequiredVersion,
      failures: [{ reason: 'behind', minRequiredVersion, actualVersion: '20261218000800' }],
    });
  });

  it('rejects an invalid minRequiredVersion contract argument', () => {
    expect(() => evaluateSchemaCompatibility('not-a-timestamp', minRequiredVersion)).toThrow(
      RangeError,
    );
  });

  it('queries core.schema_migrations max(version) and never queries core.component_versions', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ max_version: minRequiredVersion }] });
    await expect(loadSchemaCompatibility({ query }, minRequiredVersion)).resolves.toMatchObject({
      compatible: true,
      currentVersion: minRequiredVersion,
    });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]![0]).toContain('core.schema_migrations');
    expect(query.mock.calls[0]![0]).not.toContain('component_versions');
    expect(COMPONENT_KEYS).toHaveLength(6);
  });
});
