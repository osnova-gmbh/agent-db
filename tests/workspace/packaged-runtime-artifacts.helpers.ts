import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { dockerBin, runCommand } from '../../scripts/compose.mjs';
import { runCompose } from '../../scripts/hndb.mjs';

/** Artifact root mounted into the standalone service containers. */
export const ARTIFACT_ROOT = '/var/lib/agentdb/artifacts';

export type StackEnv = Record<string, string | undefined>;

export interface UploadedArtifact {
  readonly tenantId: string;
  readonly uploadId: string;
  readonly artifactId: string;
  readonly sha256: string;
  readonly byteLength: number;
}

export interface StoredArtifactFile {
  readonly path: string;
  readonly mode: string;
  readonly size: number;
  readonly sha256: string;
  readonly base64: string;
  readonly directoryModes: ReadonlyArray<{ readonly path: string; readonly mode: string }>;
}

const DENIED = [403, 404];

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function apiBase(env: StackEnv): string {
  return `http://127.0.0.1:${env.AGENTDB_API_HOST_PORT ?? '18080'}`;
}

function json(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    'idempotency-key': randomUUID(),
  };
}

async function expectOk(response: Response, step: string): Promise<unknown> {
  if (!response.ok)
    throw new Error(`${step} failed (${response.status}): ${await response.text()}`);
  return response.json();
}

export async function allocateUpload(
  base: string,
  token: string,
  bytes: Uint8Array,
): Promise<{ uploadId: string; sha256: string; byteLength: number }> {
  const sha256 = sha256Hex(bytes);
  const body = (await expectOk(
    await fetch(`${base}/v1/artifact-uploads`, {
      method: 'POST',
      headers: json(token),
      body: JSON.stringify({
        mediaType: 'application/octet-stream',
        classification: 'internal',
        sha256,
        byteLength: bytes.byteLength,
      }),
    }),
    'upload allocation',
  )) as { uploadId: string };
  return { uploadId: body.uploadId, sha256, byteLength: bytes.byteLength };
}

export function putUploadContent(
  base: string,
  token: string,
  uploadId: string,
  bytes: Uint8Array,
): Promise<Response> {
  return fetch(`${base}/v1/artifact-uploads/${uploadId}/content`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
    body: bytes,
  });
}

export function finalizeUpload(
  base: string,
  token: string,
  upload: { uploadId: string; sha256: string; byteLength: number },
): Promise<Response> {
  return fetch(`${base}/v1/artifact-uploads/${upload.uploadId}/finalize`, {
    method: 'POST',
    headers: json(token),
    body: JSON.stringify({ sha256: upload.sha256, byteLength: upload.byteLength }),
  });
}

export async function uploadArtifact(
  base: string,
  token: string,
  tenantId: string,
  bytes: Uint8Array,
): Promise<UploadedArtifact> {
  const upload = await allocateUpload(base, token, bytes);
  await expectOk(await putUploadContent(base, token, upload.uploadId, bytes), 'upload content');
  const finalized = (await expectOk(await finalizeUpload(base, token, upload), 'finalize')) as {
    artifactId: string;
  };
  return { tenantId, artifactId: finalized.artifactId, ...upload };
}

