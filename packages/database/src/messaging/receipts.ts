import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { rfc8785, type MessageIntent } from '@agentdb/application';

/**
 * ML-DSA-65 (FIPS 204) receipts over RFC 8785 canonical JSON. The signed payload is
 * the receipt without its `signature` field; `kid` names the signing key so
 * recipients can verify against an allowlist and rotate keys. No other algorithm
 * is made or accepted. Needs Node.js 24.6 or later for ML-DSA in node:crypto.
 */
export const RECEIPT_ALGORITHM = 'ML-DSA-65';
/** FIPS 204 ML-DSA-65 signature length in bytes. */
const SIGNATURE_BYTES = 3309;
const KID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const RESERVED = new Set(['kid', 'alg', 'signature']);

export type SignedReceipt = Record<string, unknown> & {
  kid: string;
  alg: typeof RECEIPT_ALGORITHM;
  signature: string;
};
export interface ReceiptSigner {
  readonly kid: string;
  sign(fields: Record<string, unknown>): SignedReceipt;
  /** Signs off the event loop when the signer has workers; same receipt as sign(). */
  signAsync?(fields: Record<string, unknown>): Promise<SignedReceipt>;
}

function mlDsa65(key: KeyObject, type: 'private' | 'public'): KeyObject {
  if (key.type !== type || String(key.asymmetricKeyType) !== 'ml-dsa-65')
    throw new Error(`ML-DSA-65 ${type} key required`);
  return key;
}

function receiptPayload(kid: string, fields: Record<string, unknown>): Record<string, unknown> {
  if (Object.keys(fields).some((name) => RESERVED.has(name)))
    throw new Error('receipt fields must not set kid, alg or signature');
  return { ...fields, kid, alg: RECEIPT_ALGORITHM };
}

