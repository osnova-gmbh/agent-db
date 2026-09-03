import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { wrapObjectStoreError } from './errors.js';
import { assertObjectStoreConfig } from './config.js';
import type { ObjectStoreConnectionConfig } from './types.js';

export interface ObjectStoreReadinessResult {
  readonly ready: boolean;
  readonly detail?: string;
}

export interface ObjectStoreReadinessProbe {
  check(): Promise<ObjectStoreReadinessResult>;
}

function createS3Client(config: ObjectStoreConnectionConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export function createObjectStoreReadinessProbe(
  config: ObjectStoreConnectionConfig,
): ObjectStoreReadinessProbe {
  assertObjectStoreConfig(config);
  const client = createS3Client(config);
  return {
    async check() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
        return { ready: true };
      } catch (error) {
        const mapped = wrapObjectStoreError(error, 'object store readiness failed');
        return { ready: false, detail: mapped.message };
      } finally {
        client.destroy();
      }
    },
  };
}
