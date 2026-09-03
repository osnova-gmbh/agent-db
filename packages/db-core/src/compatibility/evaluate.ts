export const COMPONENT_KEYS = ['product', 'schema', 'api', 'queue', 'openapi', 'sdk'] as const;

export type ComponentKey = (typeof COMPONENT_KEYS)[number];
export type ComponentManifest = Record<ComponentKey, string>;

export type ComponentVersionRow = {
  component: string;
  version: string;
  metadata?: unknown;
};

export type ComponentCompatibilityFailure = {
  component: string;
  reason: 'missing' | 'duplicate' | 'unsupported' | 'blank' | 'mismatch';
  expected?: string;
  actual?: string;
};

export type ComponentCompatibilityResult =
  | { compatible: true; failures: [] }
  | { compatible: false; failures: ComponentCompatibilityFailure[] };

export type ComponentVersionQuery = {
  query: (text: string) => Promise<{ rows: ComponentVersionRow[] }>;
};

export function evaluateComponentCompatibility(
  manifest: ComponentManifest,
  rows: ComponentVersionRow[],
): ComponentCompatibilityResult {
  const required = new Set<string>(COMPONENT_KEYS);
  const grouped = new Map<string, ComponentVersionRow[]>();
  for (const row of rows) {
    const group = grouped.get(row.component) ?? [];
    group.push(row);
    grouped.set(row.component, group);
  }

  const failures: ComponentCompatibilityFailure[] = [];
  for (const component of [...grouped.keys()].filter((key) => !required.has(key)).sort()) {
    failures.push({ component, reason: 'unsupported' });
  }
  for (const component of COMPONENT_KEYS) {
    const matches = grouped.get(component) ?? [];
    if (matches.length === 0) {
      failures.push({ component, reason: 'missing', expected: manifest[component] });
      continue;
    }
    if (matches.length > 1) {
      failures.push({ component, reason: 'duplicate', expected: manifest[component] });
      continue;
    }
    const actual = matches[0]?.version ?? '';
    if (actual.trim().length === 0) {
      failures.push({ component, reason: 'blank', expected: manifest[component], actual });
    } else if (actual !== manifest[component]) {
      failures.push({ component, reason: 'mismatch', expected: manifest[component], actual });
    }
  }
  return failures.length === 0
    ? { compatible: true, failures: [] }
    : { compatible: false, failures };
}

export async function loadComponentCompatibility(
  client: ComponentVersionQuery,
  manifest: ComponentManifest,
): Promise<ComponentCompatibilityResult> {
  const result = await client.query(
    'SELECT component, version, metadata FROM core.component_versions ORDER BY component',
  );
  return evaluateComponentCompatibility(manifest, result.rows);
}