/** Reads an artifact through metadata, JSON content and raw bytes, and checks all three. */
export async function expectArtifactReadable(
  base: string,
  token: string,
  artifact: UploadedArtifact,
): Promise<Buffer> {
  const metadata = await fetch(`${base}/v1/artifacts/${artifact.artifactId}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(metadata.status).toBe(200);
  const content = (await expectOk(
    await fetch(`${base}/v1/artifacts/${artifact.artifactId}/content`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    'artifact content',
  )) as { sha256?: string };
  expect(content.sha256).toBe(artifact.sha256);
  const raw = await fetch(`${base}/v1/artifacts/${artifact.artifactId}/bytes`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(raw.status).toBe(200);
  const bytes = Buffer.from(await raw.arrayBuffer());
  expect(bytes.byteLength).toBe(artifact.byteLength);
  expect(sha256Hex(bytes)).toBe(artifact.sha256);
  return bytes;
}

async function expectDenied(
  response: Response,
  step: string,
  secrets: readonly string[],
): Promise<void> {
  const text = await response.text();
  expect(DENIED, `${step} returned ${response.status}: ${text}`).toContain(response.status);
  for (const secret of secrets) {
    expect(text, `${step} leaked artifact data`).not.toContain(secret);
  }
}

/**
 * Lists and describes the stored file of one upload inside a service container.
 * The handle layout is t/<tenant>/u/<upload>/g/<generation>; dot-prefixed entries
 * are the store's own temporary files and are ignored.
 */
const DESCRIBE_UPLOAD = `
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const [root, tenant, upload] = process.argv.slice(1);
const generations = path.join(root, 't', tenant, 'u', upload, 'g');
if (!fs.existsSync(generations)) { process.stdout.write('[]'); process.exit(0); }
const mode = (p) => (fs.statSync(p).mode & 0o777).toString(8);
const directories = [root];
for (const part of ['t', tenant, 'u', upload, 'g']) directories.push(path.join(directories.at(-1), part));
const files = fs.readdirSync(generations).filter((name) => !name.startsWith('.')).map((name) => {
  const file = path.join(generations, name);
  const bytes = fs.readFileSync(file);
  return {
    path: file,
    mode: mode(file),
    size: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    base64: bytes.toString('base64'),
    directoryModes: directories.map((dir) => ({ path: dir, mode: mode(dir) })),
  };
});
process.stdout.write(JSON.stringify(files));
`;

export async function storedUploadFiles(
  env: StackEnv,
  tenantId: string,
  uploadId: string,
): Promise<StoredArtifactFile[]> {
  const result = await runCompose(
    ['exec', '-T', 'api', 'node', '-e', DESCRIBE_UPLOAD, ARTIFACT_ROOT, tenantId, uploadId],
    false,
    env,
  );
  return JSON.parse(result.stdout) as StoredArtifactFile[];
}

/** Checks the single stored copy of an artifact in the filesystem store. */
export async function expectStoredFile(
  env: StackEnv,
  artifact: UploadedArtifact,
  expectedBytes?: Buffer,
): Promise<void> {
  const files = await storedUploadFiles(env, artifact.tenantId, artifact.uploadId);
  expect(files).toHaveLength(1);
  const [file] = files;
  if (!file) return;
  expect(
    file.path.startsWith(`${ARTIFACT_ROOT}/t/${artifact.tenantId}/u/${artifact.uploadId}/g/`),
  ).toBe(true);
  expect(file.mode).toBe('600');
  for (const directory of file.directoryModes) {
    expect(directory.mode, directory.path).toBe('700');
  }
  expect(file.size).toBe(artifact.byteLength);
  expect(file.sha256).toBe(artifact.sha256);
  if (expectedBytes) expect(Buffer.from(file.base64, 'base64').equals(expectedBytes)).toBe(true);
}

/** Checks that the filesystem root holds no artifact tree (used for the S3 backend). */
export async function expectEmptyArtifactRoot(env: StackEnv): Promise<void> {
  const result = await runCompose(
    [
      'exec',
      '-T',
      'api',
      'node',
      '-e',
      "process.stdout.write(JSON.stringify(require('node:fs').readdirSync(process.argv[1])))",
      ARTIFACT_ROOT,
    ],
    false,
    env,
  );
  expect(JSON.parse(result.stdout)).toEqual([]);
}

/** Checks an object stored by the S3 test server's POSIX backend. */
export async function expectStoredObject(
  env: StackEnv,
  bucket: string,
  artifact: UploadedArtifact,
): Promise<void> {
  const prefix = `/data/buckets/${bucket}/t/${artifact.tenantId}/u/${artifact.uploadId}/g`;
  const result = await runCompose(
    ['exec', '-T', 's3-test-server', 'sh', '-c', 'cd "$1" && sha256sum *', 'sh', prefix],
    false,
    env,
  );
  const lines = result.stdout.split(/\r?\n/).filter(Boolean);
  expect(lines).toHaveLength(1);
  expect(lines[0]?.split(/\s+/)[0]).toBe(artifact.sha256);
}

/**
 * Tenant B attempts every artifact operation the API offers against tenant A's
 * artifact and against a pending upload of A. Each attempt must be refused without
 * revealing artifact data, and A's data must be unchanged afterwards.
 */
export async function verifyTenantSeparation(input: {
  env: StackEnv;
  owner: { token: string; tenantId: string };
  other: { token: string; tenantId: string };
  filesystem: boolean;
}): Promise<{ artifact: UploadedArtifact; bytes: Buffer; pending: UploadedArtifact }> {
  const { env, owner, other, filesystem } = input;
  const base = apiBase(env);
  const bytes = randomBytes(48 * 1024 + 7);
  const artifact = await uploadArtifact(base, owner.token, owner.tenantId, bytes);
  await expectArtifactReadable(base, owner.token, artifact);
  if (filesystem) await expectStoredFile(env, artifact, bytes);
  const leaks = [artifact.sha256, bytes.toString('base64').slice(0, 64)];
  const otherAuth = { authorization: `Bearer ${other.token}` };

  for (const suffix of ['', '/content', '/bytes']) {
    await expectDenied(
      await fetch(`${base}/v1/artifacts/${artifact.artifactId}${suffix}`, { headers: otherAuth }),
      `cross-tenant GET artifact${suffix}`,
      leaks,
    );
  }
  // Same length and different bytes: any accepted write would change the stored hash.
  await expectDenied(
    await putUploadContent(base, other.token, artifact.uploadId, randomBytes(bytes.byteLength)),
    'cross-tenant PUT into a finalized upload',
    leaks,
  );
  await expectDenied(
    await finalizeUpload(base, other.token, artifact),
    'cross-tenant finalize of a finalized upload',
    leaks,
  );
  // The API has no delete or retire route for artifacts or uploads; both stay unreachable.
  for (const path of [
    `/v1/artifacts/${artifact.artifactId}`,
    `/v1/artifact-uploads/${artifact.uploadId}`,
  ]) {
    await expectDenied(
      await fetch(`${base}${path}`, { method: 'DELETE', headers: otherAuth }),
      `cross-tenant DELETE ${path}`,
      leaks,
    );
  }

  // A pending upload of tenant A: tenant B sends exactly the committed bytes, so a
  // missing tenant check would succeed rather than fail on the commitment.
  const pendingBytes = randomBytes(9 * 1024 + 3);
  const pendingUpload = await allocateUpload(base, owner.token, pendingBytes);
  await expectDenied(
    await putUploadContent(base, other.token, pendingUpload.uploadId, pendingBytes),
    'cross-tenant PUT into a pending upload',
    leaks,
  );
  if (filesystem) {
    expect(await storedUploadFiles(env, owner.tenantId, pendingUpload.uploadId)).toEqual([]);
    expect(await storedUploadFiles(env, other.tenantId, pendingUpload.uploadId)).toEqual([]);
  }
  await expectOk(
    await putUploadContent(base, owner.token, pendingUpload.uploadId, pendingBytes),
    'owner upload content',
  );
  await expectDenied(
    await finalizeUpload(base, other.token, pendingUpload),
    'cross-tenant finalize of a pending upload',
    leaks,
  );
  const finalized = (await expectOk(
    await finalizeUpload(base, owner.token, pendingUpload),
    'owner finalize',
  )) as { artifactId: string };
  const pending: UploadedArtifact = {
    tenantId: owner.tenantId,
    artifactId: finalized.artifactId,
    ...pendingUpload,
  };
  await expectDenied(
    await fetch(`${base}/v1/artifacts/${pending.artifactId}/bytes`, { headers: otherAuth }),
    'cross-tenant GET of the second artifact',
    [pending.sha256],
  );

  expect((await expectArtifactReadable(base, owner.token, artifact)).equals(bytes)).toBe(true);
  expect((await expectArtifactReadable(base, owner.token, pending)).equals(pendingBytes)).toBe(
    true,
  );
  if (filesystem) {
    await expectStoredFile(env, artifact, bytes);
    await expectStoredFile(env, pending, pendingBytes);
    expect(await storedUploadFiles(env, other.tenantId, artifact.uploadId)).toEqual([]);
  }
  return { artifact, bytes, pending };
}

async function startedAt(env: StackEnv, service: string): Promise<string> {
  const id = (await runCompose(['ps', '-q', service], false, env)).stdout.trim();
  if (!id) throw new Error(`no running ${service} container`);
  const inspected = await runCommand(
    dockerBin(env),
    ['inspect', '--format', '{{.State.StartedAt}}', id],
    { env, timeoutMs: 30_000 },
  );
  return inspected.stdout.trim();
}

async function waitHealthy(env: StackEnv, service: string, timeoutMs = 180_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let status = 'unknown';
  while (Date.now() < deadline) {
    const id = (await runCompose(['ps', '-q', service], false, env)).stdout.trim();
    if (id) {
      status = (
        await runCommand(dockerBin(env), ['inspect', '--format', '{{.State.Health.Status}}', id], {
          env,
          timeoutMs: 30_000,
        })
      ).stdout.trim();
      if (status === 'healthy') return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`${service} did not become healthy after restart (${status})`);
}

/** Restarts the API and coordinator containers and waits until both report ready. */
export async function restartServices(env: StackEnv): Promise<void> {
  const services = ['api', 'coordinator'];
  const before = await Promise.all(services.map((service) => startedAt(env, service)));
  await runCompose(['restart', ...services], false, env);
  for (const service of services) await waitHealthy(env, service);
  const after = await Promise.all(services.map((service) => startedAt(env, service)));
  services.forEach((service, index) => {
    expect(after[index], `${service} was not restarted`).not.toBe(before[index]);
  });
}
