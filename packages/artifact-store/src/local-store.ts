import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';
import { ArtifactStoreError } from './errors.js';
import { bytesToAsyncIterable, collectBoundedBody } from './streaming.js';
import { deleteLocalTenantPrefix } from './tenant-prefix.js';
import {
  DEFAULT_MAX_ARTIFACT_BYTES,
  type ArtifactStoreBackend,
  type LocalArtifactStore,
} from './types.js';

function sanitizeHandle(handle: string): string {
  return handle.replace(/[^a-zA-Z0-9/_-]/g, '_');
}

export function createLocalArtifactStore(
  root: string,
  maxArtifactBytes = DEFAULT_MAX_ARTIFACT_BYTES,
): LocalArtifactStore {
  if (!root.trim()) {
    throw new ArtifactStoreError('invalid_config', 'local artifact root is required');
  }
  const fileFor = (handle: string) => join(root, sanitizeHandle(handle));
  const store: LocalArtifactStore = {
    root,
    async write(handle, bytes) {
      const path = fileFor(handle);
      try {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, Buffer.from(bytes));
      } catch (error) {
        throw new ArtifactStoreError(
          'unavailable',
          error instanceof Error ? error.message : 'artifact write failed',
        );
      }
    },
    async read(handle) {
      try {
        return await readFile(fileFor(handle));
      } catch (error) {
        throw new ArtifactStoreError(
          'not_found',
          error instanceof Error ? error.message : 'artifact missing',
        );
      }
    },
    async put(body, metadata) {
      const collected = await collectBoundedBody(body, maxArtifactBytes);
      if (metadata.sha256 && metadata.sha256 !== collected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      if (metadata.size > 0 && metadata.size !== collected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      const handle = metadata.sha256 || collected.sha256;
      await store.write(handle, collected.bytes);
      return {
        handle,
        sha256: collected.sha256,
        size: collected.size,
        mediaType: metadata.mediaType,
        classification: metadata.classification,
      };
    },
    async get(handle) {
      return bytesToAsyncIterable(await store.read(handle));
    },
    async verify(handle, expected) {
      const bytes = await store.read(handle);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      if (sha256 !== expected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      if (bytes.byteLength !== expected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
    },
    async deleteClaimed(input) {
      try {
        await rm(fileFor(input.handle), { force: true });
      } catch (error) {
        throw new ArtifactStoreError(
          'unavailable',
          error instanceof Error ? error.message : 'artifact delete failed',
        );
      }
    },
    async reconcile() {
      return;
    },
    deleteTenantPrefix: (tenantId) => deleteLocalTenantPrefix(root, tenantId),
    async close() {
      return;
    },
  };
  return store;
}

export function createApiTransfer(store: ArtifactStoreBackend): ApiArtifactTransferPort {
  return {
    capability: 'api-artifact-transfer',
    put: (body, metadata) => store.put(body, metadata),
    get: (handle) => store.get(handle),
    writeHandle: async (handle, body, expected) => {
      const collected = await collectBoundedBody(body, DEFAULT_MAX_ARTIFACT_BYTES);
      if (expected.sha256 && expected.sha256 !== collected.sha256) {
        throw new ArtifactStoreError('hash_mismatch', 'artifact hash mismatch');
      }
      if (expected.size && expected.size > 0 && expected.size !== collected.size) {
        throw new ArtifactStoreError('size_mismatch', 'artifact size mismatch');
      }
      await store.write(handle, collected.bytes);
      return { sha256: collected.sha256, size: collected.size };
    },
    verifyHandle: (handle, expected) => store.verify(handle, expected),
  };
}

export function createCoordinatorRetention(
  store: ArtifactStoreBackend,
): CoordinatorArtifactRetentionPort {
  return {
    capability: 'coordinator-artifact-retention',
    deleteClaimed: (input) => store.deleteClaimed(input),
    reconcile: () => store.reconcile(),
    deleteTenantPrefix: (tenantId) => store.deleteTenantPrefix(tenantId),
  };
}
