import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const parsed = vi.hoisted(() => ({ count: 0 }));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    createPublicKey: (...args: Parameters<typeof actual.createPublicKey>) => {
      parsed.count += 1;
      return actual.createPublicKey(...args);
    },
  };
});

const { verifyJwtSignature, clearParsedJwtKeys } = await import('@agentdb/deployment/auth');

function material(kid: string) {
  const { publicKey, secretKey } = ml_dsa65.keygen();
  return {
    jwk: {
      kid,
      kty: 'AKP' as const,
      alg: 'ML-DSA-65' as const,
      pub: Buffer.from(publicKey).toString('base64url'),
    },
    sign: (input: string) => Buffer.from(ml_dsa65.sign(Buffer.from(input, 'utf8'), secretKey)),
  };
}

describe('JWKS public key parsing', () => {
  beforeEach(() => {
    clearParsedJwtKeys();
    parsed.count = 0;
  });

  it('parses a kid once and keeps verifying correctly', () => {
    const key = material('kid-a');
    const signature = key.sign('h.p');
    for (let i = 0; i < 3; i += 1) {
      expect(() => verifyJwtSignature('ML-DSA-65', 'h.p', signature, key.jwk)).not.toThrow();
    }
    expect(parsed.count).toBe(1);
    expect(() => verifyJwtSignature('ML-DSA-65', 'h.p2', signature, key.jwk)).toThrow(
      /signature invalid/,
    );
  });

  it('parses again when the key under a kid changes, and never accepts the old key', () => {
    const first = material('kid-a');
    const second = material('kid-a');
    const signature = first.sign('h.p');
    verifyJwtSignature('ML-DSA-65', 'h.p', signature, first.jwk);
    expect(() => verifyJwtSignature('ML-DSA-65', 'h.p', signature, second.jwk)).toThrow(
      /signature invalid/,
    );
    expect(parsed.count).toBe(2);
    expect(() => verifyJwtSignature('ML-DSA-65', 'h.p', signature, first.jwk)).not.toThrow();
  });
});
