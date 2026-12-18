import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { RELEASE_MANIFEST, createRuntimePools } from '../../packages/platform-runtime/src/index.ts';
import {
  COMPONENT_KEYS,
  ROLE_CANARY_ENV,
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeStopService,
  composeUp,
} from '../../scripts/compose.mjs';
import { killTree, pidAlive } from '../../scripts/process-guard.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'runtime-pool-canary';
const port = 55439;
const services = [
  { name: 'api', entry: join(repoRoot, 'services', 'api', 'dist', 'bin.js') },
  { name: 'coordinator', entry: join(repoRoot, 'services', 'coordinator', 'dist', 'bin.js') },
] as const;

function waitForLine(
  child: ReturnType<typeof spawn>,
  match: RegExp,
  timeoutMs = 15_000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = '';
    const cleanup = () => {
      clearTimeout(timer);
      child.stdout?.off('data', onData);
      child.off('exit', onExit);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timed out waiting for ${match}`));
    }, timeoutMs);
    const onData = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      const line = output.split(/\r?\n/).find((candidate) => match.test(candidate));
      if (line) {
        cleanup();
        resolve(line);
      }
    };
    const onExit = (code: number | null) => {
      if (!match.test(output)) {
        cleanup();
        reject(new Error(`service exited ${code} before ${match}`));
      }
    };
    child.stdout?.on('data', onData);
    child.once('error', reject);
    child.once('exit', onExit);
  });
}

function waitForClose(child: ReturnType<typeof spawn>, timeoutMs = 15_000): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('timed out waiting for service exit')),
      timeoutMs,
    );
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function expectDenied(error: unknown): void {
  expect(['42501', '42P01', '3F000']).toContain((error as { code?: string }).code);
}

async function expectQueryDenied(query: Promise<unknown>): Promise<void> {
  try {
    await query;
    throw new Error('cross-schema query unexpectedly succeeded');
  } catch (error) {
    expectDenied(error);
  }
}

async function waitForProbeStatus(url: string, expected: number, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus: number | undefined;
  let lastErrorName: string | undefined;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      lastStatus = response.status;
      if (response.status === expected) return response;
    } catch (error) {
      lastErrorName = error instanceof Error ? error.name : 'unknown';
    }
    await sleep(50);
  }
  throw new Error(
    `timed out waiting for ${url} status ${expected}; last status ${lastStatus}; last error ${lastErrorName}`,
  );
}

describe('runtime pools on PostgreSQL 17', () => {
  it('runs both services with isolated pools and secret-safe shutdown', async () => {
    const env = {
      ...process.env,
      AGENTDB_DEPLOYMENT_MODE: 'test',
      AGENTDB_COMPOSE_PROJECT: 'agentdb-runtime-pools',
      AGENTDB_PG_VOLUME: 'agentdb_runtime_pools_pg',
      AGENTDB_PG_NETWORK: 'agentdb_runtime_pools_net',
      AGENTDB_PG_HOST: '127.0.0.1',
      POSTGRES_HOST_PORT: String(port),
      [ROLE_CANARY_ENV]: password,
      AGENTDB_PASSWORD_agentdb_api: password,
      AGENTDB_PASSWORD_agentdb_queue_api: password,
      AGENTDB_PASSWORD_agentdb_coordinator: password,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: password,
      AGENTDB_API_PROBE_PORT: '15501',
      AGENTDB_COORDINATOR_PROBE_PORT: '15502',
    };
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      for (const sql of databaseHardenStatements()) {
        await composeQuery(sql, { paths, env });
      }
      await runCoreMigrations(repoRoot, {
        host: '127.0.0.1',
        port,
        user: 'agentdb_migrator',
        password,
        database: 'agentdb',
      });
      for (const sql of queueInstallPreludeStatements()) {
        await composeQuery(sql, { paths, env });
      }
      await installQueueSchema({
        host: '127.0.0.1',
        port,
        user: 'agentdb_queue_migrator',
        password,
        database: 'agentdb',
      });
      for (const sql of queueOwnershipAndGrantStatements()) {
        await composeQuery(sql, { paths, env });
      }

      for (const service of ['api', 'coordinator'] as const) {
        const pools = createRuntimePools({ service, env });
        try {
          await pools.connect();
          for (const [name, pool, schema] of [
            ['core', pools.core, 'core'],
            ['queue', pools.queue, 'pgboss'],
          ] as const) {
            const client = await pool.connect();
            try {
              const result = await client.query(
                "SELECT 1 AS ok, session_user, current_setting('search_path') AS search_path",
              );
              const expectedRole =
                service === 'api'
                  ? name === 'core'
                    ? 'agentdb_api'
                    : 'agentdb_queue_api'
                  : name === 'core'
                    ? 'agentdb_coordinator'
                    : 'agentdb_queue_coordinator';
              expect(result.rows[0]).toMatchObject({
                ok: 1,
                session_user: expectedRole,
                search_path: `${schema},pg_catalog`,
              });
              if (name === 'core') {
                await client.query('SELECT 1 FROM core.component_versions');
                await expectQueryDenied(client.query('SELECT 1 FROM pgboss.job'));
              } else {
                await client.query('SELECT 1 FROM pgboss.job');
                await expectQueryDenied(client.query('SELECT 1 FROM core.component_versions'));
              }
            } finally {
              client.release();
            }
          }
        } finally {
          await pools.close();
        }
      }

      for (const [index, service] of services.entries()) {
        const child = spawn(process.execPath, [service.entry], {
          cwd: repoRoot,
          env,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        });
        const pid = child.pid;
        expect(pid).toBeDefined();
        let stdout = '';
        let stderr = '';
        child.stdout?.on('data', (chunk) => {
          stdout += chunk.toString('utf8');
        });
        child.stderr?.on('data', (chunk) => {
          stderr += chunk.toString('utf8');
        });
        try {
          const startup = await waitForLine(child, /"event":"startup"/);
          expect(JSON.parse(startup)).toMatchObject({
            event: 'startup',
            service: service.name,
            state: 'running',
          });
          const probePort = service.name === 'api' ? 15501 : 15502;
          const ready = await fetch(`http://127.0.0.1:${probePort}/ready`);
          expect(ready.status).toBe(200);
          expect(await ready.json()).toEqual({ status: 'ready', dispatchFrozen: false });
          const version = await fetch(`http://127.0.0.1:${probePort}/version`);
          expect(version.status).toBe(200);
          expect(await version.json()).toEqual(RELEASE_MANIFEST.components);
          expect(Object.keys(RELEASE_MANIFEST.components)).toEqual(COMPONENT_KEYS);
          const shutdown = waitForLine(child, /"event":"shutdown"/);
          const closed = waitForClose(child);
          if (index === 0) {
            if (process.platform === 'win32') {
              child.send('shutdown');
            } else {
              process.kill(pid!, 'SIGINT');
            }
          } else {
            child.send('shutdown');
          }
          expect(JSON.parse(await shutdown)).toMatchObject({
            event: 'shutdown',
            service: service.name,
            state: 'stopped',
          });
          expect(await closed).toBe(0);
          expect(pidAlive(pid!)).toBe(false);
          expect(`${stdout}${stderr}`).not.toContain(password);
          expect(`${stdout}${stderr}`).not.toMatch(/postgres:\/\//i);
        } finally {
          if (pidAlive(pid!)) {
            killTree(pid!);
          }
        }
      }

      const badPassword = 'runtime-pool-wrong-password-canary';
      const failed = spawn(process.execPath, [services[0].entry], {
        cwd: repoRoot,
        env: { ...env, AGENTDB_PASSWORD_agentdb_api: badPassword },
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      });
      const failedPid = failed.pid;
      expect(failedPid).toBeDefined();
      let failedStdout = '';
      let failedStderr = '';
      failed.stdout?.on('data', (chunk) => {
        failedStdout += chunk.toString('utf8');
      });
      failed.stderr?.on('data', (chunk) => {
        failedStderr += chunk.toString('utf8');
      });
      try {
        expect(await waitForClose(failed)).toBe(1);
        expect(failedStdout).not.toContain('"event":"startup"');
        expect(failedStderr).toContain('api startup failed');
        expect(`${failedStdout}${failedStderr}`).not.toContain(password);
        expect(`${failedStdout}${failedStderr}`).not.toContain(badPassword);
        expect(`${failedStdout}${failedStderr}`).not.toMatch(/postgres:\/\//i);
      } finally {
        if (pidAlive(failedPid!)) {
          killTree(failedPid!);
        }
      }

      const resilient = spawn(process.execPath, [services[0].entry], {
        cwd: repoRoot,
        env,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      });
      const resilientPid = resilient.pid;
      expect(resilientPid).toBeDefined();
      let resilientOutput = '';
      resilient.stdout?.on('data', (chunk) => {
        resilientOutput += chunk.toString('utf8');
      });
      resilient.stderr?.on('data', (chunk) => {
        resilientOutput += chunk.toString('utf8');
      });
      try {
        await waitForLine(resilient, /"event":"startup"/);
        const closed = waitForClose(resilient);
        await composeStopService('postgres', { paths, env });

        const unavailable = await waitForProbeStatus('http://127.0.0.1:15501/ready', 503);
        expect(await unavailable.json()).toEqual({
          status: 'unavailable',
          dispatchFrozen: false,
        });
        expect((await fetch('http://127.0.0.1:15501/health')).status).toBe(200);
        expect(resilient.exitCode).toBeNull();

        const shutdown = waitForLine(resilient, /"event":"shutdown"/);
        resilient.send('shutdown');
        expect(JSON.parse(await shutdown)).toMatchObject({
          event: 'shutdown',
          service: 'api',
          state: 'stopped',
        });
        expect(await closed).toBe(0);
        expect(resilientOutput).not.toContain(password);
        expect(resilientOutput).not.toMatch(/postgres:\/\//i);
      } finally {
        if (pidAlive(resilientPid!)) {
          killTree(resilientPid!);
        }
      }
    } finally {
      await composeReset({ paths, env });
    }
  }, 180_000);
});
