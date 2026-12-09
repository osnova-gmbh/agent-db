import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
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
}

function mlDsa65(key: KeyObject, type: 'private' | 'public'): KeyObject {
  if (key.type !== type || String(key.asymmetricKeyType) !== 'ml-dsa-65')
    throw new Error(`ML-DSA-65 ${type} key required`);
  return key;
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
      if (Object.keys(fields).some((name) => RESERVED.has(name)))
        throw new Error('receipt fields must not set kid, alg or signature');
      const payload = { ...fields, kid: options.kid, alg: RECEIPT_ALGORITHM };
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

/** The delivery receipt AgentDB issues for one message it hands to a recipient. */
export function deliveryReceipt(signer: ReceiptSigner, intent: MessageIntent): SignedReceipt {
  return signer.sign({
    version: 1,
    purpose: RECEIPT_PURPOSES.messageDelivery,
    message_id: intent.messageId,
    to_organization: intent.recipientId,
    sha256: canonicalSha256(deliverySubject(intent)),
    issued_at: new Date().toISOString(),
  });
}
