import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import { PQ_TLS_POLICY } from '@agentdb/platform-runtime';
import type { JwkPublicKey, JwksDocument, JwksFetcher } from './types.js';
import { authenticationRequired } from './errors.js';

interface CacheEntry {
  readonly fetchedAt: number;
  readonly keys: ReadonlyMap<string, JwkPublicKey>;
}

export interface JwksCacheOptions {
  readonly ttlMs: number;
  readonly maxEntries: number;
  readonly fetcher: JwksFetcher;
  readonly requireHttps: boolean;
  readonly minRefreshIntervalMs?: number;
}

export class JwksCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly fetcher: JwksFetcher;
  private readonly requireHttps: boolean;
  private lastRefreshAt: number | undefined;
  private readonly minRefreshIntervalMs: number;
  private readonly refreshes = new Map<string, Promise<void>>();
  private readonly refreshAttempts = new Map<string, number>();

  constructor(options: JwksCacheOptions) {
    this.ttlMs = options.ttlMs;
    this.maxEntries = options.maxEntries;
    this.fetcher = options.fetcher;
    this.requireHttps = options.requireHttps;
    this.minRefreshIntervalMs = options.minRefreshIntervalMs ?? 30_000;
  }

  get lastRefreshTimestamp(): number | undefined {
    return this.lastRefreshAt;
  }

  get size(): number {
    return this.entries.size;
  }

  async getKey(jwksUri: string, kid: string, forceRefresh = false): Promise<JwkPublicKey> {
    this.assertJwksPolicy(jwksUri);
    if (!forceRefresh) {
      const cached = this.readFreshEntry(jwksUri);
      const key = cached?.keys.get(kid);
      if (key) {
        return key;
      }
    }
    await this.refresh(jwksUri);
    const refreshed = this.readFreshEntry(jwksUri);
    const resolved = refreshed?.keys.get(kid);
    if (!resolved) {
      throw authenticationRequired('signing key not found');
    }
    return resolved;
  }

  async refreshOnUnknownKid(jwksUri: string, kid: string): Promise<JwkPublicKey> {
    return this.getKey(jwksUri, kid);
  }

  private assertJwksPolicy(jwksUri: string): void {
    let parsed: URL;
    try {
      parsed = new URL(jwksUri);
    } catch {
      throw authenticationRequired('invalid jwks uri');
    }
    if (this.requireHttps && parsed.protocol !== 'https:') {
      throw authenticationRequired('jwks uri must use https in production');
    }
  }

  private readFreshEntry(jwksUri: string): CacheEntry | undefined {
    const entry = this.entries.get(jwksUri);
    if (!entry) {
      return undefined;
    }
    if (Date.now() - entry.fetchedAt > this.ttlMs) {
      this.entries.delete(jwksUri);
      return undefined;
    }
    return entry;
  }

  private async refresh(jwksUri: string): Promise<void> {
    this.assertJwksPolicy(jwksUri);
    const pending = this.refreshes.get(jwksUri);
    if (pending) {
      return pending;
    }
    const lastAttempt = this.refreshAttempts.get(jwksUri);
    if (lastAttempt !== undefined && Date.now() - lastAttempt < this.minRefreshIntervalMs) {
      return;
    }
    this.refreshAttempts.delete(jwksUri);
    this.refreshAttempts.set(jwksUri, Date.now());
    while (this.refreshAttempts.size > this.maxEntries) {
      this.refreshAttempts.delete(this.refreshAttempts.keys().next().value as string);
    }
    const refresh = this.fetchKeys(jwksUri);
    this.refreshes.set(jwksUri, refresh);
    try {
      await refresh;
    } finally {
      this.refreshes.delete(jwksUri);
    }
  }

  private async fetchKeys(jwksUri: string): Promise<void> {
    let document: JwksDocument;
    try {
      document = await this.fetcher.fetch(jwksUri);
    } catch {
      throw authenticationRequired('jwks fetch failed');
    }
    const keys = new Map<string, JwkPublicKey>();
    for (const key of document.keys) {
      if (key.kty === 'AKP' && (key.alg === 'ML-DSA-65' || key.alg === 'ML-DSA-87') && key.kid) {
        keys.set(key.kid, key);
      }
    }
    if (keys.size === 0) {
      throw authenticationRequired('jwks document has no usable keys');
    }
    this.entries.set(jwksUri, { fetchedAt: Date.now(), keys });
    this.lastRefreshAt = Date.now();
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
  }
}

const JWKS_FETCH_TIMEOUT_MS = 5000;
const JWKS_MAX_BYTES = 1024 * 1024;

export interface HttpJwksFetcherOptions {
  /** PEM trust roots to pin for the JWKS host; the system store when absent. */
  readonly ca?: string | Buffer;
}

/**
 * The TLS options of a JWKS fetch. The JWKS is the root of trust for every ML-DSA token, so
 * the fetch uses the repository's PQ policy (TLS 1.3 only, X25519MLKEM768), verifies the
 * peer and may pin the trust roots.
 */
export function jwksTlsOptions(options: HttpJwksFetcherOptions = {}): RequestOptions {
  return {
    ...PQ_TLS_POLICY,
    rejectUnauthorized: true,
    ...(options.ca ? { ca: options.ca } : {}),
  };
}

/**
 * The JWKS document fetcher. Redirects are never followed: an injected fetch gets
 * `redirect: 'error'`, and the default node:https client treats any non-2xx status,
 * a 3xx included, as a failed fetch. http:// reaches this only where the cache allows it
 * (requireHttps is off outside production).
 */
export function createHttpJwksFetcher(
  fetchImpl?: typeof fetch,
  options: HttpJwksFetcherOptions = {},
): JwksFetcher {
  return {
    async fetch(jwksUri: string): Promise<JwksDocument> {
      let body: JwksDocument;
      if (fetchImpl) {
        const response = await fetchImpl(jwksUri, {
          method: 'GET',
          redirect: 'error',
          signal: AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw new Error('jwks fetch failed');
        }
        body = (await response.json()) as JwksDocument;
      } else {
        body = JSON.parse(await pqGet(new URL(jwksUri), options)) as JwksDocument;
      }
      if (!body || !Array.isArray(body.keys)) {
        throw new Error('invalid jwks document');
      }
      return body;
    },
  };
}

function pqGet(url: URL, options: HttpJwksFetcherOptions): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const onResponse = (response: IncomingMessage): void => {
      const status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new Error('jwks fetch failed'));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > JWKS_MAX_BYTES) {
          response.destroy(new Error('jwks document too large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    };
    const common = {
      method: 'GET',
      signal: AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS),
      headers: { accept: 'application/json' },
    };
    let req;
    if (url.protocol === 'https:') {
      req = httpsRequest(url, { ...common, ...jwksTlsOptions(options) }, onResponse);
    } else if (url.protocol === 'http:') {
      req = httpRequest(url, common, onResponse);
    } else {
      reject(new Error('invalid jwks uri'));
      return;
    }
    req.on('error', reject);
    req.end();
  });
}
