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

/**
 * Reads the artifact backend from AGENTDB_ARTIFACT_STORE. When unset, installs that
 * configure AGENTDB_OBJECT_STORE_ENDPOINT keep the S3 backend; the filesystem backend
 * is never inferred and never defaults to a temporary directory.
 */
export function artifactStoreSettingsFromEnv(env: NodeJS.ProcessEnv): ArtifactStoreSettings {
  const raw = env.AGENTDB_ARTIFACT_STORE?.trim().toLowerCase();
  let backend: ArtifactStoreBackendKind;
  if (!raw) {
    if (!env.AGENTDB_OBJECT_STORE_ENDPOINT?.trim()) {
      throw new ArtifactStoreError(
        'invalid_config',
        'AGENTDB_ARTIFACT_STORE is required (filesystem or s3)',
      );
    }
    backend = 's3';
  } else if ((BACKEND_KINDS as readonly string[]).includes(raw)) {
    backend = raw as ArtifactStoreBackendKind;
  } else {
    throw new ArtifactStoreError(
      'invalid_config',
      'AGENTDB_ARTIFACT_STORE must be filesystem or s3',
    );
  }
  if (backend === 's3') {
    return { backend, objectStore: configuredObjectStoreFromEnv(env) };
  }
  const root = env.AGENTDB_ARTIFACT_ROOT?.trim();
  if (!root) {
    throw new ArtifactStoreError(
      'invalid_config',
      'AGENTDB_ARTIFACT_ROOT is required for the filesystem artifact store',
    );
  }
  if (!isAbsolute(root)) {
    throw new ArtifactStoreError(
      'invalid_config',
      'AGENTDB_ARTIFACT_ROOT must be an absolute path',
    );
  }
  return { backend, root };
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
