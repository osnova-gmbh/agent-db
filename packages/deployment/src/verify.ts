import type { AgentDbDeploymentConfig } from './config/load.js';
import { type CompositionResult, unconfiguredComposition } from './composition.js';
import { runDeploymentVerify } from './wiring/verify-run.js';

export interface ConfiguredVerifierComposition {
  readonly state: 'configured';
  readonly command: 'verify';
  readonly config: AgentDbDeploymentConfig;
  readonly run: () => Promise<void>;
}

export type VerifierComposition = CompositionResult<ConfiguredVerifierComposition>;

export interface ComposeVerifierInput {
  readonly config?: AgentDbDeploymentConfig;
}

/** Composition root for the verify command. */
export function composeVerifier(input: ComposeVerifierInput = {}): VerifierComposition {
  if (!input.config) {
    return unconfiguredComposition([
      {
        path: 'config',
        code: 'missing-required',
        message: 'deployment configuration is required before verify composition',
      },
    ]);
  }
  return {
    state: 'configured',
    command: 'verify',
    config: input.config,
    run: () => runDeploymentVerify(input.config!),
  };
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
  readonly schema?: string;
}

export type ExtensionVerificationCode =
  | 'disabled-profile'
  | 'duplicate-extension'
  | 'missing-enabled-profile'
  | 'missing-required'
  | 'prohibited-extension'
  | 'schema-mismatch'
  | 'unknown-profile'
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
  /** When false, only checks installed extensions plus required optional-profile activations. */
  readonly requireBaseline?: boolean;
}

const SYSTEM_EXTENSIONS = new Set(['plpgsql']);
const OPTIONAL_EXTENSION_SCHEMA = 'public';
const SAFE_EXTENSION_NAME = /^[a-z][a-z0-9_]*$/;
const SAFE_EXTENSION_VERSION = /^[0-9]+(?:\.[0-9]+)*$/;

/** Resolves manifest-pinned optional extensions for the explicitly enabled profiles. */
export function resolveOptionalProfileExtensions(
  policy: ExtensionManifestPolicy,
  enabledProfiles: readonly string[],
): readonly OptionalExtensionManifestEntry[] {
  const knownProfiles = new Set(policy.optional.map((extension) => extension.profile));
  const enabled = new Set<string>();
  for (const profile of enabledProfiles) {
    if (!knownProfiles.has(profile)) {
      throw new Error(`unsupported extension profile: ${profile}`);
    }
    enabled.add(profile);
  }
  const prohibited = new Set(policy.prohibited.names);
  const selected: OptionalExtensionManifestEntry[] = [];
  for (const extension of policy.optional) {
    if (!enabled.has(extension.profile)) continue;
    if (prohibited.has(extension.name)) {
      throw new Error(`prohibited extension cannot be enabled: ${extension.name}`);
    }
    selected.push(extension);
  }
  return selected;
}

/**
 * Generates deployment-authority SQL statements to activate manifest-pinned
 * optional extensions for the explicitly enabled profiles.
 */
export function optionalExtensionInstallStatements(
  policy: ExtensionManifestPolicy,
  enabledProfiles: readonly string[],
): string[] {
  return resolveOptionalProfileExtensions(policy, enabledProfiles).map((extension) => {
    if (!SAFE_EXTENSION_NAME.test(extension.name)) {
      throw new Error(`invalid extension identifier in manifest: ${extension.name}`);
    }
    if (!SAFE_EXTENSION_VERSION.test(extension.version)) {
      throw new Error(`invalid extension version in manifest: ${extension.version}`);
    }
    return `CREATE EXTENSION IF NOT EXISTS "${extension.name}" SCHEMA ${OPTIONAL_EXTENSION_SCHEMA} VERSION '${extension.version}';`;
  });
}

/** Deterministically verifies normalized installed-extension catalog data. */
export function verifyInstalledExtensions({
  policy,
  installedExtensions,
  enabledProfiles = [],
  requireBaseline = true,
}: ExtensionVerificationInput): ExtensionVerificationResult {
  const diagnostics: ExtensionVerificationDiagnostic[] = [];
  const knownProfiles = new Set(policy.optional.map((extension) => extension.profile));
  const enabled = new Set<string>();
  const unknownProfiles = new Set<string>();
  for (const profile of enabledProfiles) {
    if (!knownProfiles.has(profile)) {
      if (!unknownProfiles.has(profile)) {
        unknownProfiles.add(profile);
        diagnostics.push({
          code: 'unknown-profile',
          extension: profile,
          message: `extension profile ${profile} is not in the release manifest`,
        });
      }
      continue;
    }
    enabled.add(profile);
  }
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
    if (optionalEntry && row.schema !== undefined && row.schema !== OPTIONAL_EXTENSION_SCHEMA) {
      diagnostics.push({
        code: 'schema-mismatch',
        extension: row.name,
        message: `extension ${row.name} is installed in schema ${row.schema}; expected ${OPTIONAL_EXTENSION_SCHEMA}`,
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

  if (requireBaseline) {
    for (const extension of policy.required) {
      if (!installed.has(extension.name)) {
        diagnostics.push({
          code: 'missing-required',
          extension: extension.name,
          message: `required extension ${extension.name} is not installed`,
        });
      }
    }
  }

  for (const extension of policy.optional) {
    if (enabled.has(extension.profile) && !installed.has(extension.name)) {
      diagnostics.push({
        code: 'missing-enabled-profile',
        extension: extension.name,
        message: `enabled profile ${extension.profile} requires extension ${extension.name}`,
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
