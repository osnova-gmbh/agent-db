import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { wrapObjectStoreError } from './errors.js';
import { assertObjectStoreConfig } from './config.js';
import { assertFilesystemArtifactRoot } from './filesystem-store.js';
import { createS3Client } from './s3-store.js';
import type { ObjectStoreConnectionConfig } from './types.js';

export interface ObjectStoreReadinessResult {
  readonly ready: boolean;
  readonly detail?: string;
}

export interface ObjectStoreReadinessProbe {
  check(): Promise<ObjectStoreReadinessResult>;
}

export function createObjectStoreReadinessProbe(
  config: ObjectStoreConnectionConfig,
): ObjectStoreReadinessProbe {
  assertObjectStoreConfig(config);
  return {
    async check() {
      // Each check owns its client so repeated checks never reuse a destroyed one.
      const client = createS3Client(config);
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

export function createFilesystemReadinessProbe(root: string): ObjectStoreReadinessProbe {
  return {
    async check() {
      try {
        await assertFilesystemArtifactRoot(root);
        return { ready: true };
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'artifact root unavailable';
        return { ready: false, detail };
      }
    },
  };
}
