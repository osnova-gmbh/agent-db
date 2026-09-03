import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type {
  ApiArtifactTransferPort,
  CoordinatorArtifactRetentionPort,
} from '@agentdb/application';

type ArtifactMetadata = {
  sha256: string;
  size: number;
  mediaType: string;
  classification: string;
};

export interface LocalArtifactStore {
  readonly root: string;
  write(handle: string, bytes: Uint8Array): Promise<void>;
  read(handle: string): Promise<Uint8Array>;
  put(
    body: AsyncIterable<Uint8Array>,
    metadata: Omit<ArtifactMetadata, 'handle'>,
  ): Promise<ArtifactMetadata & { handle: string }>;
  get(handle: string): Promise<AsyncIterable<Uint8Array>>;
  deleteClaimed(input: {
    handle: string;
    retentionClaimId: string;
    auditId: string;
  }): Promise<void>;
  reconcile(): Promise<void>;
}

async function collect(body: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  try {
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'artifact read failed');
  }
  return Buffer.concat(chunks);
}

export function createLocalArtifactStore(root: string): LocalArtifactStore {
  const fileFor = (handle: string) => join(root, handle.replace(/[^a-zA-Z0-9/_-]/g, '_'));
  const store: LocalArtifactStore = {
    root,
    async write(handle, bytes) {
      const path = fileFor(handle);
      try {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, Buffer.from(bytes));
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'artifact write failed');
      }
    },
    async read(handle) {
      try {
        return await readFile(fileFor(handle));
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'artifact missing');
      }
    },
    async put(body, metadata) {
      const bytes = await collect(body);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const handle = metadata.sha256 || sha256;
      await store.write(handle, bytes);
      return {
        handle,
        sha256,
        size: bytes.byteLength,
        mediaType: metadata.mediaType,
        classification: metadata.classification,
      };
    },
    async get(handle) {
      const bytes = await store.read(handle);
      return (async function* () {
        yield bytes;
      })();
    },
    async deleteClaimed(input) {
      try {
        await rm(fileFor(input.handle), { force: true });
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'artifact delete failed');
      }
    },
    async reconcile() {
      return;
    },
  };
  return store;
}

export function createApiTransfer(store: LocalArtifactStore): ApiArtifactTransferPort {
  return {
    capability: 'api-artifact-transfer',
    put: (body, metadata) => store.put(body, metadata),
    get: (handle) => store.get(handle),
  };
}

export function createCoordinatorRetention(
  store: LocalArtifactStore,
): CoordinatorArtifactRetentionPort {
  return {
    capability: 'coordinator-artifact-retention',
    deleteClaimed: (input) => store.deleteClaimed(input),
    reconcile: () => store.reconcile(),
  };
}
