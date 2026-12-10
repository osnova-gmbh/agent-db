import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { createDockerResourceLabels, disposableComposeProjectName } from '@agentdb/deployment';
import {
  createObjectStoreReadinessProbe,
  ensureS3Bucket,
  type ObjectStoreConnectionConfig,
} from '../../packages/artifact-store/src/index.ts';
import { dockerBin, runCommand } from '../../scripts/compose.mjs';
import { ensureObjectStoreImage, OBJECT_STORE_IMAGE } from '../../scripts/object-store-image.mjs';

export interface ObjectStoreFixture {
  readonly config: ObjectStoreConnectionConfig;
  readonly containerName: string;
  readonly volumeName: string;
  stopContainer(): Promise<void>;
  startContainer(): Promise<void>;
  cleanup(): Promise<void>;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing test port');
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

async function waitForServer(endpoint: string): Promise<void> {
  const url = `${endpoint}/health`;
  let lastFailure = 'unavailable';
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastFailure = `http-${response.status}`;
    } catch (error) {
      lastFailure = error instanceof Error ? error.name : 'network-error';
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`versitygw object store did not become ready (${lastFailure})`);
}

async function waitForBucket(config: ObjectStoreConnectionConfig): Promise<void> {
  const probe = createObjectStoreReadinessProbe(config);
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const result = await probe.check();
    if (result.ready) return;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error('versitygw bucket did not become ready');
}

function missingDockerResource(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /No such container|No such volume/i.test(message);
}

async function cleanupResources(
  bin: string,
  containerName: string,
  volumeName: string,
): Promise<void> {
  const errors: unknown[] = [];
  try {
    await runCommand(bin, ['rm', '-f', containerName], { timeoutMs: 60_000 });
  } catch (error) {
    if (!missingDockerResource(error)) errors.push(error);
  }
  try {
    await runCommand(bin, ['volume', 'rm', '-f', volumeName], { timeoutMs: 60_000 });
  } catch (error) {
    if (!missingDockerResource(error)) errors.push(error);
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, 'object-store fixture cleanup failed');
  }
}

export async function startObjectStoreFixture(): Promise<ObjectStoreFixture> {
  await ensureObjectStoreImage();
  const uniqueId = randomBytes(4).toString('hex');
  const project = disposableComposeProjectName('artifact-store', uniqueId);
  const containerName = `${project}-versitygw`;
  const volumeName = `${containerName}-data`;
  const port = await freePort();
  const createdAt = new Date().toISOString();
  const labels = createDockerResourceLabels({
    repository: 'agent-db',
    purpose: 'artifact-store-integration',
    owner: 'artifact-store-versitygw',
    createdAt,
    cleanupPermitted: true,
  });
  const labelArgs = Object.entries(labels).flatMap(([key, value]) => [
    '--label',
    `${key}=${value}`,
  ]);
  const bin = dockerBin();
  const config: ObjectStoreConnectionConfig = {
    endpoint: `http://127.0.0.1:${port}`,
    bucket: `hndb-test-artifacts-${uniqueId}`,
    region: 'us-east-1',
    accessKeyId: 'test-access-key',
    secretAccessKey: 'test-secret-key-value',
    forcePathStyle: true,
  };
  try {
    await runCommand(bin, ['volume', 'create', '--name', volumeName, ...labelArgs], {
      timeoutMs: 30_000,
    });
    await runCommand(
      bin,
      [
        'run',
        '-d',
        '--name',
        containerName,
        '-p',
        `127.0.0.1:${port}:7070`,
        '-v',
        `${volumeName}:/data`,
        ...labelArgs,
        '-e',
        'ROOT_ACCESS_KEY_ID=test-access-key',
        '-e',
        'ROOT_SECRET_ACCESS_KEY=test-secret-key-value',
        OBJECT_STORE_IMAGE,
      ],
      { timeoutMs: 120_000 },
    );
    await waitForServer(config.endpoint);
    await ensureS3Bucket(config);
    await waitForBucket(config);
  } catch (error) {
    try {
      await cleanupResources(bin, containerName, volumeName);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'object-store fixture startup and cleanup failed',
      );
    }
    throw error;
  }
  return {
    config,
    containerName,
    volumeName,
    async stopContainer() {
      await runCommand(bin, ['stop', containerName], { timeoutMs: 60_000 });
    },
    async startContainer() {
      await runCommand(bin, ['start', containerName], { timeoutMs: 60_000 });
      await waitForServer(config.endpoint);
      await waitForBucket(config);
    },
    async cleanup() {
      await cleanupResources(bin, containerName, volumeName);
    },
  };
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
