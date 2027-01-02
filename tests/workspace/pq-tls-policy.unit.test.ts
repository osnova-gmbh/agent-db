import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, createServer, type Server, type TLSSocket } from 'node:tls';
import { afterEach, expect, it } from 'vitest';
import { pqPostgresTls, pqServerTls } from '../../packages/platform-runtime/src/pq-tls.ts';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const step of cleanup.splice(0).reverse()) step();
});

function issue(dir: string, algorithm: string) {
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  execFileSync('openssl', [
    'req',
    '-x509',
    '-newkey',
    algorithm,
    '-nodes',
    '-days',
    '1',
    '-keyout',
    key,
    '-out',
    cert,
    '-subj',
    '/CN=example.com',
    '-addext',
    'subjectAltName=DNS:example.com',
  ]);
  return { AGENTDB_TLS_CERT_FILE: cert, AGENTDB_TLS_KEY_FILE: key, AGENTDB_PG_TLS_CA_FILE: cert };
}

function workdir() {
  const dir = mkdtempSync(join(tmpdir(), 'pq-policy-'));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function listen(env: NodeJS.ProcessEnv): Promise<{ server: Server; port: number }> {
  const options = pqServerTls(env);
  if (!options) throw new Error('TLS options required');
  const server = createServer(options, (socket) => socket.pipe(socket));
  server.on('tlsClientError', () => undefined);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanup.push(() => server.close());
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('TCP listener required');
  return { server, port: address.port };
}

function dial(port: number, options: Record<string, unknown>): TLSSocket {
  const socket = connect({ host: '127.0.0.1', port, servername: 'example.com', ...options });
  cleanup.push(() => socket.destroy());
  return socket;
}

it('server and PostgreSQL trust roots negotiate ML-DSA-65, X25519MLKEM768 and AES-256-GCM', async () => {
  const env = issue(workdir(), 'ML-DSA-65');
  expect(pqServerTls(env)?.ecdhCurve).toBe('X25519MLKEM768');
  const client = pqPostgresTls(env);
  expect(client?.ecdhCurve).toBe('X25519MLKEM768');
  const { port } = await listen(env);
  const socket = dial(port, { ...client });
  await once(socket, 'secureConnect');
  expect(socket.authorized).toBe(true);
  expect(socket.getProtocol()).toBe('TLSv1.3');
  expect(socket.getCipher().standardName).toBe('TLS_AES_256_GCM_SHA384');
  const group = socket.getEphemeralKeyInfo();
  expect(group && 'name' in group ? group.name : undefined).toBe('X25519MLKEM768');
  expect(socket.getPeerX509Certificate()?.publicKey.asymmetricKeyType).toBe('ml-dsa-65');
  for (const payload of ['a', 'b']) {
    const received = once(socket, 'data');
    socket.write(payload);
    const [data] = (await received) as [Buffer];
    expect(data.toString()).toBe(payload);
  }
});

it('refuses classical key exchange, weaker ciphers and TLS 1.2 clients', async () => {
  const env = issue(workdir(), 'ML-DSA-65');
  const { port } = await listen(env);
  const ca = pqPostgresTls(env)?.ca;
  for (const downgrade of [
    { ecdhCurve: 'X25519', minVersion: 'TLSv1.3' },
    { ecdhCurve: 'X25519MLKEM768', ciphers: 'TLS_AES_128_GCM_SHA256' },
    { maxVersion: 'TLSv1.2' },
  ]) {
    const socket = dial(port, { ca, ...downgrade });
    const outcome = await new Promise((resolve) => {
      socket.once('secureConnect', () => resolve('connected'));
      socket.once('error', () => resolve('refused'));
    });
    expect(outcome, JSON.stringify(downgrade)).toBe('refused');
  }
});

it('rejects ML-DSA-87 and classical certificates for server and PostgreSQL trust', () => {
  for (const algorithm of ['ML-DSA-87', 'ED25519']) {
    const env = issue(workdir(), algorithm);
    expect(() => pqServerTls(env)).toThrow(/ML-DSA-65 TLS certificate required/);
    expect(() => pqPostgresTls(env)).toThrow(/ML-DSA-65 TLS certificate required/);
  }
});
