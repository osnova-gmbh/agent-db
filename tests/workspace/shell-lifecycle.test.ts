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
  leakedComposeContainers,
  leakedPids,
  pidAlive,
  snapshotComposeContainers,
} from '../../scripts/process-guard.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const SECRET_RE = /password|postgres:\/\//i;

type ShellSpec = {
  name: 'api' | 'coordinator';
  entry: string;
};

const shells: ShellSpec[] = [
  { name: 'api', entry: join(repoRoot, 'services', 'api', 'dist', 'main.js') },
  { name: 'coordinator', entry: join(repoRoot, 'services', 'coordinator', 'dist', 'main.js') },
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

function waitForLine(
  child: ReturnType<typeof spawn>,
  match: RegExp,
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = '';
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
      buf += chunk.toString('utf8');
      const line = buf.split(/\r?\n/).find((item) => match.test(item));
      if (line) {
        cleanup();
        resolve(line);
      }
    };
    const onExit = (code: number | null) => {
      if (!match.test(buf)) {
        cleanup();
        reject(new Error(`process exited ${code} before matching ${match}: ${buf}`));
      }
    };
    child.stdout?.on('data', onData);
    child.once('error', (err) => {
      cleanup();
      reject(err);
    });
    child.once('exit', onExit);
  });
}

function requestStop(child: ReturnType<typeof spawn>, pid: number) {
  if (process.platform === 'win32') {
    child.send('shutdown');
    return;
  }
  process.kill(pid, 'SIGINT');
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
    expect(readme).toMatch(/non-serving process shells/);
    expect(readme).not.toMatch(/HTTP listener|readiness probe|connection pool|Slice A is ready/i);
  });

  for (const shell of shells) {
    it(`starts ${shell.name}, stays alive, and stops on SIGINT without leaking children`, async () => {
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

      const startup = await waitForLine(child, /"event":"startup"/, 10_000);
      expect(JSON.parse(startup)).toMatchObject({
        event: 'startup',
        service: shell.name,
        state: 'running',
        serving: false,
      });
      expect(pidAlive(pid!)).toBe(true);

      const shutdownLine = waitForLine(child, /"event":"shutdown"/, SHUTDOWN_TIMEOUT_MS);
      const exited = waitExit(child, SHUTDOWN_TIMEOUT_MS);
      requestStop(child, pid!);
      const shutdown = await shutdownLine;
      expect(JSON.parse(shutdown)).toMatchObject({
        event: 'shutdown',
        service: shell.name,
        state: 'stopped',
        serving: false,
      });
      const code = await exited;
      expect(code).toBe(0);
      expect(pidAlive(pid!)).toBe(false);
      tracked.delete(pid!);
      expect(stdout).not.toMatch(SECRET_RE);
      expect(stderr).not.toMatch(SECRET_RE);
    }, 30_000);

    it(`repeats ${shell.name} start/stop without leaking pids or compose containers`, async () => {
      const beforePids = new Set<number>();
      const beforeCompose = snapshotComposeContainers();
      const seenPids = new Set<number>();
      for (let i = 0; i < 2; i += 1) {
        const child = spawnShell(shell.entry);
        const pid = child.pid;
        expect(pid).toBeDefined();
        tracked.add(pid!);
        seenPids.add(pid!);
        await waitForLine(child, /"event":"startup"/, SHUTDOWN_TIMEOUT_MS);
        const shutdown = waitForLine(child, /"event":"shutdown"/, SHUTDOWN_TIMEOUT_MS);
        const exited = waitExit(child, SHUTDOWN_TIMEOUT_MS);
        requestStop(child, pid!);
        await shutdown;
        expect(await exited).toBe(0);
        expect(pidAlive(pid!)).toBe(false);
        tracked.delete(pid!);
      }
      // Every pid we spawned across all cycles must be gone; none may survive.
      expect(leakedPids(beforePids, seenPids)).toEqual([]);
      expect(leakedComposeContainers(beforeCompose, snapshotComposeContainers())).toEqual([]);
    }, 60_000);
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
