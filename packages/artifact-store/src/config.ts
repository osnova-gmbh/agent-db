import { ArtifactStoreError } from './errors.js';
import type { ObjectStoreConnectionConfig } from './types.js';

function requireField(value: string | undefined, field: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new ArtifactStoreError('invalid_config', `object store ${field} is required`);
  }
  return trimmed;
}

export function assertObjectStoreConfig(
  config: Partial<ObjectStoreConnectionConfig>,
): asserts config is ObjectStoreConnectionConfig {
  requireField(config.endpoint, 'endpoint');
  requireField(config.bucket, 'bucket');
  requireField(config.region, 'region');
  requireField(config.accessKeyId, 'access key');
  requireField(config.secretAccessKey, 'secret key');
  if (typeof config.forcePathStyle !== 'boolean') {
    throw new ArtifactStoreError('invalid_config', 'object store path-style flag is required');
  }
}

export function configuredObjectStoreFromEnv(env: NodeJS.ProcessEnv): ObjectStoreConnectionConfig {
  const pathStyle = env.AGENTDB_OBJECT_STORE_PATH_STYLE?.trim().toLowerCase();
  return {
    endpoint: requireField(env.AGENTDB_OBJECT_STORE_ENDPOINT, 'endpoint'),
    bucket: requireField(env.AGENTDB_OBJECT_STORE_BUCKET, 'bucket'),
    region: requireField(env.AGENTDB_OBJECT_STORE_REGION ?? 'us-east-1', 'region'),
    accessKeyId: requireField(env.AGENTDB_OBJECT_STORE_ACCESS_KEY, 'access key'),
    secretAccessKey: requireField(env.AGENTDB_OBJECT_STORE_SECRET_KEY, 'secret key'),
    forcePathStyle: pathStyle === 'true' || pathStyle === '1' || pathStyle === 'path',
  };
}
