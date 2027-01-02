import { spawn } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { rootCertificates } from 'node:tls';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = join(repoRoot, 'scripts', 'module-deploy.mjs');
/**
 * Runs the script against a loopback listener that counts connections: a refusal that is
 * fail-closed happens before any byte reaches the database endpoint.
 */
async function runAgainstListener(
  env: NodeJS.ProcessEnv,
  query = '',
): Promise<{ code: number; error: unknown; connections: number }> {
  let connections = 0;
  const server = createServer((socket) => {
    connections += 1;
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const url = `postgres://agentdb_migrator:secret@127.0.0.1:${port}/agentdb${query}`;
    const result = await run({ ...env, AGENTDB_DEPLOYMENT_DATABASE_URL: url });
    return { ...result, connections };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function run(env: NodeJS.ProcessEnv): Promise<{ code: number; error: unknown }> {
  const child = spawn(process.execPath, [script, '--operation', 'inspect'], {
    cwd: repoRoot,
    env: { PATH: process.env['PATH'], ...env },
  });
  let stdout = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
  child.stdin.end(JSON.stringify({ tenantId: '00000000-0000-4000-8000-000000000001' }));
  const code = await new Promise<number>((resolve) => child.on('close', (c) => resolve(c ?? -1)));
  return { code, error: (JSON.parse(stdout.trim()) as { error?: unknown }).error };
}

it('refuses to reach PostgreSQL without the ML-DSA-65 CA bundle outside the test fixture', async () => {
  const result = await runAgainstListener({});
  expect(result.code).toBe(1);
  expect(result.error).toMatchObject({ code: 'installation_failed' });
  expect(result.connections).toBe(0);
});

it('refuses a classical CA bundle', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'module-deploy-tls-'));
  try {
    const ca = join(dir, 'ca.pem');
    writeFileSync(ca, rootCertificates[0] ?? '');
    const result = await runAgainstListener({ AGENTDB_PG_TLS_CA_FILE: ca });
    expect(result.code).toBe(1);
    expect(result.error).toMatchObject({ code: 'installation_failed' });
    expect(result.connections).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('refuses connection-string TLS parameters that would override the PQ policy', async () => {
  for (const query of ['sslmode=disable', 'ssl=false', 'SSLMODE=prefer', 'sslrootcert=/x']) {
    const result = await runAgainstListener({ AGENTDB_DEPLOYMENT_MODE: 'test' }, `?${query}`);
    expect(result.code).toBe(1);
    expect(result.error).toMatchObject({ code: 'validation_failed' });
    expect(result.connections).toBe(0);
  }
});
