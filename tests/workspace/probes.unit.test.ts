import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { COMPONENT_KEYS, type ComponentVersionRow } from '../../packages/db-core/src/index.ts';
import {
  RELEASE_MANIFEST,
  createProbeServer,
  parseProbePort,
} from '../../packages/platform-runtime/src/index.ts';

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

function matchingComponentRows(): ComponentVersionRow[] {
  return COMPONENT_KEYS.map((component) => ({
    component,
    version: RELEASE_MANIFEST.components[component],
    metadata: {},
  }));
}

describe('HTTP probes', () => {
  it.each([undefined, '', '0', '65536', '1.5', '-1', 'port'])(
    'rejects invalid configured port %s',
    (value) => expect(() => parseProbePort(value, 'PROBE_PORT')).toThrow(/PROBE_PORT/),
  );

  it('embeds the repository release manifest in the compiled package', async () => {
    const manifest = JSON.parse(
      await readFile(
        fileURLToPath(new URL('../../docs/release-manifest.json', import.meta.url)),
        'utf8',
      ),
    );
    expect(RELEASE_MANIFEST).toEqual(manifest);
  });

  it('serves sanitized health, readiness, version, and not-found JSON', async () => {
    const port = await freePort();
    const core = {
      query: vi.fn(async (sql: string) => ({
        rows: sql.includes('component_versions')
          ? matchingComponentRows()
          : sql.includes('recovery_state')
            ? [{ mode: 'active' }]
            : [{ secret: 'never returned' }],
      })),
    };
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
      expect(await ready.json()).toEqual({ status: 'ready', dispatchFrozen: false });
      expect(core.query).toHaveBeenCalledWith('SELECT 1');
      expect(core.query).toHaveBeenCalledWith(
        'SELECT component, version, metadata FROM core.component_versions ORDER BY component',
      );
      expect(queue.query).toHaveBeenCalledWith('SELECT 1');

      const version = await fetch(`http://127.0.0.1:${port}/version`);
      expect(await version.json()).toEqual(RELEASE_MANIFEST.components);
      expect(Object.keys(await (await fetch(`http://127.0.0.1:${port}/version`)).json())).toEqual(
        COMPONENT_KEYS,
      );

      for (const path of ['/health', '/ready', '/version']) {
        const head = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'HEAD' });
        expect(head.status).toBe(200);
        expect(await head.text()).toBe('');
      }

      for (const [path, expectedStatus, expectedBody] of [
        ['/missing', 404, { status: 'not_found' }],
        ['/missing?ignored=true', 404, { status: 'not_found' }],
      ] as const) {
        const response = await fetch(`http://127.0.0.1:${port}${path}`);
        expect(response.status).toBe(expectedStatus);
        expect(await response.json()).toEqual(expectedBody);
      }

      for (const path of ['/health', '/ready', '/version']) {
        const init = { method: 'POST' };
        const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
        expect(response.status).toBe(405);
        expect(response.headers.get('allow')).toBe('GET, HEAD');
        expect(await response.json()).toEqual({ status: 'method_not_allowed' });
      }
    } finally {
      await Promise.all([probes.close(), probes.close()]);
    }
  });

  it.each([
    {
      service: 'api' as const,
      rows: matchingComponentRows().filter(({ component }) => component !== 'sdk'),
    },
    {
      service: 'coordinator' as const,
      rows: matchingComponentRows().map((row) =>
        row.component === 'queue' ? { ...row, version: 'incompatible' } : row,
      ),
    },
  ])(
    'fails $service readiness on missing or mismatched release surfaces',
    async ({ service, rows }) => {
      const port = await freePort();
      const core = {
        query: vi.fn(async (sql: string) => ({
          rows: sql.includes('component_versions') ? rows : [],
        })),
      };
      const queue = { query: vi.fn().mockResolvedValue({ rows: [] }) };
      const probes = createProbeServer({
        service,
        pools: { core, queue } as never,
        port,
      });
      await probes.listen();
      try {
        const response = await fetch(`http://127.0.0.1:${port}/ready`);
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ status: 'unavailable', dispatchFrozen: false });
      } finally {
        await probes.close();
      }
    },
  );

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
      expect(await unavailable.text()).toBe('{"status":"unavailable","dispatchFrozen":false}');
      expect(queue.query).toHaveBeenCalledOnce();
      expect((await fetch(`http://127.0.0.1:${port}/health`)).status).toBe(200);
    } finally {
      await probes.close();
    }
  });

  it('bounds readiness checks that never settle', async () => {
    const port = await freePort();
    const pending = new Promise<never>(() => undefined);
    const core = { query: vi.fn(() => pending) };
    const queue = { query: vi.fn(() => pending) };
    const probes = createProbeServer({
      service: 'api',
      pools: { core, queue } as never,
      port,
      readinessTimeoutMs: 25,
    });
    await probes.listen();
    try {
      const started = Date.now();
      const response = await fetch(`http://127.0.0.1:${port}/ready`);
      expect(response.status).toBe(503);
      expect(Date.now() - started).toBeLessThan(1_000);
    } finally {
      await probes.close();
    }
  });

  it('bounds shutdown while a readiness request is stalled', async () => {
    const port = await freePort();
    const pending = new Promise<never>(() => undefined);
    const core = { query: vi.fn(() => pending) };
    const queue = { query: vi.fn(() => pending) };
    const probes = createProbeServer({
      service: 'api',
      pools: { core, queue } as never,
      port,
      readinessTimeoutMs: 100,
      closeTimeoutMs: 25,
    });
    await probes.listen();
    const request = fetch(`http://127.0.0.1:${port}/ready`);
    await vi.waitFor(() => expect(core.query).toHaveBeenCalledTimes(3));

    const started = Date.now();
    await probes.close();
    expect(Date.now() - started).toBeLessThan(1_000);
    await expect(request).rejects.toThrow();
  });

  it('never opens after shutdown wins a startup race', async () => {
    const port = await freePort();
    const pools = {
      core: { query: vi.fn() },
      queue: { query: vi.fn() },
    };
    const probes = createProbeServer({ service: 'api', pools: pools as never, port });

    await Promise.all([probes.close(), probes.close()]);
    await expect(probes.listen()).rejects.toThrow(/closed/);
    await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
  });

  it('cancels an in-flight listen when shutdown starts', async () => {
    const port = await freePort();
    const probes = createProbeServer({
      service: 'api',
      pools: { core: { query: vi.fn() }, queue: { query: vi.fn() } } as never,
      port,
    });

    const listen = probes.listen();
    const rejected = expect(listen).rejects.toThrow(/closed during startup/);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await probes.close();
    await rejected;

    const rebound = createServer();
    try {
      await new Promise<void>((resolve, reject) => {
        rebound.once('error', reject);
        rebound.listen(port, '127.0.0.1', resolve);
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(rebound.listening).toBe(true);
    } finally {
      await new Promise<void>((resolve, reject) =>
        rebound.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it('fails closed on a port collision and remains safe to close', async () => {
    const port = await freePort();
    const occupied = createServer();
    await new Promise<void>((resolve) => occupied.listen(port, '127.0.0.1', resolve));
    const probes = createProbeServer({
      service: 'api',
      pools: { core: { query: vi.fn() }, queue: { query: vi.fn() } } as never,
      port,
    });
    try {
      await expect(probes.listen()).rejects.toMatchObject({ code: 'EADDRINUSE' });
      await probes.close();
    } finally {
      await new Promise<void>((resolve, reject) =>
        occupied.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
