import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, type TLSSocket } from 'node:tls';
import { expect, it } from 'vitest';
import {
  createClientEnvelopeSession,
  createEnvelopeServer,
} from '../../packages/platform-runtime/src/pq-envelope.ts';
import { PQ_TLS_POLICY } from '../../packages/platform-runtime/src/pq-tls.ts';

it('exchanges ordered signed payloads in both directions over hybrid TLS', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pq-session-'));
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  function identity() {
    const privateKey = createPrivateKey(
      execFileSync('openssl', ['genpkey', '-algorithm', 'ML-DSA-65']),
    );
    return { privateKey, publicKey: createPublicKey(privateKey) };
  }
  const client = identity();
  const agent = identity();
  const scope = { tenantId: 'tenant', agentId: 'agent' };
  const host = { ...scope, signingKey: agent.privateKey, peerVerificationKey: client.publicKey };
  const peer = { ...scope, signingKey: client.privateKey, peerVerificationKey: agent.publicKey };
  const incoming = Promise.withResolvers<ReturnType<typeof createClientEnvelopeSession>>();
  let socket: TLSSocket | undefined;
  let remote: TLSSocket | undefined;
  const server = () =>
    createEnvelopeServer(
      { AGENTDB_TLS_CERT_FILE: cert, AGENTDB_TLS_KEY_FILE: key },
      host,
      (stream, session) => {
        remote = stream;
        incoming.resolve(session);
      },
    );
  let listener: ReturnType<typeof server> | undefined;
  try {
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
    listener = server();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('TCP listener required');
    socket = connect({
      ...PQ_TLS_POLICY,
      host: '127.0.0.1',
      servername: 'example.com',
      port: address.port,
      ca: readFileSync(cert),
    });
    await once(socket, 'secureConnect');
    const sender = createClientEnvelopeSession(socket, peer);
    const recipient = await incoming.promise;
    const aad = Buffer.from('messages.send');
    for (const message of ['first', 'second']) {
      const payload = Buffer.from(message);
      const record = sender.seal(payload, aad);
      expect(record.ciphertext).not.toEqual(payload);
      expect(recipient.open(record, aad)).toEqual(payload);
    }
    const reply = Buffer.from('accepted');
    expect(sender.open(recipient.seal(reply, aad), aad)).toEqual(reply);
  } finally {
    socket?.destroy();
    remote?.destroy();
    listener?.close();
    rmSync(dir, { recursive: true });
  }
});
