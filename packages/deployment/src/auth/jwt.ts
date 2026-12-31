import { createPublicKey, verify as cryptoVerify, type KeyObject } from 'node:crypto';
import type { JwkPublicKey } from './types.js';
import { base64UrlDecode } from './crypto-utils.js';
import { authenticationRequired } from './errors.js';

interface JwtHeader {
  readonly alg?: string;
  readonly kid?: string;
  readonly typ?: string;
}

interface JwtPayload {
  readonly iss?: string;
  readonly sub?: string;
  readonly aud?: string | readonly string[];
  readonly exp?: number;
  readonly nbf?: number;
  readonly iat?: number;
}

const MAX_JWT_SEGMENT_LENGTH = 8192;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export interface VerifiedJwtClaims {
  readonly issuer: string;
  readonly subject: string;
  readonly audience: readonly string[];
}

export function decodeJwt(token: string): {
  header: JwtHeader;
  payload: JwtPayload;
  signingInput: string;
  signature: Buffer;
} {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw authenticationRequired('malformed jwt');
  }
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    throw authenticationRequired('malformed jwt');
  }
  if (
    parts.some(
      (part) =>
        part.length > MAX_JWT_SEGMENT_LENGTH || part.length % 4 === 1 || !BASE64URL.test(part),
    )
  ) {
    throw authenticationRequired('malformed jwt');
  }
  let header: JwtHeader;
  let payload: JwtPayload;
  let signature: Buffer;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8')) as JwtHeader;
    payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8')) as JwtPayload;
    signature = base64UrlDecode(encodedSignature);
  } catch {
    throw authenticationRequired('malformed jwt');
  }
  if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') {
    throw authenticationRequired('malformed jwt');
  }
  return {
    header,
    payload,
    signingInput: `${encodedHeader}.${encodedPayload}`,
    signature,
  };
}

export function assertJwtTimeClaims(
  payload: JwtPayload,
  nowSeconds: number,
  clockSkewSeconds: number,
): void {
  if (!validNumericDate(payload.exp)) {
    throw authenticationRequired('jwt expiry missing or invalid');
  }
  if (nowSeconds - clockSkewSeconds >= payload.exp) {
    throw authenticationRequired('jwt expired');
  }
  if (payload.nbf !== undefined && !validNumericDate(payload.nbf)) {
    throw authenticationRequired('jwt not-before invalid');
  }
  if (payload.nbf !== undefined && nowSeconds + clockSkewSeconds < payload.nbf) {
    throw authenticationRequired('jwt not yet valid');
  }
  if (payload.iat !== undefined && !validNumericDate(payload.iat)) {
    throw authenticationRequired('jwt issued-at invalid');
  }
  if (payload.iat !== undefined && nowSeconds + clockSkewSeconds < payload.iat) {
    throw authenticationRequired('jwt issued in the future');
  }
}

function validNumericDate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function assertJwtPolicy(
  payload: JwtPayload,
  header: JwtHeader,
  policy: {
    issuer: string;
    audiences: readonly string[];
    algorithms: readonly string[];
  },
): VerifiedJwtClaims {
  const algorithm = header.alg;
  if (algorithm !== 'ML-DSA-65' && algorithm !== 'ML-DSA-87') {
    throw authenticationRequired('unsupported_algorithm');
  }
  if (!policy.algorithms.includes(algorithm)) {
    throw authenticationRequired('jwt algorithm not allowed');
  }
  const issuer = payload.iss;
  if (!issuer || issuer !== policy.issuer) {
    throw authenticationRequired('jwt issuer mismatch');
  }
  const subject = payload.sub;
  if (!subject || subject.trim().length === 0) {
    throw authenticationRequired('jwt subject missing');
  }
  const audienceValues = normalizeAudience(payload.aud);
  if (!audienceValues.some((audience) => policy.audiences.includes(audience))) {
    throw authenticationRequired('jwt audience mismatch');
  }
  return { issuer, subject, audience: audienceValues };
}

function normalizeAudience(aud: string | readonly string[] | undefined): readonly string[] {
  if (!aud) {
    return [];
  }
  if (typeof aud === 'string') {
    return [aud];
  }
  return [...aud];
}

/** Most parsed public keys held at once; a JWKS holds a handful of kids. */
const MAX_PARSED_KEYS = 64;
const parsedKeys = new Map<string, { readonly pub: string; readonly key: KeyObject }>();

/**
 * The KeyObject for one JWKS key. Parsing an ML-DSA SubjectPublicKeyInfo is the dominant
 * cost of a verification, so it is kept per (algorithm, kid). The entry is used only while
 * the key material is byte-identical to what was parsed: a rotated key under a reused kid
 * parses again and replaces it. A key without a kid is parsed every time.
 */
function publicKeyFor(jwk: JwkPublicKey, algorithm: string, spki: () => Buffer): KeyObject {
  const kid = typeof jwk.kid === 'string' && jwk.kid ? jwk.kid : undefined;
  const cacheKey = kid === undefined ? undefined : `${algorithm}\u0000${kid}`;
  if (cacheKey !== undefined) {
    const hit = parsedKeys.get(cacheKey);
    if (hit && hit.pub === jwk.pub) return hit.key;
  }
  const key = createPublicKey({ key: spki(), format: 'der', type: 'spki' });
  if (cacheKey !== undefined) {
    if (!parsedKeys.has(cacheKey) && parsedKeys.size >= MAX_PARSED_KEYS) {
      const oldest = parsedKeys.keys().next().value;
      if (oldest !== undefined) parsedKeys.delete(oldest);
    }
    parsedKeys.set(cacheKey, { pub: jwk.pub, key });
  }
  return key;
}

/** Drops every parsed public key (tests and key-revocation hooks). */
export function clearParsedJwtKeys(): void {
  parsedKeys.clear();
}

// RFC 9964 AKP public keys use the raw FIPS 204 encoding. OpenSSL accepts
// these keys as SubjectPublicKeyInfo (NIST OIDs 2.16.840.1.101.3.4.3.18/19).
export function verifyJwtSignature(
  algorithm: string,
  signingInput: string,
  signature: Buffer,
  jwk: JwkPublicKey,
): void {
  if (algorithm !== 'ML-DSA-65' && algorithm !== 'ML-DSA-87') {
    throw authenticationRequired('unsupported_algorithm');
  }
  if (jwk.kty !== 'AKP' || jwk.alg !== algorithm) {
    throw authenticationRequired('jwt signing key algorithm mismatch');
  }
  const publicKey = base64UrlDecode(jwk.pub);
  const is65 = algorithm === 'ML-DSA-65';
  if (publicKey.length !== (is65 ? 1952 : 2592) || signature.length !== (is65 ? 3309 : 4627)) {
    throw authenticationRequired('jwt signature invalid');
  }
  const prefix = Buffer.from(
    is65
      ? '308207b2300b0609608648016503040312038207a100'
      : '30820a32300b060960864801650304031303820a2100',
    'hex',
  );
  let valid = false;
  try {
    const key = publicKeyFor(jwk, algorithm, () => Buffer.concat([prefix, publicKey]));
    valid = cryptoVerify(null, Buffer.from(signingInput, 'utf8'), key, signature);
  } catch {
    valid = false;
  }
  if (!valid) {
    throw authenticationRequired('jwt signature invalid');
  }
}

export function normalizeIssuer(issuer: string): string {
  return issuer.trim().toLowerCase();
}

export function normalizeSubject(subject: string): string {
  return subject.trim();
}
