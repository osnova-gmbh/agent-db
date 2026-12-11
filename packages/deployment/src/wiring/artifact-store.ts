import {
  createArtifactStoreReadinessProbe,
  type ArtifactStoreSettings,
} from '@agentdb/artifact-store';
import type { AgentDbDeploymentConfig } from '../config/types.js';
import { secretValue } from './env.js';

/**
 * Builds artifact store settings from validated deployment config. S3 credentials are
 * read from the referenced environment variables and are required only for s3.
 */
export function artifactStoreSettingsFromConfig(
  config: AgentDbDeploymentConfig,
  env: NodeJS.ProcessEnv,
): ArtifactStoreSettings {
  if (config.artifactStore.backend === 'filesystem') {
    return { backend: 'filesystem', root: config.artifactStore.root };
  }
  return {
    backend: 's3',
    objectStore: {
      endpoint: config.objectStore.endpoint,
      bucket: config.objectStore.bucket,
      region: config.objectStore.region,
      accessKeyId: secretValue(env, config.objectStore.accessKey.envVar),
      secretAccessKey: secretValue(env, config.objectStore.secretKey.envVar),
      forcePathStyle: true,
    },
  };
}

/** Throws unless the configured artifact store is usable right now. */
export async function assertArtifactStoreReady(settings: ArtifactStoreSettings): Promise<void> {
  const result = await createArtifactStoreReadinessProbe(settings).check();
  if (!result.ready) {
    const store =
      settings.backend === 'filesystem'
        ? `filesystem artifact store at ${settings.root}`
        : 's3 artifact store';
    throw new Error(`${store} unavailable: ${result.detail ?? 'readiness check failed'}`);
  }
}
