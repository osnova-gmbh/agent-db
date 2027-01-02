import {
  createHash,
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ml_kem768_x25519 as hybrid } from '@noble/post-quantum/hybrid.js';

export interface PayloadRoute {
  tenantId: string;
  agentId: string;
  clientId: string;
}
export interface PayloadKeys {
  client: KeyObject;
  agent: KeyObject;
}
type Algorithm = 'aes-256-gcm' | 'chacha20-poly1305';
const suite = 'agentdb/v1/X25519MLKEM768/ML-DSA-65';
function encode(...values: unknown[]) {
  return Buffer.from(JSON.stringify(values));
}
function validate(algorithm: Algorithm) {
  if (algorithm === 'chacha20-poly1305') return;
  if (algorithm !== 'aes-256-gcm') throw new Error('Unsupported payload cipher');
  let cpuinfo = '';
  try {
    cpuinfo = readFileSync('/proc/cpuinfo', 'utf8');
  } catch {
    // No CPU feature report (non-Linux): refuse AES-GCM below, callers fall back to ChaCha20.
  }
  const flags = cpuinfo.split('\n').filter((line) => /^(flags|Features)\s*:/.test(line));
  const carry = process.arch === 'x64' ? 'pclmulqdq' : 'pmull';
  if (
    process.env['OPENSSL_ia32cap'] !== undefined ||
    process.env['OPENSSL_armcap'] !== undefined ||
    !flags.length ||
    !flags.every((line) => line.split(/\s+/).includes('aes') && line.split(/\s+/).includes(carry))
  )
    throw new Error('Hardware AES-GCM required');
}
function context(route: PayloadRoute, keys: PayloadKeys, algorithm: Algorithm) {
  validate(algorithm);
  const pins = [keys.client, keys.agent].map((key) => {
    if (key.type !== 'public' || String(key.asymmetricKeyType) !== 'ml-dsa-65')
      throw new Error('Expected ML-DSA-65');
    return key.export({ type: 'spki', format: 'der' }).toString('base64url');
  });
  if (pins[0] === pins[1] || !route.tenantId || !route.agentId || !route.clientId)
    throw new Error('Invalid payload identities');
  return encode(suite, algorithm, route.tenantId, route.agentId, route.clientId, ...pins).toString(
    'base64url',
  );
}
export interface SignedShare {
  context: string;
  session: string;
  share: string;
  signature: string;
}
function authenticate(key: KeyObject, message: Buffer, signature: string) {
  if (!verify(null, message, key, Buffer.from(signature, 'base64url')))
    throw new Error('Invalid handshake signature');
}
function signed(key: KeyObject, message: Buffer) {
  if (key.type !== 'private' || String(key.asymmetricKeyType) !== 'ml-dsa-65')
    throw new Error('Expected ML-DSA-65');
  return sign(null, message, key).toString('base64url');
}
export interface PayloadFrame {
  sequence: number;
  ciphertext: string;
  tag: string;
}
function channel(algorithm: Algorithm, secret: Uint8Array, transcript: Buffer, client: boolean) {
  const digest = createHash('sha384').update(transcript).digest();
  const derive = (direction: string) =>
    Buffer.from(
      hkdfSync(
        'sha384',
        secret,
        Buffer.alloc(0),
        encode(direction, digest.toString('base64url')),
        32,
      ),
    );
  const outgoing = derive(client ? 'request' : 'response');
  const incoming = derive(client ? 'response' : 'request');
  secret.fill(0);
  let send = 0;
  let receive = 0;
  let closed = false;
  function nonce(sequence: number) {
    if (closed || sequence >= 2 ** 32) throw new Error('Session exhausted');
    const iv = Buffer.alloc(12);
    iv.writeUInt32BE(sequence, 8);
    return iv;
  }
  return {
    seal(data: Uint8Array): PayloadFrame {
      const sequence = send;
      const iv = nonce(sequence);
      const cipher =
        algorithm === 'aes-256-gcm'
          ? createCipheriv(algorithm, outgoing, iv)
          : createCipheriv(algorithm, outgoing, iv, { authTagLength: 16 });
      send++;
      cipher.setAAD(digest);
      const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
      return {
        sequence,
        ciphertext: ciphertext.toString('base64url'),
        tag: cipher.getAuthTag().toString('base64url'),
      };
    },
    open(frame: PayloadFrame) {
      const { sequence, ciphertext, tag } = frame;
      if (sequence !== receive) throw new Error('Unexpected payload sequence');
      const iv = nonce(sequence);
      const cipher =
        algorithm === 'aes-256-gcm'
          ? createDecipheriv(algorithm, incoming, iv, { authTagLength: 16 })
          : createDecipheriv(algorithm, incoming, iv, { authTagLength: 16 });
      cipher.setAAD(digest);
      cipher.setAuthTag(Buffer.from(tag, 'base64url'));
      const data = Buffer.concat([
        cipher.update(Buffer.from(ciphertext, 'base64url')),
        cipher.final(),
      ]);
      receive++;
      return data;
    },
    close() {
      closed = true;
      incoming.fill(0);
      outgoing.fill(0);
    },
  };
}

// The receiving endpoint owns the ephemeral key and consumes it once.
export function offerPayloadSession(
  route: PayloadRoute,
  keys: PayloadKeys,
  agentKey: KeyObject,
  algorithm: Algorithm,
) {
  const binding = context(route, keys, algorithm);
  const session = randomBytes(32).toString('base64url');
  const pair = hybrid.keygen();
  const share = Buffer.from(pair.publicKey).toString('base64url');
  const signature = signed(agentKey, encode('offer', binding, session, share));
  const offer = { context: binding, session, share, signature };
  let used = false;
  return {
    offer,
    accept(reply: SignedShare) {
      if (used || reply.context !== binding || reply.session !== session)
        throw new Error('Invalid session');
      const transcript = encode('accept', binding, session, share, reply.share);
      authenticate(keys.client, transcript, reply.signature);
      used = true;
      try {
        return channel(
          algorithm,
          hybrid.decapsulate(Buffer.from(reply.share, 'base64url'), pair.secretKey),
          transcript,
          false,
        );
      } finally {
        pair.secretKey.fill(0);
      }
    },
  };
}

export function joinPayloadSession(
  route: PayloadRoute,
  keys: PayloadKeys,
  clientKey: KeyObject,
  algorithm: Algorithm,
  offer: SignedShare,
) {
  const binding = context(route, keys, algorithm);
  const { session, share, signature } = offer;
  if (offer.context !== binding) throw new Error('Unexpected session context');
  authenticate(keys.agent, encode('offer', binding, session, share), signature);
  const { cipherText, sharedSecret } = hybrid.encapsulate(Buffer.from(share, 'base64url'));
  const response = Buffer.from(cipherText).toString('base64url');
  const transcript = encode('accept', binding, session, share, response);
  return {
    reply: { context: binding, session, share: response, signature: signed(clientKey, transcript) },
    channel: channel(algorithm, sharedSecret, transcript, true),
  };
}
