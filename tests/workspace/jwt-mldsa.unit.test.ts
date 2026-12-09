import { describe, expect, it } from 'vitest';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { JwksCache, verifyJwtSignature } from '@agentdb/deployment/auth';

const b64url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');

function keyPair() {
  const { publicKey, secretKey } = ml_dsa65.keygen();
  return {
    jwk: { kid: 'pq-1', kty: 'AKP' as const, alg: 'ML-DSA-65' as const, pub: b64url(publicKey) },
    secretKey,
  };
}

function signed(secretKey: Uint8Array, input = 'header.payload') {
  return { input, signature: Buffer.from(ml_dsa65.sign(Buffer.from(input, 'utf8'), secretKey)) };
}

describe('ML-DSA-65 JWT signatures', () => {
  it('accepts a valid ML-DSA-65 signature', () => {
    const { jwk, secretKey } = keyPair();
    const { input, signature } = signed(secretKey);
    expect(() => verifyJwtSignature('ML-DSA-65', input, signature, jwk)).not.toThrow();
  });

  it('rejects a changed signing input, a changed signature and another key', () => {
    const { jwk, secretKey } = keyPair();
    const { input, signature } = signed(secretKey);
    expect(() => verifyJwtSignature('ML-DSA-65', input + 'x', signature, jwk)).toThrow(
      /signature invalid/,
    );
    const flipped = Buffer.from(signature);
    flipped[10] ^= 1;
    expect(() => verifyJwtSignature('ML-DSA-65', input, flipped, jwk)).toThrow(/signature invalid/);
    expect(() => verifyJwtSignature('ML-DSA-65', input, signature, keyPair().jwk)).toThrow(
      /signature invalid/,
    );
    expect(() => verifyJwtSignature('ML-DSA-65', input, signature.subarray(1), jwk)).toThrow(
      /signature invalid/,
    );
  });

  it('never mixes algorithms and key types', () => {
    const { jwk, secretKey } = keyPair();
    const { input, signature } = signed(secretKey);
    expect(() => verifyJwtSignature('RS256', input, signature, jwk)).toThrow(/algorithm mismatch/);
    const rsa = { kid: 'r', kty: 'RSA' as const, n: 'AQAB', e: 'AQAB' };
    expect(() => verifyJwtSignature('ML-DSA-65', input, signature, rsa)).toThrow(
      /algorithm mismatch/,
    );
    expect(() => verifyJwtSignature('none', input, signature, jwk)).toThrow(/not supported/);
  });

  it('JWKS cache keeps ML-DSA-65 keys and ignores unknown key types', async () => {
    const { jwk } = keyPair();
    const fetcher = {
      fetch: async () => ({
        keys: [jwk, { kid: 'x', kty: 'OKP', crv: 'Ed25519', x: 'AA' } as never],
      }),
    };
    const cache = new JwksCache({ ttlMs: 60_000, maxEntries: 4, fetcher, requireHttps: true });
    expect((await cache.getKey('https://idp.example/jwks', 'pq-1')).kid).toBe('pq-1');
    await expect(cache.getKey('https://idp.example/jwks', 'x')).rejects.toMatchObject({
      code: 'authentication_required',
    });
  });
});
