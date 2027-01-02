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
export const PAYLOAD_ALGORITHMS: readonly PayloadAlgorithm[] = ['aes-256-gcm', 'chacha20-poly1305'];
export type PayloadAlgorithm = 'aes-256-gcm' | 'chacha20-poly1305';
type Algorithm = PayloadAlgorithm;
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
function binding(route: PayloadRoute, keys: PayloadKeys, algorithm: Algorithm) {
  if (!PAYLOAD_ALGORITHMS.includes(algorithm)) throw new Error('Unsupported payload cipher');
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
function context(route: PayloadRoute, keys: PayloadKeys, algorithm: Algorithm) {
  validate(algorithm);
  return binding(route, keys, algorithm);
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
      wellFormed(reply, 'reply');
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
  wellFormed(offer, 'offer');
  authenticate(keys.agent, encode('offer', binding, session, share), signature);
  const { cipherText, sharedSecret } = hybrid.encapsulate(Buffer.from(share, 'base64url'));
  const response = Buffer.from(cipherText).toString('base64url');
  const transcript = encode('accept', binding, session, share, response);
  return {
    reply: { context: binding, session, share: response, signature: signed(clientKey, transcript) },
    channel: channel(algorithm, sharedSecret, transcript, true),
  };
}

const shareBytes = { offer: hybrid.lengths.publicKey, reply: hybrid.lengths.cipherText } as const;
const base64url = /^[A-Za-z0-9_-]+$/;
function wellFormed(share: SignedShare, kind: keyof typeof shareBytes) {
  const fields = [share.context, share.session, share.share, share.signature];
  if (
    fields.some((field) => typeof field !== 'string' || !base64url.test(field)) ||
    Buffer.from(share.session, 'base64url').length !== 32 ||
    Buffer.from(share.share, 'base64url').length !== shareBytes[kind]
  )
    throw new Error('Malformed payload handshake');
}

/**
 * For a relay between the two endpoints: checks a signed offer against the registered keys of
 * the route without decrypting anything. The offer must bind this suite, one of the allowed
 * ciphers, the route and both key pins; any other context (an older suite, a cipher the relay
 * does not allow, other pins) is refused as a downgrade. Returns the bound cipher.
 */
export function verifyPayloadOffer(
  route: PayloadRoute,
  keys: PayloadKeys,
  offer: SignedShare,
  allowed: readonly PayloadAlgorithm[] = PAYLOAD_ALGORITHMS,
): PayloadAlgorithm {
  wellFormed(offer, 'offer');
  const algorithm = allowed.find((candidate) => binding(route, keys, candidate) === offer.context);
  if (!algorithm) throw new Error('Payload session downgrade refused');
  authenticate(
    keys.agent,
    encode('offer', offer.context, offer.session, offer.share),
    offer.signature,
  );
  return algorithm;
}

/** For a relay: checks the client's signed reply to an offer verifyPayloadOffer accepted. */
export function verifyPayloadReply(keys: PayloadKeys, offer: SignedShare, reply: SignedShare) {
  wellFormed(reply, 'reply');
  if (reply.context !== offer.context || reply.session !== offer.session)
    throw new Error('Invalid session');
  authenticate(
    keys.client,
    encode('accept', offer.context, offer.session, offer.share, reply.share),
    reply.signature,
  );
}

// Durable messages can be queued while the recipient is offline. Use the same hybrid
// KEM and directional AEAD as interactive sessions, with a fresh encapsulation per send.
import {
  MESSAGE_SUITE,
  messageBinding,
  messageKeyId,
  parseMessageIntent,
  signedMessageBytes,
  verifySealedMessage,
  type MessageIntent,
  type MessageSender,
  type SealedInput,
} from '@agentdb/contracts';

export function generateMessageRecipient() {
  return hybrid.keygen();
}

export function sealMessage(
  sender: MessageSender,
  intent: MessageIntent,
  signingKey: KeyObject,
  recipient: Uint8Array,
): MessageIntent & { input: SealedInput } {
  const recipientKey = messageKeyId(recipient);
  const { cipherText, sharedSecret } = hybrid.encapsulate(recipient);
  const kem = Buffer.from(cipherText).toString('base64url');
  const binding = messageBinding(sender, intent, recipientKey, kem);
  const session = channel('chacha20-poly1305', sharedSecret, binding, true);
  try {
    const { ciphertext, tag } = session.seal(Buffer.from(JSON.stringify(intent.input)));
    const signature = signed(signingKey, signedMessageBytes(binding, ciphertext, tag));
    const input: SealedInput = {
      suite: MESSAGE_SUITE,
      recipientKey,
      kem,
      ciphertext,
      tag,
      signature,
    };
    return { ...parseMessageIntent({ ...intent, input }), input };
  } finally {
    session.close();
  }
}

export function openMessage(
  sender: MessageSender,
  wire: MessageIntent,
  signingPublicKey: KeyObject,
  recipientSecret: Uint8Array,
): MessageIntent {
  const intent = parseMessageIntent(wire);
  const binding = verifySealedMessage(sender, intent, {
    sender: signingPublicKey,
    recipient: hybrid.getPublicKey(recipientSecret),
  });
  const input = intent.input;
  const secret = hybrid.decapsulate(
    Buffer.from(input['kem'] as string, 'base64url'),
    recipientSecret,
  );
  const session = channel('chacha20-poly1305', secret, binding, false);
  try {
    const body: unknown = JSON.parse(
      session
        .open({
          sequence: 0,
          ciphertext: input['ciphertext'] as string,
          tag: input['tag'] as string,
        })
        .toString(),
    );
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new Error('validation_failed');
    return { ...intent, input: body as Record<string, unknown> };
  } finally {
    session.close();
  }
}
