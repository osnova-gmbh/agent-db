import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createFilesystemArtifactStore,
  createS3ArtifactStore,
  type ArtifactStoreBackend,
  type ObjectStoreConnectionConfig,
} from '../../packages/artifact-store/src/index.ts';
import { preflightDocker } from '../../scripts/compose.mjs';
import { startS3TestServer, type S3TestServer } from './s3-test-server-fixture.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const migrateScript = join(repoRoot, 'scripts', 'artifact-migrate.mjs');
const MiB = 1024 * 1024;

interface Seeded {
  readonly handle: string;
  readonly bytes: Buffer;
  readonly sha256: string;
}

interface Summary {
  readonly mode: string;
  readonly total: number;
  readonly copied: number;
  readonly skipped: number;
  readonly failed: number;
  readonly conflicts: number;
  readonly missing: number;
  readonly bytes: number;
}

interface CliResult {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly summary: Summary | undefined;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function seed(handle: string, size: number): Seeded {
  const bytes = randomBytes(size);
  return { handle, bytes, sha256: sha256(bytes) };
}

function cliEnv(objectStore: ObjectStoreConnectionConfig): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('AGENTDB_OBJECT_STORE_') || key.startsWith('AGENTDB_ARTIFACT_')) continue;
    env[key] = value;
  }
  return {
    ...env,
    AGENTDB_OBJECT_STORE_ENDPOINT: objectStore.endpoint,
    AGENTDB_OBJECT_STORE_BUCKET: objectStore.bucket,
    AGENTDB_OBJECT_STORE_REGION: objectStore.region,
    AGENTDB_OBJECT_STORE_ACCESS_KEY: objectStore.accessKeyId,
    AGENTDB_OBJECT_STORE_SECRET_KEY: objectStore.secretAccessKey,
    AGENTDB_OBJECT_STORE_PATH_STYLE: objectStore.forcePathStyle ? 'true' : 'false',
  };
}

function runMigrate(
  args: readonly string[],
  objectStore: ObjectStoreConnectionConfig,
  options: { killAfterCopied?: number } = {},
): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [migrateScript, ...args], {
      cwd: repoRoot,
      env: cliEnv(objectStore),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let copied = 0;
    let killed = false;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
      if (options.killAfterCopied === undefined || killed) return;
      copied = stderr.split('\n').filter((line) => line.includes('"result":"copied"')).length;
      if (copied >= options.killAfterCopied) {
        killed = true;
        child.kill('SIGKILL');
      }
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), 240_000);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const last = stdout.trim().split('\n').filter(Boolean).at(-1);
      let summary: Summary | undefined;
      try {
        summary = last ? (JSON.parse(last) as Summary) : undefined;
      } catch {
        summary = undefined;
      }
      if (
        stdout.includes(objectStore.secretAccessKey) ||
        stderr.includes(objectStore.secretAccessKey)
      ) {
        reject(new Error('migration output contains the object store secret'));
        return;
      }
      resolve({ code, signal, stdout, stderr, summary });
    });
  });
}

async function expectStoreHolds(store: ArtifactStoreBackend, items: readonly Seeded[]) {
  for (const item of items) {
    await store.verify(item.handle, { sha256: item.sha256, size: item.bytes.byteLength });
    const bytes = Buffer.from(await store.read(item.handle));
    expect(bytes.equals(item.bytes)).toBe(true);
  }
}

/** Every regular file below root, as handles; dot-prefixed names are store bookkeeping. */
async function visibleFiles(root: string): Promise<{ handles: string[]; hidden: number }> {
  const handles: string[] = [];
  let hidden = 0;
  async function visit(directory: string, segments: string[]): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) {
        hidden += 1;
        continue;
      }
      if (entry.isDirectory()) await visit(join(directory, entry.name), [...segments, entry.name]);
      else handles.push([...segments, entry.name].join('/'));
    }
  }
  await visit(root, []);
  return { handles: handles.sort(), hidden };
}

