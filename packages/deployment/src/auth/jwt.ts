import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import type { JwkRsaPublicKey } from './types.js';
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
  let header: JwtHeader;
  let payload: JwtPayload;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8')) as JwtHeader;
    payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8')) as JwtPayload;
  } catch {
    throw authenticationRequired('malformed jwt');
  }
  return {
    header,
    payload,
    signingInput: `${encodedHeader}.${encodedPayload}`,
    signature: base64UrlDecode(encodedSignature),
  };
}

export function assertJwtTimeClaims(
  payload: JwtPayload,
  nowSeconds: number,
  clockSkewSeconds: number,
): void {
  if (typeof payload.exp === 'number' && nowSeconds - clockSkewSeconds >= payload.exp) {
    throw authenticationRequired('jwt expired');
  }
  if (typeof payload.nbf === 'number' && nowSeconds + clockSkewSeconds < payload.nbf) {
    throw authenticationRequired('jwt not yet valid');
  }
  if (typeof payload.iat === 'number' && nowSeconds + clockSkewSeconds < payload.iat) {
    throw authenticationRequired('jwt issued in the future');
  }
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

export function verifyJwtSignature(
  algorithm: string,
  signingInput: string,
  signature: Buffer,
  jwk: JwkRsaPublicKey,
): void {
  if (algorithm !== 'RS256') {
    throw authenticationRequired('jwt algorithm not supported');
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
