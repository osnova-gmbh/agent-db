import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Product verification runner. The shared gate manifest keeps every validation
// step enumerated, timed, and written to a redacted JSON report. `pnpm verify`
// preserves any pre-existing tracked/untracked state; `verify:pristine` also
// requires that the initial snapshot is clean. Child processes always use
// argument arrays and shell:false so Windows and POSIX execute the same gates.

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
    return { bin: process.execPath, args: [join(repoRoot, gate.script)] };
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

function runCaptured(bin, args, env, cwd = repoRoot, redactOutput = true) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(bin, args, {
      cwd,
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
        stderr: redactOutput ? redact(err.message) : err.message,
      });
    });
    child.on('close', (code) => {
      resolve({
        exit: code ?? 1,
        durationMs: Date.now() - started,
        stdout: redactOutput ? redact(stdout) : stdout,
        stderr: redactOutput ? redact(stderr) : stderr,
      });
    });
  });
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function requireSuccessfulGit(result, operation) {
  if (result.exit !== 0) {
    throw new Error(`git ${operation} failed: ${result.stderr || `exit ${result.exit}`}`);
  }
  return result.stdout;
}

export async function snapshotWorktree(root = repoRoot, env = process.env) {
  const [statusResult, unstagedResult, stagedResult, untrackedResult] = await Promise.all([
    runCaptured(
      'git',
      ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
      env,
      root,
      false,
    ),
    runCaptured('git', ['diff', '--binary', '--no-ext-diff', '--no-renames'], env, root, false),
    runCaptured(
      'git',
      ['diff', '--cached', '--binary', '--no-ext-diff', '--no-renames'],
      env,
      root,
      false,
    ),
    runCaptured('git', ['ls-files', '--others', '--exclude-standard', '-z'], env, root, false),
  ]);
  const untrackedPaths = requireSuccessfulGit(untrackedResult, 'ls-files')
    .split('\0')
    .filter(Boolean)
    .sort();
  const untracked = untrackedPaths.map((path) => {
    const absolute = join(root, path);
    const stat = lstatSync(absolute);
    const content = stat.isSymbolicLink()
      ? Buffer.from(`symlink\0${readlinkSync(absolute)}`)
      : stat.isFile()
        ? readFileSync(absolute)
        : Buffer.from(`other\0${stat.mode}\0${stat.size}`);
    return { path, sha256: sha256(content) };
  });
  return {
    status: requireSuccessfulGit(statusResult, 'status'),
    unstaged: requireSuccessfulGit(unstagedResult, 'diff'),
    staged: requireSuccessfulGit(stagedResult, 'diff --cached'),
    untracked,
  };
}

export function worktreeSnapshotsEqual(before, after) {
  return (
    before.status === after.status &&
    before.unstaged === after.unstaged &&
    before.staged === after.staged &&
    JSON.stringify(before.untracked) === JSON.stringify(after.untracked)
  );
}

export function assertInitiallyPristine(snapshot) {
  if (snapshot.status.length > 0) {
    throw new Error('verify:pristine requires an initially clean worktree');
  }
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
  const before = only ? undefined : await snapshotWorktree(repoRoot, options.env ?? process.env);
  if (before && options.requirePristine) {
    try {
      assertInitiallyPristine(before);
    } catch (error) {
      report.failedGate = 'initial-worktree';
      report.entries.push({
        id: 'initial-worktree',
        class: 'pristine',
        command: 'git',
        args: ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
        exit: 1,
        durationMs: 0,
        status: 'failed',
        skipped: false,
        docker: false,
        evidence: {
          stdoutTail: before.status.replaceAll('\0', '\n').slice(-4000),
          stderrTail: '',
        },
      });
      writeGateReport(report, options.reportPath);
      throw error;
    }
  }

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

  if (before) {
    const after = await snapshotWorktree(repoRoot, options.env ?? process.env);
    const changed = !worktreeSnapshotsEqual(before, after);
    report.entries.push({
      id: 'worktree-preserved',
      class: options.requirePristine ? 'pristine' : 'worktree',
      command: 'git',
      args: ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
      exit: changed ? 1 : 0,
      durationMs: 0,
      status: changed ? 'failed' : 'passed',
      skipped: false,
      docker: false,
      evidence: {
        stdoutTail: after.status.replaceAll('\0', '\n').slice(-4000),
        stderrTail: '',
      },
    });
    if (changed) {
      report.failedGate = 'worktree-preserved';
      writeGateReport(report, options.reportPath);
      throw new Error('validation changed the pre-existing tracked or untracked worktree state');
    }
  }

  const dest = writeGateReport(report, options.reportPath);
  if (!options.silent) {
    console.log(
      `${options.requirePristine ? 'pristine verification' : 'verification'} ok (${dest})`,
    );
  }
  return report;
}

export function runPristineVerification(options = {}) {
  return runGateVerification({ ...options, requirePristine: true });
}

export async function assertWorktreeClean(root = repoRoot) {
  assertInitiallyPristine(await snapshotWorktree(root));
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const onlyFlag = process.argv.indexOf('--gate');
  const only = onlyFlag >= 0 ? process.argv[onlyFlag + 1] : undefined;
  runGateVerification({ only, requirePristine: process.argv.includes('--pristine') }).catch(
    (err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exitCode = 1;
    },
  );
}
