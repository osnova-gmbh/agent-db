import type { JwkRsaPublicKey, JwksDocument, JwksFetcher } from './types.js';
import { authenticationRequired } from './errors.js';

interface CacheEntry {
  readonly fetchedAt: number;
  readonly keys: ReadonlyMap<string, JwkRsaPublicKey>;
}

export interface JwksCacheOptions {
  readonly ttlMs: number;
  readonly maxEntries: number;
  readonly fetcher: JwksFetcher;
  readonly requireHttps: boolean;
}

export class JwksCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly fetcher: JwksFetcher;
  private readonly requireHttps: boolean;
  private lastRefreshAt: number | undefined;

  constructor(options: JwksCacheOptions) {
    this.ttlMs = options.ttlMs;
    this.maxEntries = options.maxEntries;
    this.fetcher = options.fetcher;
    this.requireHttps = options.requireHttps;
  }

  get lastRefreshTimestamp(): number | undefined {
    return this.lastRefreshAt;
  }

  get size(): number {
    return this.entries.size;
  }

  async getKey(jwksUri: string, kid: string, forceRefresh = false): Promise<JwkRsaPublicKey> {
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

  async refreshOnUnknownKid(jwksUri: string, kid: string): Promise<JwkRsaPublicKey> {
    this.assertJwksPolicy(jwksUri);
    const cached = this.readFreshEntry(jwksUri);
    if (cached?.keys.has(kid)) {
      return cached.keys.get(kid) as JwkRsaPublicKey;
    }
    await this.refresh(jwksUri);
    const resolved = this.readFreshEntry(jwksUri)?.keys.get(kid);
    if (!resolved) {
      throw authenticationRequired('signing key not found after refresh');
    }
    return resolved;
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
    let document: JwksDocument;
    try {
      document = await this.fetcher.fetch(jwksUri);
    } catch {
      throw authenticationRequired('jwks fetch failed');
    }
    const keys = new Map<string, JwkRsaPublicKey>();
    for (const key of document.keys) {
      if (key.kty === 'RSA' && key.kid) {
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

export function createHttpJwksFetcher(fetchImpl: typeof fetch = fetch): JwksFetcher {
  return {
    async fetch(jwksUri: string): Promise<JwksDocument> {
      const response = await fetchImpl(jwksUri, { method: 'GET' });
      if (!response.ok) {
        throw new Error('jwks fetch failed');
      }
      const body = (await response.json()) as JwksDocument;
      if (!body || !Array.isArray(body.keys)) {
        throw new Error('invalid jwks document');
      }
      return body;
    },
  };
}
