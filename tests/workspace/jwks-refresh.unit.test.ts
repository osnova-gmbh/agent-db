import { describe, expect, it, vi } from 'vitest';
import { createHttpJwksFetcher, JwksCache } from '@agentdb/deployment/auth';

describe('bounded JWKS refresh', () => {
  it('coalesces concurrent unknown keys and throttles subsequent misses', async () => {
    const fetcher = {
      fetch: vi.fn(async () => ({
        keys: [{ kty: 'AKP' as const, alg: 'ML-DSA-65' as const, kid: 'known', pub: 'AA' }],
      })),
    };
    const cache = new JwksCache({ ttlMs: 60_000, maxEntries: 4, fetcher, requireHttps: true });
    const uri = 'https://idp.example/jwks';
    const outcomes = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) => cache.getKey(uri, `unknown-${index}`)),
    );
    expect(outcomes.every((result) => result.status === 'rejected')).toBe(true);
    for (let index = 0; index < 20; index++) {
      await expect(cache.getKey(uri, `unknown-${index}`)).rejects.toMatchObject({
        code: 'authentication_required',
      });
    }
    expect(fetcher.fetch).toHaveBeenCalledTimes(1);
    expect((await cache.getKey(uri, 'known')).kid).toBe('known');
  });

  it('throttles failed fetches and permits recovery after the cooldown', async () => {
    let timestamp = 100_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => timestamp);
    const fetcher = {
      fetch: vi.fn(async () => {
        throw new Error('unavailable');
      }),
    };
    const cache = new JwksCache({ ttlMs: 60_000, maxEntries: 4, fetcher, requireHttps: true });
    try {
      for (let index = 0; index < 20; index++) {
        await expect(cache.getKey('https://idp.example/jwks', 'unknown')).rejects.toMatchObject({
          code: 'authentication_required',
        });
      }
      expect(fetcher.fetch).toHaveBeenCalledTimes(1);
      timestamp += 30_001;
      await expect(cache.getKey('https://idp.example/jwks', 'unknown')).rejects.toMatchObject({
        code: 'authentication_required',
      });
      expect(fetcher.fetch).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('aborts a stalled HTTP fetch before authentication can hang indefinitely', async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, options?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    await expect(
      createHttpJwksFetcher(fetchImpl as typeof fetch).fetch('https://idp.example/jwks'),
    ).rejects.toThrow('aborted');
  }, 10_000);
});
