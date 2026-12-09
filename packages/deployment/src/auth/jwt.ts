import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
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
  if (!algorithm || !policy.algorithms.includes(algorithm)) {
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

const ML_DSA_65_PUBLIC_KEY_BYTES = 1952;
const ML_DSA_65_SIGNATURE_BYTES = 3309;

export function verifyJwtSignature(
  algorithm: string,
  signingInput: string,
  signature: Buffer,
  jwk: JwkPublicKey,
): void {
  if (algorithm === 'ML-DSA-65') {
    // Post-quantum path (FIPS 204, ML-DSA-65, empty context). Node 22's crypto cannot
    // verify ML-DSA, so this uses @noble/post-quantum.
    if (jwk.kty !== 'AKP' || jwk.alg !== 'ML-DSA-65') {
      throw authenticationRequired('jwt signing key algorithm mismatch');
    }
    const publicKey = base64UrlDecode(jwk.pub);
    if (
      publicKey.length !== ML_DSA_65_PUBLIC_KEY_BYTES ||
      signature.length !== ML_DSA_65_SIGNATURE_BYTES
    ) {
      throw authenticationRequired('jwt signature invalid');
    }
    let valid = false;
    try {
      valid = ml_dsa65.verify(signature, Buffer.from(signingInput, 'utf8'), publicKey);
    } catch {
      valid = false;
    }
    if (!valid) {
      throw authenticationRequired('jwt signature invalid');
    }
    return;
  }
  if (algorithm !== 'RS256') {
    throw authenticationRequired('jwt algorithm not supported');
  }
  if (jwk.kty !== 'RSA' || (jwk.alg !== undefined && jwk.alg !== algorithm)) {
    throw authenticationRequired('jwt signing key algorithm mismatch');
  }
  const key = createPublicKey({
    key: { kty: jwk.kty, n: jwk.n, e: jwk.e },
    format: 'jwk',
  });
  const valid = cryptoVerify('RSA-SHA256', Buffer.from(signingInput, 'utf8'), key, signature);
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
