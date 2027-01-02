import { createCipheriv, createDecipheriv, sign, verify, type KeyObject } from 'node:crypto';
import { createServer, type TLSSocket } from 'node:tls';
import { pqServerTls, PQ_TLS_POLICY } from './pq-tls.js';

export interface EnvelopeIdentity {
  tenantId: string;
  agentId: string;
  signingKey: KeyObject;
  peerVerificationKey: KeyObject;
}

export interface SignedEnvelope {
  sequence: number;
  ciphertext: Buffer;
  tag: Buffer;
  signature: Buffer;
}

function isSigningKey(key: KeyObject | undefined): boolean {
  const algorithm: string | undefined = key?.asymmetricKeyType;
  return algorithm === 'ml-dsa-65';
}

const initialized = new WeakSet<TLSSocket>();
const limit = 2 ** 24;

// Use one ordered stream per authenticated TLS connection. The server socket must
// come from pqServerTls: Node exposes the negotiated group only on the client.
// Both peers provision their counterpart's verification key out of band.
function createEnvelopeSession(
  socket: TLSSocket,
  identity: EnvelopeIdentity,
  role: 'client' | 'server',
) {
  const { tenantId, agentId, signingKey, peerVerificationKey } = identity;
  if (
    !tenantId ||
    !agentId ||
    signingKey.type !== 'private' ||
    peerVerificationKey.type !== 'public' ||
    !isSigningKey(signingKey) ||
    !isSigningKey(peerVerificationKey)
  ) {
    throw new Error('Tenant, agent and ML-DSA-65 identities required');
  }
  if (socket.destroyed || socket.getProtocol() !== 'TLSv1.3' || initialized.has(socket))
    throw new Error('Fresh TLS connection required');
  if (role === 'client') {
    const group = socket.getEphemeralKeyInfo();
    if (
      !socket.authorized ||
      !group ||
      !('name' in group) ||
      group.name !== PQ_TLS_POLICY.ecdhCurve ||
      !isSigningKey(socket.getPeerX509Certificate()?.publicKey)
    )
      throw new Error('Authenticated hybrid TLS required');
  } else if (role !== 'server' || !isSigningKey(socket.getX509Certificate()?.publicKey)) {
    throw new Error('ML-DSA-65 server required');
  }
  const context = Buffer.from(JSON.stringify(['agentdb-envelope-v1', tenantId, agentId]));
  const derive = (sender: string) =>
    socket.exportKeyingMaterial(32, 'EXPORTER-agentdb-envelope-v1-' + sender, context);
  const outbound = derive(role);
  const inbound = derive(role === 'client' ? 'server' : 'client');
  initialized.add(socket);
  socket.once('close', () => {
    outbound.fill(0);
    inbound.fill(0);
  });
  let sent = 0;
  let received = 0;
  function header(sequence: number, aad: Buffer) {
    if (socket.destroyed || sequence >= limit) throw new Error('Envelope session expired');
    const nonce = Buffer.alloc(12);
    nonce.writeUInt32BE(sequence, 8);
    return { nonce, data: Buffer.concat([context, nonce, aad]) };
  }
  return {
    seal(payload: Buffer, aad: Buffer): SignedEnvelope {
      const sequence = sent;
      const { nonce, data } = header(sequence, aad);
      sent++;
      const cipher = createCipheriv('aes-256-gcm', outbound, nonce);
      cipher.setAAD(data);
      const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
      const tag = cipher.getAuthTag();
      const signature = sign(null, Buffer.concat([nonce, ciphertext, tag]), signingKey);
      return { sequence, ciphertext, tag, signature };
    },
    open(record: SignedEnvelope, aad: Buffer): Buffer {
      const { sequence, ciphertext, tag, signature } = record;
      if (sequence !== received || tag.length !== 16) throw new Error('Invalid envelope');
      const { nonce, data } = header(sequence, aad);
      if (!verify(null, Buffer.concat([nonce, ciphertext, tag]), peerVerificationKey, signature))
        throw new Error('Invalid envelope signature');
      const decipher = createDecipheriv('aes-256-gcm', inbound, nonce, { authTagLength: 16 });
      decipher.setAAD(data);
      decipher.setAuthTag(tag);
      const payload = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      received++;
      return payload;
    },
  };
}

export function createClientEnvelopeSession(socket: TLSSocket, identity: EnvelopeIdentity) {
  return createEnvelopeSession(socket, identity, 'client');
}

export type EnvelopeSession = ReturnType<typeof createEnvelopeSession>;

/** Server side of one session, for a socket accepted by a server built with pqServerTls. */
export function createServerEnvelopeSession(socket: TLSSocket, identity: EnvelopeIdentity) {
  return createEnvelopeSession(socket, identity, 'server');
}

export function createEnvelopeServer(
  env: NodeJS.ProcessEnv,
  identity: EnvelopeIdentity,
  accept: (socket: TLSSocket, session: ReturnType<typeof createEnvelopeSession>) => void,
) {
  const options = pqServerTls(env);
  if (!options) throw new Error('TLS credentials required');
  return createServer(options, (socket) => {
    try {
      accept(socket, createEnvelopeSession(socket, identity, 'server'));
    } catch (error) {
      socket.destroy();
      socket.emit('envelopeError', error);
    }
  });
}
