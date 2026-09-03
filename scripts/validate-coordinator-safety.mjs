import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const GATES = [
  'intent-before-dispatch',
  'unregistered-provider',
  'recovery-freeze',
  'duplicate-dispatch-convergence',
];

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function emit(gate, status, detail = undefined) {
  process.stdout.write(`${JSON.stringify({ gate, status, detail })}\n`);
}

async function runVitest(pattern) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
      ['exec', 'vitest', 'run', '--project', 'postgres', pattern],
      { cwd: repoRoot, env: process.env, shell: false, windowsHide: true },
    );
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
  });
}

async function main() {
  const checks = {
    'intent-before-dispatch': () =>
      runVitest('tests/workspace/coordinator-safety.postgres.test.ts').then(({ code, output }) => {
        if (code !== 0) throw new Error(output || 'gate f vitest failed');
        if (!output.includes('committed intent exists before provider dispatch')) {
          throw new Error('missing intent-before-dispatch proof');
        }
      }),
    'unregistered-provider': () =>
      runVitest('tests/workspace/coordinator-safety.postgres.test.ts').then(({ code, output }) => {
        if (code !== 0) throw new Error(output || 'gate f vitest failed');
        if (!output.includes('unregistered provider fails closed')) {
          throw new Error('missing unregistered-provider proof');
        }
      }),
    'recovery-freeze': () =>
      runVitest('tests/workspace/coordinator-safety.postgres.test.ts').then(({ code, output }) => {
        if (code !== 0) throw new Error(output || 'gate f vitest failed');
        if (!output.includes('recovery freeze prevents coordinator dispatch')) {
          throw new Error('missing recovery-freeze proof');
        }
      }),
    'duplicate-dispatch-convergence': () =>
      runVitest('tests/workspace/coordinator-safety.postgres.test.ts').then(({ code, output }) => {
        if (code !== 0) throw new Error(output || 'gate f vitest failed');
        if (!output.includes('two coordinator dispatches converge')) {
          throw new Error('missing duplicate-dispatch proof');
        }
      }),
  };

  let failed = false;
  for (const gate of GATES) {
    try {
      await checks[gate]();
      emit(gate, 'PASS');
    } catch (error) {
      failed = true;
      emit(gate, 'FAIL', error instanceof Error ? error.message : String(error));
    }
  }
  process.exit(failed ? 1 : 0);
}

void main();
