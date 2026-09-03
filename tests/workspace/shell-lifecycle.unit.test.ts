import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { runProcessShell } from '../../packages/platform-runtime/src/lifecycle.ts';
import {
  SHUTDOWN_TIMEOUT_MS,
  killTree,
  leakedPids,
  pidAlive,
} from '../../scripts/process-guard.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const SECRET_RE = /password|postgres:\/\//i;

type ShellSpec = {
  name: 'api' | 'coordinator';
  entry: string;
};

const factories: ShellSpec[] = [
  { name: 'api', entry: join(repoRoot, 'services', 'api', 'dist', 'main.js') },
  { name: 'coordinator', entry: join(repoRoot, 'services', 'coordinator', 'dist', 'main.js') },
];
const processEntries: ShellSpec[] = [
  { name: 'api', entry: join(repoRoot, 'services', 'api', 'dist', 'bin.js') },
  { name: 'coordinator', entry: join(repoRoot, 'services', 'coordinator', 'dist', 'bin.js') },
];

function spawnShell(entry: string) {
  return spawn(process.execPath, [entry], {
    cwd: repoRoot,
    env: process.env,
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
}

function waitExit(child: ReturnType<typeof spawn>, timeoutMs: number): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for exit')), timeoutMs);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

const tracked = new Set<number>();

afterEach(() => {
  for (const pid of tracked) {
    killTree(pid);
  }
  tracked.clear();
});

describe('service process shells', () => {
  it('coordinates shutdown that arrives during asynchronous startup', async () => {
    const proc = new EventEmitter() as unknown as NodeJS.Process;
    const events: string[] = [];
    let finishStart!: () => void;
    let finishStop!: () => void;
    const starting = new Promise<void>((resolve) => {
      finishStart = resolve;
    });
    const stopping = new Promise<void>((resolve) => {
      finishStop = resolve;
    });
    let bootSettled = false;
    const boot = runProcessShell({
      service: 'api',
      proc,
      stdout: { write: (chunk) => events.push(chunk) },
      onStart: () => starting,
      onStop: () => stopping,
    }).finally(() => {
      bootSettled = true;
    });

    proc.emit('SIGINT');
    finishStart();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(bootSettled).toBe(false);
    finishStop();
    await boot;

    expect(events.some((line) => line.includes('"event":"startup"'))).toBe(false);
    expect(events.at(-1)).toContain('"event":"shutdown"');
    expect(proc.exitCode).toBe(0);
  });

  it.each(['SIGINT', 'SIGTERM', 'message'] as const)(
    'awaits cleanup once for the %s shutdown path',
    async (path) => {
      const proc = new EventEmitter() as unknown as NodeJS.Process;
      const events: string[] = [];
      let stops = 0;
      await runProcessShell({
        service: 'api',
        proc,
        stdout: { write: (chunk) => events.push(chunk) },
        onStop: async () => {
          await Promise.resolve();
          stops += 1;
        },
      });
      proc.emit(path, path === 'message' ? 'shutdown' : undefined);
      proc.emit(path, path === 'message' ? 'shutdown' : undefined);
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(stops).toBe(1);
      expect(events.at(-1)).toContain('"event":"shutdown"');
      expect(proc.exitCode).toBe(0);
    },
  );

  it('preserves a fatal exit code while completing graceful cleanup', async () => {
    const proc = new EventEmitter() as unknown as NodeJS.Process;
    proc.exitCode = 1;
    const events: string[] = [];
    await runProcessShell({
      service: 'coordinator',
      proc,
      stdout: { write: (chunk) => events.push(chunk) },
      onStop: async () => Promise.resolve(),
    });

    proc.emit('SIGTERM');
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(events.at(-1)).toContain('"event":"shutdown"');
    expect(proc.exitCode).toBe(1);
  });

  it('installs the SIGINT handler before announcing startup', async () => {
    const proc = new EventEmitter() as unknown as NodeJS.Process;
    const events: string[] = [];
    const stdout = {
      write(chunk: string) {
        events.push(chunk);
        if (chunk.includes('"event":"startup"')) {
          proc.emit('SIGINT');
        }
      },
    };

    runProcessShell({ service: 'api', proc, stdout });
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(events.map((line) => JSON.parse(line))).toEqual([
      { event: 'startup', service: 'api', state: 'running', serving: false },
      { event: 'shutdown', service: 'api', state: 'stopped', serving: false },
    ]);
    expect(proc.exitCode).toBe(0);
  });

  it('cleans up handlers and exits unsuccessfully when shutdown rejects', async () => {
    const proc = new EventEmitter() as unknown as NodeJS.Process;
    const events: string[] = [];
    runProcessShell({
      service: 'coordinator',
      proc,
      stdout: { write: (chunk) => events.push(chunk) },
      onStop: () => Promise.reject(new Error('stop failed')),
    });

    proc.emit('SIGINT');
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(events.at(-1)).toContain('"event":"shutdown"');
    expect(proc.listenerCount('SIGINT')).toBe(0);
    expect(proc.listenerCount('SIGTERM')).toBe(0);
    expect(proc.listenerCount('message')).toBe(0);
    expect(proc.exitCode).toBe(1);
  });

  it('documents pnpm verify as the first-run command', async () => {
    const readme = await readFile(join(repoRoot, 'README.md'), 'utf8');
    const pkg = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.verify).toBe('node scripts/verify-pristine.mjs');
    expect(readme).toMatch(/pnpm verify/);
    expect(readme).toMatch(/operational HTTP probes/);
    expect(readme).toMatch(/AGENTDB_API_PROBE_PORT/);
    expect(readme).not.toMatch(/Slice A is ready/i);
  });

  for (const shell of factories) {
    it(`${shell.name} package is a reusable factory, not an executable composition root`, async () => {
      const child = spawnShell(shell.entry);
      const pid = child.pid;
      expect(pid).toBeDefined();
      tracked.add(pid!);
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (chunk) => {
        stdout += chunk;
      });
      child.stderr?.on('data', (chunk) => {
        stderr += chunk;
      });

      const exited = waitExit(child, SHUTDOWN_TIMEOUT_MS);
      expect(await exited).toBe(0);
      expect(pidAlive(pid!)).toBe(false);
      tracked.delete(pid!);
      expect(stdout).not.toContain('"event":"startup"');
      expect(stderr).toBe('');
      expect(stdout).not.toMatch(SECRET_RE);
      expect(stderr).not.toMatch(SECRET_RE);
    }, 30_000);
  }

  for (const shell of processEntries) {
    it(`${shell.name} process entry fails closed without credentials and does not report startup`, async () => {
      const child = spawnShell(shell.entry);
      const pid = child.pid;
      expect(pid).toBeDefined();
      tracked.add(pid!);
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (chunk) => {
        stdout += chunk;
      });
      child.stderr?.on('data', (chunk) => {
        stderr += chunk;
      });

      const exited = waitExit(child, SHUTDOWN_TIMEOUT_MS);
      expect(await exited).toBe(1);
      expect(pidAlive(pid!)).toBe(false);
      tracked.delete(pid!);
      expect(stdout).not.toContain('"event":"startup"');
      expect(stderr).toContain(`${shell.name} startup failed`);
      expect(stdout).not.toMatch(SECRET_RE);
      expect(stderr).not.toMatch(SECRET_RE);
    }, 30_000);
  }

  it('fails when an intentional leaked child remains', () => {
    const leaked = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1 << 30)'], {
      stdio: 'ignore',
      shell: false,
      windowsHide: true,
    });
    expect(leaked.pid).toBeDefined();
    tracked.add(leaked.pid!);
    const before = new Set<number>();
    const after = new Set([leaked.pid!]);
    expect(leakedPids(before, after)).toEqual([leaked.pid]);
    killTree(leaked.pid!);
    tracked.delete(leaked.pid!);
    expect(pidAlive(leaked.pid!)).toBe(false);
  });

  it('killTree terminates a descendant process tree, not just the parent', async () => {
    // Parent spawns a grandchild that keeps running; both must die on killTree.
    const parent = spawn(
      process.execPath,
      [
        '-e',
        'const {spawn}=require("node:child_process");' +
          'const g=spawn(process.execPath,["-e","setInterval(()=>{},1<<30)"],{stdio:"ignore"});' +
          'console.log("grandchild="+g.pid);' +
          'setInterval(()=>{},1<<30);',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true },
    );
    const pid = parent.pid;
    expect(pid).toBeDefined();
    tracked.add(pid!);
    const grandchild = await new Promise<number>((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('no grandchild pid')), 10_000);
      parent.stdout?.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const m = buf.match(/grandchild=(\d+)/);
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      });
      parent.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    tracked.add(grandchild);
    expect(pidAlive(pid!)).toBe(true);
    expect(pidAlive(grandchild)).toBe(true);

    killTree(pid!);
    tracked.delete(pid!);
    tracked.delete(grandchild);
    expect(pidAlive(pid!)).toBe(false);
    expect(pidAlive(grandchild)).toBe(false);
  });
});
