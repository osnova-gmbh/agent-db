import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createProbeServer, parseProbePort } from '../../packages/platform-runtime/src/index.ts';

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing test port');
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

describe('HTTP probes', () => {
  it.each([undefined, '', '0', '65536', '1.5', '-1', 'port'])(
    'rejects invalid configured port %s',
    (value) => expect(() => parseProbePort(value, 'PROBE_PORT')).toThrow(/PROBE_PORT/),
  );

  it('serves sanitized health, readiness, version, and not-found JSON', async () => {
    const port = await freePort();
    const core = { query: vi.fn().mockResolvedValue({ rows: [{ secret: 'never returned' }] }) };
    const queue = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const probes = createProbeServer({
      service: 'api',
      pools: { core, queue } as never,
      port,
    });
    await probes.listen();
    try {
      const health = await fetch(`http://127.0.0.1:${port}/health`);
      expect(health.status).toBe(200);
      expect(health.headers.get('content-type')).toMatch(/^application\/json/);
      expect(await health.json()).toEqual({ status: 'alive', service: 'api' });

      const ready = await fetch(`http://127.0.0.1:${port}/ready`);
      expect(ready.status).toBe(200);
      expect(await ready.json()).toEqual({ status: 'ready' });
      expect(core.query).toHaveBeenCalledWith('SELECT 1');
      expect(queue.query).toHaveBeenCalledWith('SELECT 1');

      const version = await fetch(`http://127.0.0.1:${port}/version`);
      const manifest = JSON.parse(
        await readFile(
          fileURLToPath(new URL('../../docs/release-manifest.json', import.meta.url)),
          'utf8',
        ),
      );
      expect(await version.json()).toEqual(manifest);

      for (const [path, init] of [
        ['/missing', undefined],
        ['/health', { method: 'POST' }],
      ] as const) {
        const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ status: 'not_found' });
      }
    } finally {
      await Promise.all([probes.close(), probes.close()]);
    }
  });

  it('checks both pools and remains available when either check fails', async () => {
    const port = await freePort();
    const core = { query: vi.fn().mockRejectedValue(new Error('postgres://user:secret@db')) };
    const queue = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const probes = createProbeServer({
      service: 'coordinator',
      pools: { core, queue } as never,
      port,
    });
    await probes.listen();
    try {
      const unavailable = await fetch(`http://127.0.0.1:${port}/ready`);
      expect(unavailable.status).toBe(503);
      expect(await unavailable.text()).toBe('{"status":"unavailable"}');
      expect(queue.query).toHaveBeenCalledOnce();
      expect((await fetch(`http://127.0.0.1:${port}/health`)).status).toBe(200);
    } finally {
      await probes.close();
    }
  });
});
