export interface ExtensionPin {
  readonly name: string;
  readonly version: string;
}

export interface ProhibitedExtensionClass {
  readonly class: string;
  readonly names?: readonly string[];
  readonly namePattern?: string;
}

export interface ExtensionManifest {
  readonly system: readonly string[];
  readonly baseline: readonly ExtensionPin[];
  readonly profiles: Readonly<Record<string, readonly ExtensionPin[]>>;
  readonly prohibitedByDefault: readonly ProhibitedExtensionClass[];
}

export interface ExtensionCatalogRow {
  readonly extname: string;
  readonly extversion: string;
}

export interface ExtensionVerification {
  readonly ok: boolean;
  readonly violations: readonly string[];
}

function manifestViolations(manifest: ExtensionManifest): string[] {
  const violations: string[] = [];
  const owners = new Map<string, string>();
  const groups = [['baseline', manifest.baseline] as const, ...Object.entries(manifest.profiles)];

  for (const [group, pins] of groups) {
    for (const pin of pins) {
      if (!pin.name || !pin.version)
        violations.push(`invalid manifest pin: ${pin.name || '<unnamed>'}`);
      const owner = owners.get(pin.name);
      if (owner) violations.push(`duplicate manifest extension: ${pin.name} (${owner}, ${group})`);
      else owners.set(pin.name, group);
    }
  }
  for (const name of manifest.system) {
    if (owners.has(name)) violations.push(`system extension is also approved: ${name}`);
  }
  for (const rule of manifest.prohibitedByDefault) {
    if (!rule.class) violations.push('invalid prohibited extension class: <unnamed>');
    if (rule.namePattern) {
      try {
        new RegExp(rule.namePattern);
      } catch {
        violations.push(`invalid prohibited extension pattern: ${rule.class}`);
      }
    }
  }
  return violations;
}

/** Verifies PostgreSQL pg_extension rows without performing I/O. */
export function verifyExtensionCatalog(
  manifest: ExtensionManifest,
  enabledProfiles: readonly string[],
  rows: readonly ExtensionCatalogRow[],
): ExtensionVerification {
  const violations = manifestViolations(manifest);
  const approved = new Map(manifest.baseline.map((pin) => [pin.name, pin.version]));
  const installed = new Map<string, string>();
  const system = new Set(manifest.system);

  for (const profile of [...new Set(enabledProfiles)].sort()) {
    const pins = manifest.profiles[profile];
    if (!pins) {
      violations.push(`unknown extension profile: ${profile}`);
      continue;
    }
    for (const pin of pins) approved.set(pin.name, pin.version);
  }

  for (const row of [...rows].sort((left, right) => left.extname.localeCompare(right.extname))) {
    if (system.has(row.extname)) continue;
    if (installed.has(row.extname)) {
      violations.push(`duplicate installed extension: ${row.extname}`);
      continue;
    }
    installed.set(row.extname, row.extversion);
    const prohibited = manifest.prohibitedByDefault.find(
      (rule) =>
        rule.names?.includes(row.extname) ||
        (rule.namePattern !== undefined && new RegExp(rule.namePattern).test(row.extname)),
    );
    if (prohibited) {
      violations.push(`prohibited extension: ${row.extname} (${prohibited.class})`);
      continue;
    }
    const version = approved.get(row.extname);
    if (!version) {
      violations.push(`unapproved extension: ${row.extname}`);
    } else if (version !== row.extversion) {
      violations.push(
        `extension version mismatch: ${row.extname} (expected ${version}, found ${row.extversion})`,
      );
    }
  }

  for (const pin of manifest.baseline) {
    if (!installed.has(pin.name)) violations.push(`missing baseline extension: ${pin.name}`);
  }

  return { ok: violations.length === 0, violations: [...violations].sort() };
}