// The worker only signs bytes with the ML-DSA-65 key it was given; canonical JSON is built
// on the caller's thread, so the signed payload is identical to createReceiptSigner's.
const SIGNING_WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
const { sign } = require('node:crypto');
parentPort.on('message', ({ id, payload }) => {
  try {
    parentPort.postMessage({ id, signature: sign(null, Buffer.from(payload, 'utf8'), workerData.key).toString('base64url') });
  } catch {
    parentPort.postMessage({ id, error: true });
  }
});
`;

/**
 * An ML-DSA-65 receipt signer that signs on `size` worker threads (1-16). One signature
 * costs about 0.8 ms of CPU, which at thousands of deliveries per second would otherwise
 * occupy the event loop that drives delivery. sign() still signs synchronously.
 */
export function createReceiptSignerPool(options: {
  kid: string;
  privateKey: string | KeyObject;
  size: number;
}): ReceiptSigner & { close(): Promise<void> } {
  if (!Number.isSafeInteger(options.size) || options.size < 1 || options.size > 16)
    throw new Error('receipt signer pool size must be 1-16');
  const signer = createReceiptSigner(options);
  const key = mlDsa65(
    typeof options.privateKey === 'string'
      ? createPrivateKey(options.privateKey)
      : options.privateKey,
    'private',
  );
  type Pending = { resolve(signature: string): void; reject(error: Error): void };
  const pending = new Map<number, Pending>();
  let sequence = 0;
  let closed = false;
  const workers: Worker[] = [];
  const spawn = (slot: number) => {
    const worker = new Worker(SIGNING_WORKER, { eval: true, workerData: { key } });
    worker.unref();
    worker.on('message', (message: { id: number; signature?: string; error?: boolean }) => {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (typeof message.signature === 'string') waiter.resolve(message.signature);
      else waiter.reject(new Error('receipt signing failed'));
    });
    // A worker that dies fails what it held and is replaced; signing never hangs.
    worker.once('exit', () => {
      for (const [id, waiter] of pending)
        if (id % options.size === slot) {
          pending.delete(id);
          waiter.reject(new Error('receipt signing failed'));
        }
      if (!closed) spawn(slot);
    });
    worker.on('error', () => undefined);
    workers[slot] = worker;
  };
  for (let slot = 0; slot < options.size; slot++) spawn(slot);
  return {
    kid: signer.kid,
    sign: signer.sign,
    async signAsync(fields) {
      if (closed) throw new Error('receipt signer closed');
      // Built here, on the caller's thread: the same canonical payload as sign().
      const payload = receiptPayload(options.kid, fields);
      const id = ++sequence;
      const signature = await new Promise<string>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        workers[id % workers.length]!.postMessage({ id, payload: rfc8785(payload) });
      });
      return { ...payload, signature } as SignedReceipt;
    },
    async close() {
      closed = true;
      await Promise.all(workers.map((worker) => worker.terminate()));
    },
  };
}

/** privateKey: PKCS#8 PEM text or a KeyObject, supplied by operator configuration. */
export function createReceiptSigner(options: {
  kid: string;
  privateKey: string | KeyObject;
}): ReceiptSigner {
  if (!KID.test(options.kid)) throw new Error('receipt key id must be a bounded identifier');
  const key = mlDsa65(
    typeof options.privateKey === 'string'
      ? createPrivateKey(options.privateKey)
      : options.privateKey,
    'private',
  );
  return {
    kid: options.kid,
    sign(fields) {
      const payload = receiptPayload(options.kid, fields);
      const signature = sign(null, Buffer.from(rfc8785(payload), 'utf8'), key).toString(
        'base64url',
      );
      return { ...payload, signature } as SignedReceipt;
    },
  };
}

/** Verify against an allowlist of public keys by kid; throws on unsigned, unknown or tampered. */
export function verifyReceipt(
  receipt: Record<string, unknown>,
  keys: ReadonlyMap<string, string | KeyObject>,
): SignedReceipt {
  const { signature, ...payload } = receipt;
  if (
    typeof signature !== 'string' ||
    payload['alg'] !== RECEIPT_ALGORITHM ||
    typeof payload['kid'] !== 'string'
  )
    throw new Error('receipt_unsigned');
  const material = keys.get(payload['kid']);
  if (!material) throw new Error('receipt_unknown_key');
  const key = mlDsa65(
    typeof material === 'string' ? createPublicKey(material) : material,
    'public',
  );
  const raw = Buffer.from(signature, 'base64url');
  if (
    raw.length !== SIGNATURE_BYTES ||
    !verify(null, Buffer.from(rfc8785(payload), 'utf8'), key, raw)
  )
    throw new Error('receipt_signature_invalid');
  return receipt as SignedReceipt;
}

/** Receipt purposes; a verifier must require the purpose it is about to act on. */
export const RECEIPT_PURPOSES = {
  messageDelivery: 'message.delivery',
  organizationIntake: 'organization.intake',
  policyPermit: 'policy.permit',
} as const;

/**
 * The exact message a recipient receives. A delivery receipt's sha256 covers its
 * RFC 8785 form, so the recipient recomputes and compares it before admission.
 */
export function deliverySubject(intent: MessageIntent): Record<string, unknown> {
  return {
    recipientId: intent.recipientId,
    messageId: intent.messageId,
    operation: intent.operation,
    input: intent.input,
    expiresAt: intent.expiresAt,
    ...(intent.contextId ? { contextId: intent.contextId } : {}),
  };
}

export function canonicalSha256(value: unknown): string {
  return createHash('sha256').update(rfc8785(value), 'utf8').digest('hex');
}

function deliveryFields(intent: MessageIntent): Record<string, unknown> {
  return {
    version: 1,
    purpose: RECEIPT_PURPOSES.messageDelivery,
    message_id: intent.messageId,
    to_organization: intent.recipientId,
    sha256: canonicalSha256(deliverySubject(intent)),
    issued_at: new Date().toISOString(),
  };
}

/** The delivery receipt AgentDB issues for one message it hands to a recipient. */
export function deliveryReceipt(signer: ReceiptSigner, intent: MessageIntent): SignedReceipt {
  return signer.sign(deliveryFields(intent));
}

/** deliveryReceipt, signed off the event loop when the signer has workers. */
export async function deliveryReceiptAsync(
  signer: ReceiptSigner,
  intent: MessageIntent,
): Promise<SignedReceipt> {
  return signer.signAsync
    ? signer.signAsync(deliveryFields(intent))
    : signer.sign(deliveryFields(intent));
}
