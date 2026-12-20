#!/usr/bin/env node
// Pre-PR gate, ported from Board's scripts/pre_pr_check.py.
//
// Runs the same suites as the CI jobs (unit, contract, architecture and, when a
// Docker daemon is reachable, database-integration on PostgreSQL 17). On a full
// pass it records .git/pre-pr-pass.json keyed by the HEAD tree SHA. The
// .githooks/pre-push hook checks a complete receipt only on a direct push to main.
//
//   node scripts/pre-pr-check.mjs            run the gate and record a pass
//   node scripts/pre-pr-check.mjs --verify   exit 0 only if HEAD already passed
//   node scripts/pre-pr-check.mjs --postgres require the PostgreSQL 17 suite
//   node scripts/pre-pr-check.mjs --no-postgres skip it (CI still runs it)
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const args = new Set(process.argv.slice(2));
const root = git('rev-parse', '--show-toplevel');
const passFile = path.join(git('rev-parse', '--absolute-git-dir'), 'pre-pr-pass.json');

function git(...a) {
  return execFileSync('git', a, { encoding: 'utf8' }).trim();
}

function trackedClean() {
  return git('status', '--porcelain', '--untracked-files=no') === '';
}

function headTree() {
  return git('rev-parse', 'HEAD^{tree}');
}

function verify() {
  if (!existsSync(passFile)) return 'no pre-PR pass is recorded for this checkout';
  let rec;
  try {
    rec = JSON.parse(readFileSync(passFile, 'utf8'));
  } catch {
    return 'the recorded pre-PR pass is unreadable';
  }
  if (args.has('--postgres') && rec.postgres !== 'ran')
    return 'a direct push to main requires the full PostgreSQL suite';
  if (!trackedClean())
    return 'tracked files have uncommitted changes; commit them and rerun the gate';
  const tree = headTree();
  if (rec.tree !== tree) return `the recorded pass is for tree ${rec.tree}, HEAD is tree ${tree}`;
  return '';
}

if (args.has('--verify')) {
  const why = verify();
  if (why) {
    console.error(`[pre-pr] ${why}. Run: pnpm pre-pr`);
    process.exit(1);
  }
  console.log(`[pre-pr] HEAD tree ${headTree()} passed the pre-PR gate.`);
  process.exit(0);
}

function dockerUp() {
  return spawnSync('docker', ['info'], { stdio: 'ignore', shell: false }).status === 0;
}

const withPostgres = args.has('--postgres') || (!args.has('--no-postgres') && dockerUp());
if (args.has('--postgres') && !dockerUp()) {
  console.error('[pre-pr] --postgres was given but no Docker daemon is reachable.');
  process.exit(1);
}

const steps = [
  'check:lockfile',
  'check:versions',
  'format:check',
  'lint',
  'check:spec-provenance',
  'check:scope',
  'check:antisuppression',
  'typecheck',
  'test:unit',
  'check:roles',
  'test:contract',
  'test:architecture',
];
if (withPostgres) steps.push('test:postgres');

const startTree = headTree();
const ran = [];
for (const step of steps) {
  console.log(`\n[pre-pr] pnpm ${step}`);
  const r = spawnSync('pnpm', [step], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) {
    console.error(`\n[pre-pr] FAILED: pnpm ${step}. Fix it and rerun: pnpm pre-pr`);
    process.exit(1);
  }
  ran.push(step);
}

if (!trackedClean() || headTree() !== startTree) {
  console.error('[pre-pr] the suites changed tracked files or HEAD moved; commit and rerun.');
  process.exit(1);
}

writeFileSync(
  passFile,
  JSON.stringify(
    {
      tree: startTree,
      head: git('rev-parse', 'HEAD'),
      steps: ran,
      postgres: withPostgres
        ? 'ran'
        : 'skipped: no Docker daemon (CI database-integration still runs it)',
      at: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `\n[pre-pr] PASS for tree ${startTree}${withPostgres ? '' : ' (PostgreSQL suite skipped: no Docker)'}.`,
);
