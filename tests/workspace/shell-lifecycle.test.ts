import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('service process shells', () => {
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

      requestStop(child, pid!);
      const shutdown = await waitForLine(child, /"event":"shutdown"/, 10_000);
      expect(JSON.parse(shutdown)).toMatchObject({
        event: 'shutdown',
        service: shell.name,
        state: 'stopped',
        serving: false,
      });
      const code = await waitExit(child, 10_000);
      expect(code).toBe(0);
      expect(pidAlive(pid!)).toBe(false);
      expect(stdout).not.toMatch(SECRET_RE);
      expect(stderr).not.toMatch(SECRET_RE);
    }, 30_000);
  }
});