describe('artifact migration between S3 and filesystem backends', () => {
  let sourceServer: S3TestServer | undefined;
  let targetServer: S3TestServer | undefined;
  let workDir = '';
  const items: Seeded[] = [
    seed('t/tenant-a/u/upload-empty/g/1', 0),
    seed('t/tenant-a/u/upload-one/g/1', 1),
    seed('t/tenant-a/u/upload-small/g/2', 4096),
    seed('t/tenant-a/u/upload-chunk/g/1', 64 * 1024 + 1),
    seed('t/tenant-a/u/upload-large/g/1', Math.floor(1.5 * MiB)),
    seed('t/tenant-b/u/upload-large/g/7', 3 * MiB + 17),
    seed('t/tenant-b/u/nested/g/1', 513),
  ];
  const putStyle = seed('placeholder', 2048);
  items.push({ ...putStyle, handle: putStyle.sha256 });
  const total = items.length;
  const totalBytes = items.reduce((sum, item) => sum + item.bytes.byteLength, 0);

  beforeAll(async () => {
    await preflightDocker();
    sourceServer = await startS3TestServer();
    targetServer = await startS3TestServer();
    workDir = await mkdtemp(join(tmpdir(), 'agentdb-artifact-migrate-'));
    const source = createS3ArtifactStore(sourceServer.config);
    try {
      for (const item of items) await source.write(item.handle, item.bytes);
    } finally {
      await source.close?.();
    }
  }, 300_000);

  afterAll(async () => {
    await sourceServer?.cleanup();
    await targetServer?.cleanup();
    if (workDir) await rm(workDir, { recursive: true, force: true });
  }, 120_000);

  function servers(): { source: S3TestServer; target: S3TestServer } {
    if (!sourceServer || !targetServer) throw new Error('S3 test servers unavailable');
    return { source: sourceServer, target: targetServer };
  }

  it('copies S3 to filesystem with unchanged handles and verified bytes', async () => {
    const { source } = servers();
    const root = join(workDir, 'fs-target');
    const first = await runMigrate(
      ['--from', 's3', '--to', 'filesystem', '--root', root],
      source.config,
    );
    expect(first.code).toBe(0);
    expect(first.summary).toMatchObject({
      mode: 'copy',
      total,
      copied: total,
      skipped: 0,
      failed: 0,
      conflicts: 0,
      bytes: totalBytes,
    });
    const store = createFilesystemArtifactStore(root);
    await expectStoreHolds(store, items);
    const files = await visibleFiles(root);
    expect(files.handles).toEqual(items.map((item) => item.handle).sort());
    expect(files.hidden).toBe(0);
    if (process.platform !== 'win32') {
      for (const item of items) {
        const info = await stat(join(root, ...item.handle.split('/')));
        expect(info.mode & 0o777).toBe(0o600);
      }
      expect((await stat(join(root, 't', 'tenant-a'))).mode & 0o777).toBe(0o700);
    }

    const again = await runMigrate(
      ['--from', 's3', '--to', 'filesystem', '--root', root],
      source.config,
    );
    expect(again.code).toBe(0);
    expect(again.summary).toMatchObject({ total, copied: 0, skipped: total, bytes: 0 });

    const verify = await runMigrate(
      ['--from', 's3', '--to', 'filesystem', '--root', root, '--verify-only'],
      source.config,
    );
    expect(verify.code).toBe(0);
    expect(verify.summary).toMatchObject({
      mode: 'verify-only',
      total,
      copied: 0,
      skipped: total,
      missing: 0,
      conflicts: 0,
      failed: 0,
    });
  }, 240_000);

  it('copies filesystem to a second S3 server with recorded digests', async () => {
    const { target } = servers();
    const root = join(workDir, 'fs-target');
    const result = await runMigrate(
      ['--from', 'filesystem', '--to', 's3', '--root', root],
      target.config,
    );
    expect(result.code).toBe(0);
    expect(result.summary).toMatchObject({ total, copied: total, failed: 0, bytes: totalBytes });
    const store = createS3ArtifactStore(target.config);
    try {
      await expectStoreHolds(store, items);
      for (const item of items) {
        expect(await store.head(item.handle)).toEqual({
          size: item.bytes.byteLength,
          sha256: item.sha256,
        });
      }
      const listed: string[] = [];
      for await (const entry of store.list()) listed.push(entry.handle);
      expect(listed.sort()).toEqual(items.map((item) => item.handle).sort());
    } finally {
      await store.close?.();
    }
    const verify = await runMigrate(
      ['--from', 'filesystem', '--to', 's3', '--root', root, '--verify-only'],
      target.config,
    );
    expect(verify.code).toBe(0);
    expect(verify.summary).toMatchObject({ total, skipped: total, missing: 0, conflicts: 0 });
  }, 240_000);

  it('resumes after the process is killed mid-run without partial objects', async () => {
    const { source } = servers();
    const resumeItems = Array.from({ length: 24 }, (_, index) =>
      seed(`t/resume/u/upload-${String(index).padStart(2, '0')}/g/1`, MiB + index * 4099),
    );
    const store = createS3ArtifactStore(source.config);
    try {
      for (const item of resumeItems) await store.write(item.handle, item.bytes);
    } finally {
      await store.close?.();
    }
    const root = join(workDir, 'fs-resume');
    const args = ['--from', 's3', '--to', 'filesystem', '--root', root, '--prefix', 't/resume/'];
    const interrupted = await runMigrate([...args, '--log-objects'], source.config, {
      killAfterCopied: 2,
    });
    expect(interrupted.code === 0 && interrupted.signal === null).toBe(false);
    expect(interrupted.summary).toBeUndefined();

    // Every object visible at the target after the kill is complete and correct;
    // an interrupted write may only leave a dot-prefixed temporary file behind.
    const target = createFilesystemArtifactStore(root);
    const afterKill = await visibleFiles(root);
    expect(afterKill.handles.length).toBeGreaterThanOrEqual(2);
    expect(afterKill.handles.length).toBeLessThan(resumeItems.length);
    await expectStoreHolds(
      target,
      resumeItems.filter((item) => afterKill.handles.includes(item.handle)),
    );

    const resumed = await runMigrate(args, source.config);
    expect(resumed.code).toBe(0);
    expect(resumed.summary).toMatchObject({ total: resumeItems.length, failed: 0, conflicts: 0 });
    expect(resumed.summary!.copied + resumed.summary!.skipped).toBe(resumeItems.length);
    expect(resumed.summary!.skipped).toBe(afterKill.handles.length);
    expect(resumed.summary!.copied).toBeGreaterThan(0);
    await expectStoreHolds(target, resumeItems);
    expect((await visibleFiles(root)).handles).toEqual(resumeItems.map((item) => item.handle));
  }, 300_000);

  it('fails a corrupted source object and copies the rest', async () => {
    const { source } = servers();
    const good = seed('t/corrupt/u/good/g/1', 3000);
    const bad = seed('t/corrupt/u/bad/g/1', 3000);
    const recordedForOtherBytes = sha256(randomBytes(3000));
    const client = new S3Client({
      region: source.config.region,
      endpoint: source.config.endpoint,
      forcePathStyle: source.config.forcePathStyle,
      credentials: {
        accessKeyId: source.config.accessKeyId,
        secretAccessKey: source.config.secretAccessKey,
      },
    });
    try {
      const store = createS3ArtifactStore(source.config);
      await store.write(good.handle, good.bytes);
      await store.close?.();
      await client.send(
        new PutObjectCommand({
          Bucket: source.config.bucket,
          Key: bad.handle,
          Body: bad.bytes,
          ContentLength: bad.bytes.byteLength,
          Metadata: { 'agentdb-sha256': recordedForOtherBytes, 'agentdb-size': '3000' },
        }),
      );
    } finally {
      client.destroy();
    }
    const root = join(workDir, 'fs-corrupt');
    const result = await runMigrate(
      ['--from', 's3', '--to', 'filesystem', '--root', root, '--prefix', 't/corrupt/'],
      source.config,
    );
    expect(result.code).toBe(1);
    expect(result.summary).toMatchObject({ total: 2, copied: 1, failed: 1, conflicts: 0 });
    expect(result.stderr).toContain('"code":"source_mismatch"');
    const target = createFilesystemArtifactStore(root);
    await expectStoreHolds(target, [good]);
    await expect(target.head(bad.handle)).rejects.toMatchObject({ code: 'not_found' });
  }, 120_000);

  it('reports target conflicts and overwrites them only when asked', async () => {
    const { source } = servers();
    const root = join(workDir, 'fs-target');
    const args = ['--from', 's3', '--to', 'filesystem', '--root', root, '--prefix', 't/tenant-a/'];
    const tenantA = items.filter((item) => item.handle.startsWith('t/tenant-a/'));
    const changed = tenantA.find((item) => item.handle.endsWith('upload-small/g/2'))!;
    const removed = tenantA.find((item) => item.handle.endsWith('upload-one/g/1'))!;
    const target = createFilesystemArtifactStore(root);
    const foreign = randomBytes(4096);
    await target.write(changed.handle, foreign);
    await unlink(join(root, ...removed.handle.split('/')));

    const verify = await runMigrate([...args, '--verify-only'], source.config);
    expect(verify.code).toBe(1);
    expect(verify.summary).toMatchObject({
      total: tenantA.length,
      skipped: tenantA.length - 2,
      conflicts: 1,
      missing: 1,
      copied: 0,
    });

    const refused = await runMigrate(args, source.config);
    expect(refused.code).toBe(1);
    expect(refused.summary).toMatchObject({
      total: tenantA.length,
      copied: 1,
      conflicts: 1,
      failed: 0,
    });
    expect(Buffer.from(await target.read(changed.handle)).equals(foreign)).toBe(true);

    const overwritten = await runMigrate([...args, '--overwrite-mismatched'], source.config);
    expect(overwritten.code).toBe(0);
    expect(overwritten.summary).toMatchObject({
      total: tenantA.length,
      copied: 1,
      skipped: tenantA.length - 1,
      conflicts: 0,
    });
    await expectStoreHolds(target, tenantA);
  }, 240_000);

  it('rejects unsupported directions and relative roots without printing settings', async () => {
    const { source } = servers();
    const both = await runMigrate(['--from', 's3', '--to', 's3'], source.config);
    expect(both.code).toBe(2);
    const relative = await runMigrate(
      ['--from', 's3', '--to', 'filesystem', '--root', 'relative/root'],
      source.config,
    );
    expect(relative.code).toBe(2);
    expect(relative.stderr).not.toContain(source.config.accessKeyId);
  }, 60_000);
});
