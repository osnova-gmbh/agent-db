import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { rfc8785 } from '@agentdb/application';
import { describe, expect, it } from 'vitest';
import type { RequestIdentity } from '@agentdb/application';
import {
  createReceiptSigner,
  canonicalSha256,
  deliveryReceipt,
  deliverySubject,
  verifyReceipt,
} from '../../packages/database/src/messaging/receipts.ts';
import { externalDelivery } from '../../packages/database/src/messaging/external.ts';

// Throwaway keys generated per test run; nothing is persisted or committed.
type Pair = { privateKey: KeyObject; publicKey: KeyObject };
// ML-DSA needs Node.js 24.6 or later; the pinned @types/node predates the key type names.
const keyPair = (type: string): Pair => generateKeyPairSync(type as 'ed25519') as Pair;
const pair = () => keyPair('ml-dsa-65');
const intent = {
  recipientId: 'lab',
  messageId: 'm-1',
  operation: 'op.v1',
  input: { a: 1 },
  expiresAt: '2030-01-01T00:00:00.000Z',
};
const allow = (entries: Array<[string, KeyObject]>) => new Map(entries);

describe('ML-DSA-65 delivery receipts', () => {
  it('signs a canonical receipt that verifies against its kid', () => {
    const { privateKey, publicKey } = pair();
    const receipt = deliveryReceipt(createReceiptSigner({ kid: 'k1', privateKey }), intent);
    expect(receipt).toMatchObject({
      kid: 'k1',
      alg: 'ML-DSA-65',
      message_id: 'm-1',
      to_organization: 'lab',
    });
    expect(receipt['sha256']).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyReceipt(receipt, allow([['k1', publicKey]]))).toBe(receipt);
  });

  it('names its purpose and binds sha256 to the exact delivered subject', () => {
    const { privateKey } = pair();
    const receipt = deliveryReceipt(createReceiptSigner({ kid: 'k1', privateKey }), intent);
    expect(receipt['purpose']).toBe('message.delivery');
    expect(receipt['sha256']).toBe(canonicalSha256(deliverySubject(intent)));
    expect(deliverySubject({ ...intent, contextId: 'ctx' })).toMatchObject({ contextId: 'ctx' });
    expect(receipt['sha256']).not.toBe(
      canonicalSha256(deliverySubject({ ...intent, input: { a: 2 } })),
    );
  });

  it('rejects tampered, unsigned, unknown-kid and wrong-key receipts', () => {
    const { privateKey, publicKey } = pair();
    const receipt = deliveryReceipt(createReceiptSigner({ kid: 'k1', privateKey }), intent);
    const keys = allow([['k1', publicKey]]);
    expect(() => verifyReceipt({ ...receipt, to_organization: 'other' }, keys)).toThrow(
      'receipt_signature_invalid',
    );
    const unsigned: Record<string, unknown> = { ...receipt };
    delete unsigned['signature'];
    expect(() => verifyReceipt(unsigned, keys)).toThrow('receipt_unsigned');
    expect(() => verifyReceipt(receipt, allow([['k2', publicKey]]))).toThrow('receipt_unknown_key');
    const forged = deliveryReceipt(
      createReceiptSigner({ kid: 'k1', privateKey: pair().privateKey }),
      intent,
    );
    expect(() => verifyReceipt(forged, keys)).toThrow('receipt_signature_invalid');
  });

  it('supports key rotation through the kid allowlist', () => {
    const old = pair();
    const next = pair();
    const before = deliveryReceipt(
      createReceiptSigner({ kid: 'k1', privateKey: old.privateKey }),
      intent,
    );
    const after = deliveryReceipt(
      createReceiptSigner({ kid: 'k2', privateKey: next.privateKey }),
      intent,
    );
    const during = allow([
      ['k1', old.publicKey],
      ['k2', next.publicKey],
    ]);
    expect(() => verifyReceipt(before, during)).not.toThrow();
    expect(() => verifyReceipt(after, during)).not.toThrow();
    const retired = allow([['k2', next.publicKey]]);
    expect(() => verifyReceipt(before, retired)).toThrow('receipt_unknown_key');
    expect(() => verifyReceipt(after, retired)).not.toThrow();
  });

  it('produces 3309-byte signatures and a public JWK in the token key form', () => {
    const { privateKey, publicKey } = pair();
    const receipt = deliveryReceipt(createReceiptSigner({ kid: 'k1', privateKey }), intent);
    expect(Buffer.from(String(receipt.signature), 'base64url')).toHaveLength(3309);
    expect(publicKey.export({ format: 'jwk' })).toMatchObject({ kty: 'AKP', alg: 'ML-DSA-65' });
  });

  it('refuses Ed25519 and ML-DSA-44 receipts and keys', () => {
    const { publicKey } = pair();
    const classic = generateKeyPairSync('ed25519');
    const payload = {
      version: 1,
      purpose: 'message.delivery',
      message_id: 'm-1',
      kid: 'k1',
      alg: 'Ed25519',
    };
    const ed25519Receipt = {
      ...payload,
      signature: sign(null, Buffer.from(rfc8785(payload)), classic.privateKey).toString(
        'base64url',
      ),
    };
    expect(() => verifyReceipt(ed25519Receipt, allow([['k1', publicKey]]))).toThrow(
      'receipt_unsigned',
    );
    expect(() => verifyReceipt(ed25519Receipt, allow([['k1', classic.publicKey]]))).toThrow(
      'receipt_unsigned',
    );
    const small = keyPair('ml-dsa-44');
    const mlDsa44 = { ...payload, alg: 'ML-DSA-65' };
    const mlDsa44Receipt = {
      ...mlDsa44,
      signature: sign(null, Buffer.from(rfc8785(mlDsa44)), small.privateKey).toString('base64url'),
    };
    expect(() => verifyReceipt(mlDsa44Receipt, allow([['k1', small.publicKey]]))).toThrow(
      'ML-DSA-65 public key required',
    );
    expect(() => verifyReceipt(mlDsa44Receipt, allow([['k1', publicKey]]))).toThrow(
      'receipt_signature_invalid',
    );
    expect(() =>
      verifyReceipt({ ...mlDsa44Receipt, alg: 'ML-DSA-44' }, allow([['k1', small.publicKey]])),
    ).toThrow('receipt_unsigned');
    expect(() => createReceiptSigner({ kid: 'k1', privateKey: classic.privateKey })).toThrow(
      'ML-DSA-65',
    );
    expect(() => createReceiptSigner({ kid: 'k1', privateKey: small.privateKey })).toThrow(
      'ML-DSA-65',
    );
  });

  it('refuses non-ML-DSA-65 keys, bad kids and reserved fields', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    expect(() => createReceiptSigner({ kid: 'k1', privateKey: rsa.privateKey })).toThrow(
      'ML-DSA-65',
    );
    expect(() => createReceiptSigner({ kid: '../x', privateKey: pair().privateKey })).toThrow();
    const signer = createReceiptSigner({ kid: 'k1', privateKey: pair().privateKey });
    expect(() => signer.sign({ kid: 'other' })).toThrow('must not set');
  });

  it('attaches a signed receipt at delivery when a signer is configured', async () => {
    const { privateKey, publicKey } = pair();
    const seen: unknown[] = [];
    const identity: RequestIdentity = { scope: 'tenant', tenantId: 't', principalId: 'p' };
    const deliver = externalDelivery(
      {
        id: 'lab',
        destinationId: 'a'.repeat(64),
        operations: ['op.v1'],
        validate: (input) => input,
        acceptOrInspect: async (_identity, _intent, _signal, _previous, delivery) => {
          seen.push(delivery?.receipt, delivery?.traceparent);
          return { state: 'queued' };
        },
      },
      identity,
      createReceiptSigner({ kid: 'k1', privateKey }),
    );
    const traceparent = `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01`;
    await deliver(intent, new AbortController().signal, null, { priorAttempt: false, traceparent });
    expect(seen[1]).toBe(traceparent);
    expect(
      verifyReceipt(seen[0] as Record<string, unknown>, allow([['k1', publicKey]])),
    ).toBeTruthy();
  });
});
