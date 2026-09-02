export interface VerifierComposition {
  readonly command: 'verify';
  readonly configured: false;
}

export interface ExtensionManifestEntry {
  readonly name: string;
  readonly version: string;
}

export interface OptionalExtensionManifestEntry extends ExtensionManifestEntry {
  readonly profile: string;
}

export interface ExtensionManifestPolicy {
  readonly required: readonly ExtensionManifestEntry[];
  readonly optional: readonly OptionalExtensionManifestEntry[];
  readonly prohibited: {
    readonly names: readonly string[];
    readonly categories: readonly string[];
  };
}

/** A normalized row pre-read from pg_catalog.pg_extension. */
export interface InstalledExtensionCatalogRow {
  readonly name: string;
  readonly version: string;
}

export type ExtensionVerificationCode =
  | 'disabled-profile'
  | 'duplicate-extension'
  | 'missing-required'
  | 'prohibited-extension'
  | 'unmanifested-extension'
  | 'version-mismatch';

export interface ExtensionVerificationDiagnostic {
  readonly code: ExtensionVerificationCode;
  readonly extension: string;
  readonly message: string;
}

export interface ExtensionVerificationResult {
  readonly ok: boolean;
  readonly diagnostics: readonly ExtensionVerificationDiagnostic[];
}

export interface ExtensionVerificationInput {
  readonly policy: ExtensionManifestPolicy;
  readonly installedExtensions: readonly InstalledExtensionCatalogRow[];
  readonly enabledProfiles?: readonly string[];
}

const SYSTEM_EXTENSIONS = new Set(['plpgsql']);

/** Deterministically verifies normalized installed-extension catalog data. */
export function verifyInstalledExtensions({
  policy,
  installedExtensions,
  enabledProfiles = [],
}: ExtensionVerificationInput): ExtensionVerificationResult {
  const diagnostics: ExtensionVerificationDiagnostic[] = [];
  const enabled = new Set(enabledProfiles);
  const required = new Map(policy.required.map((extension) => [extension.name, extension]));
  const optional = new Map(policy.optional.map((extension) => [extension.name, extension]));
  const prohibited = new Set(policy.prohibited.names);
  const installed = new Map<string, InstalledExtensionCatalogRow>();

  for (const row of installedExtensions) {
    if (SYSTEM_EXTENSIONS.has(row.name)) continue;
    if (installed.has(row.name)) {
      diagnostics.push({
        code: 'duplicate-extension',
        extension: row.name,
        message: `extension ${row.name} appears more than once in the installed catalog`,
      });
      continue;
    }
    installed.set(row.name, row);

    if (prohibited.has(row.name)) {
      diagnostics.push({
        code: 'prohibited-extension',
        extension: row.name,
        message: `extension ${row.name} is explicitly prohibited`,
      });
      continue;
    }

    const manifestEntry = required.get(row.name) ?? optional.get(row.name);
    if (!manifestEntry) {
      diagnostics.push({
        code: 'unmanifested-extension',
        extension: row.name,
        message: `extension ${row.name} is not in the release manifest`,
      });
      continue;
    }

    const optionalEntry = optional.get(row.name);
    if (optionalEntry && !enabled.has(optionalEntry.profile)) {
      diagnostics.push({
        code: 'disabled-profile',
        extension: row.name,
        message: `extension ${row.name} requires enabled profile ${optionalEntry.profile}`,
      });
    }
    if (row.version !== manifestEntry.version) {
      diagnostics.push({
        code: 'version-mismatch',
        extension: row.name,
        message: `extension ${row.name} has version ${row.version}; expected ${manifestEntry.version}`,
      });
    }
  }

  for (const extension of policy.required) {
    if (!installed.has(extension.name)) {
      diagnostics.push({
        code: 'missing-required',
        extension: extension.name,
        message: `required extension ${extension.name} is not installed`,
      });
    }
  }

  diagnostics.sort((left, right) =>
    left.extension === right.extension
      ? left.code.localeCompare(right.code)
      : left.extension.localeCompare(right.extension),
  );
  return { ok: diagnostics.length === 0, diagnostics };
}

export function composeVerifier(): VerifierComposition {
  return { command: 'verify', configured: false };
}
