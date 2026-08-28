import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Canonical Sprint 1 verification runner. `pnpm verify` and `pnpm verify:pristine`
// both execute this file. The old hardcoded PRISTINE_STEPS chain is now loaded
// from scripts/gate-manifest.json so every gate is enumerated, timed, and written
// to a redacted JSON report. spawn() always uses argument arrays and shell:false.
// Real Docker gates stay in the success path; mutations inject executable ports.

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const MANIFEST_PATH = join(repoRoot, 'scripts', 'gate-manifest.json');

const BINS = {
  prettier: join(repoRoot, 'node_modules', 'prettier', 'bin', 'prettier.cjs'),
  eslint: join(repoRoot, 'node_modules', 'eslint', 'bin', 'eslint.js'),
  tsc: join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
  vitest: join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
};

export function loadGateManifest() {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
}

export function resolveGate(gate) {
  if (gate.script) {
    return { bin: process.execPath, args: [join(repoRoot, gate.script), ...(gate.args ?? [])] };
  }
  const bin = BINS[gate.bin];
  if (!bin) {
    throw new Error(`unknown gate bin: ${gate.bin}`);
  }
  return { bin: process.execPath, args: [bin, ...gate.args] };
}

export const PRISTINE_STEPS = loadGateManifest().gates.map((gate) => ({
  name: gate.id,
  ...resolveGate(gate),
}));

function redact(text) {
  return String(text)
    .replace(/postgres:\/\/[^\s]+/gi, 'postgres://REDACTED')
    .replace(/(password|POSTGRES_PASSWORD|secret)=([^\s]+)/gi, '$1=REDACTED');
}

function runCaptured(bin, args, env) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(bin, args, {
      cwd: repoRoot,
      env,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (err) => {
      resolve({
        exit: 1,
        durationMs: Date.now() - started,
        stdout: '',
        stderr: redact(err.message),
      });
    });
    child.on('close', (code) => {
      resolve({
        exit: code ?? 1,
        durationMs: Date.now() - started,
        stdout: redact(stdout),
        stderr: redact(stderr),
      });
    });
  });
}

export function writeGateReport(report, reportPath) {
  const dest = reportPath ?? join(repoRoot, loadGateManifest().reportPath);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, `${JSON.stringify(report, null, 2)}\n`);
  return dest;
}

export async function runGate(gate, env = process.env) {
  const resolved = resolveGate(gate);
  const result = await runCaptured(resolved.bin, resolved.args, env);
  return {
    id: gate.id,
    class: gate.class,
    command: resolved.bin,
    args: resolved.args,
    exit: result.exit,
    durationMs: result.durationMs,
    status: result.exit === 0 ? 'passed' : 'failed',
    skipped: false,
    docker: Boolean(gate.docker),
    evidence: {
      stdoutTail: result.stdout.slice(-4000),
      stderrTail: result.stderr.slice(-4000),
    },
  };
}

export async function runGateVerification(options = {}) {
  const manifest = loadGateManifest();
  const only = options.only;
  const gates = only ? manifest.gates.filter((gate) => gate.id === only) : manifest.gates;
  const report = {
    version: manifest.version,
    startedAt: new Date().toISOString(),
    entries: [],
    failedGate: null,
  };

  for (const gate of gates) {
    const entry = await runGate(gate, options.env ?? process.env);
    report.entries.push(entry);
    if (entry.status === 'failed') {
      report.failedGate = gate.id;
      writeGateReport(report, options.reportPath);
      const diagnostics = [entry.evidence.stdoutTail, entry.evidence.stderrTail]
        .filter(Boolean)
        .join('\n');
      const err = new Error(
        [`gate ${gate.id} exited ${entry.exit}`, diagnostics].filter(Boolean).join('\n'),
      );
      err.report = report;
      throw err;
    }
  }

  if (!only) {
    const dirty = await runCaptured('git', ['status', '--porcelain'], options.env ?? process.env);
    const dirtyFailed = Boolean(dirty.stdout.trim()) || dirty.exit !== 0;
    report.entries.push({
      id: 'worktree-clean',
      class: 'pristine',
      command: 'git',
      args: ['status', '--porcelain'],
      exit: dirty.exit,
      durationMs: dirty.durationMs,
      status: dirtyFailed ? 'failed' : 'passed',
      skipped: false,
      docker: false,
      evidence: { stdoutTail: dirty.stdout, stderrTail: dirty.stderr },
    });
    if (dirtyFailed) {
      report.failedGate = 'worktree-clean';
      writeGateReport(report, options.reportPath);
      throw new Error(`verify left a dirty worktree:\n${dirty.stdout}`);
    }
  }

  const dest = writeGateReport(report, options.reportPath);
  if (!options.silent) {
    console.log(`pristine verification ok (${dest})`);
  }
  return report;
}

export const runPristineVerification = runGateVerification;

export async function assertWorktreeClean() {
  const dirty = await runCaptured('git', ['status', '--porcelain'], process.env);
  if (dirty.exit !== 0 || dirty.stdout.trim()) {
    throw new Error(`verify-pristine left a dirty worktree:\n${dirty.stdout}`);
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const onlyFlag = process.argv.indexOf('--gate');
  const only = onlyFlag >= 0 ? process.argv[onlyFlag + 1] : undefined;
  runGateVerification({ only }).catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
    process.exitCode = 1;
  });
}
