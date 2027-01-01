import { readFileSync } from 'node:fs';
import type { TLSSocket } from 'node:tls';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import {
  checkServerIdentity,
  createSecureContext,
  type ConnectionOptions,
  type PeerCertificate,
  type TlsOptions,
} from 'node:tls';

export const PQ_TLS_POLICY = {
  minVersion: 'TLSv1.3',
  maxVersion: 'TLSv1.3',
  ecdhCurve: 'X25519MLKEM768',
} as const;

function assertPqCertificate(raw: Buffer | string): void {
  const keyType: string | undefined = new X509Certificate(raw).publicKey.asymmetricKeyType;
  if (keyType !== 'ml-dsa-65' && keyType !== 'ml-dsa-87') {
    throw new Error('ML-DSA-65/87 TLS certificate required');
  }
}

export function pqServerTls(env: NodeJS.ProcessEnv): TlsOptions | undefined {
  const certFile = env['AGENTDB_TLS_CERT_FILE'];
  const keyFile = env['AGENTDB_TLS_KEY_FILE'];
  if (env['AGENTDB_DEPLOYMENT_MODE'] === 'test' && !certFile && !keyFile) return undefined;
  if (!certFile || !keyFile)
    throw new Error('AGENTDB_TLS_CERT_FILE and AGENTDB_TLS_KEY_FILE required');
  const cert = readFileSync(certFile);
  const key = readFileSync(keyFile);
  for (const pem of cert
    .toString()
    .match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? []) {
    assertPqCertificate(pem);
  }
  assertPqCertificate(cert);
  const keyType: string | undefined = createPrivateKey(key).asymmetricKeyType;
  if (keyType !== 'ml-dsa-65' && keyType !== 'ml-dsa-87')
    throw new Error('ML-DSA TLS private key required');
  const options = { ...PQ_TLS_POLICY, cert, key };
  createSecureContext(options); // Reject unsupported OpenSSL/groups and mismatched keys at startup.
  return options;
}

export function pqPostgresTls(env: NodeJS.ProcessEnv): ConnectionOptions | undefined {
  const caFile = env['AGENTDB_PG_TLS_CA_FILE'];
  if (env['AGENTDB_DEPLOYMENT_MODE'] === 'test' && !caFile) return undefined;
  if (!caFile) throw new Error('AGENTDB_PG_TLS_CA_FILE required');
  const ca = readFileSync(caFile);
  const certs =
    ca.toString().match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
  if (certs.length === 0) throw new Error('ML-DSA PostgreSQL trust roots required');
  for (const cert of certs) assertPqCertificate(cert);
  const options: ConnectionOptions = {
    ...PQ_TLS_POLICY,
    ca,
    rejectUnauthorized: true,
    checkServerIdentity(host, cert) {
      const error = checkServerIdentity(host, cert);
      if (error) return error;
      try {
        const seen = new Set<PeerCertificate>();
        let current: PeerCertificate | undefined = cert;
        while (current && !seen.has(current)) {
          seen.add(current);
          assertPqCertificate(current.raw);
          current = (current as PeerCertificate & { issuerCertificate?: PeerCertificate })
            .issuerCertificate;
        }
      } catch {
        return new Error('PostgreSQL peer must use ML-DSA-65/87');
      }
      return undefined;
    },
  };
  createSecureContext(options);
  return options;
}

/** Longest a stored TLS session is offered for resumption. */
export const PG_TLS_SESSION_MAX_AGE_MS = 5 * 60_000;

export interface PgTlsSessionReuse {
  /** Pass to a pool as `ssl`: same policy, plus the newest stored session for resumption. */
  readonly ssl: ConnectionOptions;
  /** Call with each connected client (pool 'connect' event) to store its session. */
  capture(client: unknown): void;
}

/**
 * Lets the connections of one pool resume a TLS 1.3 session instead of running a full
 * X25519MLKEM768 + ML-DSA handshake after every idle close. The policy object is the one
 * pqPostgresTls built (TLS 1.3 only, X25519MLKEM768, ML-DSA trust roots, host and chain
 * checks); resumption only adds the `session` option, and OpenSSL rejects a ticket the
 * server no longer accepts by falling back to a full handshake. A session is dropped after
 * PG_TLS_SESSION_MAX_AGE_MS. The ticket is never logged.
 */
export function withPgTlsSessionReuse(
  base: ConnectionOptions,
  now: () => number = Date.now,
): PgTlsSessionReuse {
  let stored: { readonly session: Buffer; readonly at: number } | undefined;
  const ssl: ConnectionOptions = { ...base };
  Object.defineProperty(ssl, 'session', {
    enumerable: true,
    get(): Buffer | undefined {
      if (stored && now() - stored.at > PG_TLS_SESSION_MAX_AGE_MS) stored = undefined;
      return stored?.session;
    },
  });
  return {
    ssl,
    capture(client) {
      const stream = (client as { connection?: { stream?: unknown } } | null)?.connection?.stream;
      const socket = stream as Partial<TLSSocket> | undefined;
      if (!socket || typeof socket.getSession !== 'function') return;
      try {
        const session = socket.getSession();
        if (session && session.length > 0) stored = { session, at: now() };
      } catch {
        /* a socket that cannot report its session simply does not resume */
      }
    },
  };
}
