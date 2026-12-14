import { isAbsolute } from 'node:path';
import { assertObjectStoreConfig, configuredObjectStoreFromEnv } from './config.js';
import { ArtifactStoreError } from './errors.js';
import { createFilesystemArtifactStore } from './filesystem-store.js';
import {
  createFilesystemReadinessProbe,
  createObjectStoreReadinessProbe,
  type ObjectStoreReadinessProbe,
} from './readiness.js';
import { createS3ArtifactStore } from './s3-store.js';
import type { ArtifactStoreBackend, ObjectStoreConnectionConfig } from './types.js';

export type ArtifactStoreBackendKind = 'filesystem' | 's3';

export type ArtifactStoreSettings =
  | { readonly backend: 'filesystem'; readonly root: string; readonly maxArtifactBytes?: number }
  | { readonly backend: 's3'; readonly objectStore: ObjectStoreConnectionConfig };

const BACKEND_KINDS: readonly ArtifactStoreBackendKind[] = ['filesystem', 's3'];

/** Why an artifact backend selection is incomplete; `field` names the setting at fault. */
export interface ArtifactStoreSelectionIssue {
  readonly field: 'backend' | 'root';
  readonly code: 'missing-required' | 'invalid-artifact-store' | 'invalid-artifact-root';
  readonly message: string;
}

/**
 * The selected backend. With an `issue`, the selection is a best guess for further
 * validation only: an unresolved backend reads as s3 and a missing root as ''.
 */
export type ArtifactStoreSelection =
  | { readonly backend: 's3'; readonly issue?: ArtifactStoreSelectionIssue }
  | {
      readonly backend: 'filesystem';
      readonly root: string;
      readonly issue?: ArtifactStoreSelectionIssue;
    };

/**
 * The one parser of AGENTDB_ARTIFACT_STORE and AGENTDB_ARTIFACT_ROOT, shared by
 * artifactStoreSettingsFromEnv and the deployment config loader. When the backend is
 * unset, installs that configure AGENTDB_OBJECT_STORE_ENDPOINT keep the S3 backend;
 * the filesystem backend is never inferred and never defaults to a temporary directory.
 */
export function selectArtifactStoreBackend(env: NodeJS.ProcessEnv): ArtifactStoreSelection {
  const raw = env.AGENTDB_ARTIFACT_STORE?.trim().toLowerCase();
  if (!raw) {
    if (env.AGENTDB_OBJECT_STORE_ENDPOINT?.trim()) return { backend: 's3' };
    return {
      backend: 's3',
      issue: {
        field: 'backend',
        code: 'missing-required',
        message: 'AGENTDB_ARTIFACT_STORE is required (filesystem or s3)',
      },
    };
  }
  if (!(BACKEND_KINDS as readonly string[]).includes(raw)) {
    return {
      backend: 's3',
      issue: {
        field: 'backend',
        code: 'invalid-artifact-store',
        message: 'AGENTDB_ARTIFACT_STORE must be filesystem or s3',
      },
    };
  }
  if (raw === 's3') return { backend: 's3' };
  const root = env.AGENTDB_ARTIFACT_ROOT?.trim() ?? '';
  if (!root) {
    return {
      backend: 'filesystem',
      root,
      issue: {
        field: 'root',
        code: 'missing-required',
        message: 'AGENTDB_ARTIFACT_ROOT is required for the filesystem artifact store',
      },
    };
  }
  if (!isAbsolute(root)) {
    return {
      backend: 'filesystem',
      root,
      issue: {
        field: 'root',
        code: 'invalid-artifact-root',
        message: 'AGENTDB_ARTIFACT_ROOT must be an absolute path',
      },
    };
  }
  return { backend: 'filesystem', root };
}

/** Reads the artifact backend settings, throwing invalid_config when they are incomplete. */
export function artifactStoreSettingsFromEnv(env: NodeJS.ProcessEnv): ArtifactStoreSettings {
  const selection = selectArtifactStoreBackend(env);
  if (selection.issue) {
    throw new ArtifactStoreError('invalid_config', selection.issue.message);
  }
  if (selection.backend === 's3') {
    return { backend: 's3', objectStore: configuredObjectStoreFromEnv(env) };
  }
  return { backend: 'filesystem', root: selection.root };
}

export function createArtifactStoreBackend(settings: ArtifactStoreSettings): ArtifactStoreBackend {
  switch (settings.backend) {
    case 'filesystem':
      return createFilesystemArtifactStore(
        settings.root,
        settings.maxArtifactBytes === undefined
          ? {}
          : { maxArtifactBytes: settings.maxArtifactBytes },
      );
    case 's3':
      assertObjectStoreConfig(settings.objectStore);
      return createS3ArtifactStore(settings.objectStore);
    default:
      throw new ArtifactStoreError('invalid_config', 'unsupported artifact store backend');
  }
}

export function createArtifactStoreReadinessProbe(
  settings: ArtifactStoreSettings,
): ObjectStoreReadinessProbe {
  switch (settings.backend) {
    case 'filesystem':
      return createFilesystemReadinessProbe(settings.root);
    case 's3':
      return createObjectStoreReadinessProbe(settings.objectStore);
    default:
      throw new ArtifactStoreError('invalid_config', 'unsupported artifact store backend');
  }
}
