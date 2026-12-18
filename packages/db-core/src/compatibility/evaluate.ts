export const COMPONENT_KEYS = ['product', 'schema', 'api', 'queue', 'openapi', 'sdk'] as const;

export type ComponentKey = (typeof COMPONENT_KEYS)[number];
export type ComponentManifest = Record<ComponentKey, string>;

export const SCHEMA_VERSION_PATTERN = /^\d{14}$/;

export type SchemaCompatibilityFailure = {
  reason: 'missing' | 'invalid_version' | 'behind';
  minRequiredVersion: string;
  actualVersion?: string;
};

export type SchemaCompatibilityResult =
  | { compatible: true; currentVersion: string; minRequiredVersion: string; failures: [] }
  | {
      compatible: false;
      currentVersion: string | null;
      minRequiredVersion: string;
      failures: SchemaCompatibilityFailure[];
    };

export type SchemaVersionQuery = {
  query: (text: string) => Promise<{ rows: Array<{ max_version?: string | null }> }>;
};

export function evaluateSchemaCompatibility(
  minRequiredVersion: string,
  currentVersion: string | null | undefined,
): SchemaCompatibilityResult {
  if (!SCHEMA_VERSION_PATTERN.test(minRequiredVersion)) {
    throw new RangeError(`invalid minRequiredVersion: ${minRequiredVersion}`);
  }
  const actual = typeof currentVersion === 'string' ? currentVersion.trim() : '';
  if (actual.length === 0) {
    return {
      compatible: false,
      currentVersion: null,
      minRequiredVersion,
      failures: [{ reason: 'missing', minRequiredVersion }],
    };
  }
  if (!SCHEMA_VERSION_PATTERN.test(actual)) {
    return {
      compatible: false,
      currentVersion: actual,
      minRequiredVersion,
      failures: [{ reason: 'invalid_version', minRequiredVersion, actualVersion: actual }],
    };
  }
  if (actual < minRequiredVersion) {
    return {
      compatible: false,
      currentVersion: actual,
      minRequiredVersion,
      failures: [{ reason: 'behind', minRequiredVersion, actualVersion: actual }],
    };
  }
  return {
    compatible: true,
    currentVersion: actual,
    minRequiredVersion,
    failures: [],
  };
}

export async function loadSchemaCompatibility(
  client: SchemaVersionQuery,
  minRequiredVersion: string,
): Promise<SchemaCompatibilityResult> {
  const result = await client.query(
    'SELECT max(version) AS max_version FROM core.schema_migrations',
  );
  const maxVersion = result.rows[0]?.max_version ?? null;
  return evaluateSchemaCompatibility(
    minRequiredVersion,
    typeof maxVersion === 'string' ? maxVersion : null,
  );
}
