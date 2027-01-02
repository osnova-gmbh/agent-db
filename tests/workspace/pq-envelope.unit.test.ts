import { execFileSync } from 'node:child_process';
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, type TLSSocket } from 'node:tls';
import { afterEach, expect, it } from 'vitest';
import {
  createClientEnvelopeSession,
  createEnvelopeServer,
  type EnvelopeIdentity,
} from '../../packages/platform-runtime/src/pq-envelope.ts';
import { PQ_TLS_POLICY } from '../../packages/platform-runtime/src/pq-tls.ts';

type Session = ReturnType<typeof createClientEnvelopeSession>;

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const step of cleanup.splice(0).reverse()) step();
});

function identity() {
  const privateKey = createPrivateKey(
    execFileSync('openssl', ['genpkey', '-algorithm', 'ML-DSA-65']),
  );
  return { privateKey, publicKey: createPublicKey(privateKey) };
}

const client = identity();
const agent = identity();
const scope = { tenantId: 'tenant', agentId: 'agent' };
const host: EnvelopeIdentity = {
  ...scope,
  signingKey: agent.privateKey,
  peerVerificationKey: client.publicKey,
};
const peer: EnvelopeIdentity = {
  ...scope,
  signingKey: client.privateKey,
  peerVerificationKey: agent.publicKey,
};

async function connectPair(serverIdentity: EnvelopeIdentity = host) {
  const dir = mkdtempSync(join(tmpdir(), 'pq-session-'));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  execFileSync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'ML-DSA-65',
    '-nodes',
    '-subj',
    '/CN=example.com',
    '-addext',
    'subjectAltName=DNS:example.com',
    '-keyout',
    key,
    '-out',
    cert,
  ]);
  const incoming = Promise.withResolvers<Session>();
  const listener = createEnvelopeServer(
    { AGENTDB_TLS_CERT_FILE: cert, AGENTDB_TLS_KEY_FILE: key },
    serverIdentity,
    (stream, session) => {
      cleanup.push(() => stream.destroy());
      incoming.resolve(session);
    },
  );
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  cleanup.push(() => listener.close());
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('TCP listener required');
  const socket: TLSSocket = connect({
    ...PQ_TLS_POLICY,
    host: '127.0.0.1',
    servername: 'example.com',
    port: address.port,
    ca: readFileSync(cert),
  });
  cleanup.push(() => socket.destroy());
  await once(socket, 'secureConnect');
  return { socket, remote: () => incoming.promise };
}

it('exchanges ordered signed payloads in both directions over hybrid TLS', async () => {
  const { socket, remote } = await connectPair();
  const sender = createClientEnvelopeSession(socket, peer);
  const recipient = await remote();
  const aad = Buffer.from('messages.send');
  for (const message of ['first', 'second']) {
    const payload = Buffer.from(message);
    const record = sender.seal(payload, aad);
    expect(record.ciphertext).not.toEqual(payload);
    expect(recipient.open(record, aad)).toEqual(payload);
  }
  const reply = Buffer.from('accepted');
  expect(sender.open(recipient.seal(reply, aad), aad)).toEqual(reply);
});

it('rejects tampering, replay, reordering, foreign signatures and reflected records', async () => {
  const { socket, remote } = await connectPair();
  const sender = createClientEnvelopeSession(socket, peer);
  const recipient = await remote();
  const aad = Buffer.from('messages.send');
  const first = sender.seal(Buffer.from('first'), aad);
  const second = sender.seal(Buffer.from('second'), aad);
  const flipped = Buffer.from(first.ciphertext);
  flipped[0] = (flipped[0] ?? 0) ^ 1;
  expect(() => recipient.open(second, aad)).toThrow('Invalid envelope');
  expect(() => recipient.open({ ...first, ciphertext: flipped }, aad)).toThrow(/signature/);
  expect(() => recipient.open({ ...first, tag: first.tag.subarray(0, 12) }, aad)).toThrow();
  expect(() => recipient.open(first, Buffer.from('messages.delete'))).toThrow();
  const forger = generateKeyPairSync('ml-dsa-65' as never).privateKey as KeyObject;
  const { sign } = await import('node:crypto');
  const nonce = Buffer.alloc(12);
  const forged = sign(null, Buffer.concat([nonce, first.ciphertext, first.tag]), forger);
  expect(() => recipient.open({ ...first, signature: forged }, aad)).toThrow(/signature/);
  // Failed records leave the stream position intact for the genuine record.
  expect(recipient.open(first, aad).toString()).toBe('first');
  expect(() => recipient.open(first, aad)).toThrow('Invalid envelope');
  expect(recipient.open(second, aad).toString()).toBe('second');
  // A record cannot be reflected back to its sender: directions use distinct keys.
  const reflected = recipient.seal(Buffer.from('reply'), aad);
  expect(() => recipient.open(reflected, aad)).toThrow();
  expect(sender.open(reflected, aad).toString()).toBe('reply');
});

it('binds keys to the tenant and agent scope and to one fresh connection', async () => {
  const { socket, remote } = await connectPair();
  const sender = createClientEnvelopeSession(socket, { ...peer, tenantId: 'other-tenant' });
  const recipient = await remote();
  const aad = Buffer.from('messages.send');
  expect(() => recipient.open(sender.seal(Buffer.from('x'), aad), aad)).toThrow();
  expect(() => createClientEnvelopeSession(socket, peer)).toThrow('Fresh TLS connection required');
  socket.destroy();
  expect(() => sender.seal(Buffer.from('late'), aad)).toThrow();
});

it('refuses classical or mismatched identities before deriving keys', async () => {
  const { socket } = await connectPair();
  const classical = generateKeyPairSync('ed25519');
  for (const bad of [
    { ...peer, tenantId: '' },
    { ...peer, agentId: '' },
    { ...peer, signingKey: classical.privateKey },
    { ...peer, peerVerificationKey: classical.publicKey },
    { ...peer, signingKey: agent.publicKey },
  ]) {
    expect(() => createClientEnvelopeSession(socket, bad)).toThrow(/identities required/);
  }
  // A rejected identity must not consume the connection.
  expect(() => createClientEnvelopeSession(socket, peer)).not.toThrow();
});
