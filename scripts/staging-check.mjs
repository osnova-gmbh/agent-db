#!/usr/bin/env node
// Run from the repository root, against the committed candidate tree.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVitest } from 'vitest/node';

const workspaceTest =
  /^tests\/workspace\/.+\.(unit|meta|static|contract|arch|postgres|object-store|stack)\.test\.ts$/;
const executable = /\.[cm]?[jt]sx?$/;
// The deployment index re-exports these modules alongside unrelated storage and stack
// entry points. Cover their actual consumers explicitly, even for mixed diffs.
const deploymentModule =
  /^packages\/deployment\/src\/modules\/(?:install|initialize|registry|session)\.ts$/;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const run = (bin, ...args) => execFileSync(bin, args, { stdio: 'inherit' });
const node = (bin, ...args) => run(process.execPath, 'node_modules/' + bin, ...args);

const CORE_FUNCTIONS_TEST = 'tests/workspace/core-functions.contract.test.ts';

export function explicitTests(paths) {
  const tests = new Set(paths.filter((p) => workspaceTest.test(p) && existsSync(p)));
  const add = (...names) =>
    names.forEach((name) => tests.add('tests/workspace/' + name + '.test.ts'));
  for (const path of paths) {
    // These surfaces are read as files, invoked as subprocesses or loaded from built JS.
    if (
      /^(\.github\/workflows\/|\.githooks\/|\.claude\/settings|scripts\/(hooks\/|pre-pr-check|staging-check)|vitest\.config|package\.json$)/.test(
        path,
      )
    )
      add(
        'ci/staging.unit',
        'ci-suite-wiring.meta',
        'toolchain-versions.contract',
        'lockfile.contract',
      );
    if (/^migrations\/core\//.test(path))
      add('migration-input.contract', 'migration-runner.postgres');
    // The inventory reads definitions from migrations/core and calls from
    // packages/*/src and services; any of them can leave it stale.
    if (
      /^(migrations\/core\/|packages\/[^/]+\/src\/|services\/)|^scripts\/core-function-inventory\.mjs$|^docs\/db\/core-function-inventory\.txt$/.test(
        path,
      )
    )
      add('core-functions.contract');
    if (/^packages\/deployment\/src\/modules\/|\/local-test-admin\.ts$|^modules\//.test(path))
      add('approved-module.postgres');
    if (deploymentModule.test(path))
      add('installation-control.postgres', 'module-contract.unit', 'module-maintenance.unit');
    if (/^scripts\/repair-tenant-module-ownership\.sql$/.test(path)) add('module-control.postgres');
    if (/^tests\/integration\/.*\.runtime\.test\.ts$/.test(path))
      add('publication.contract', 'publication-repairs.unit');
    if (path.startsWith('deploy/')) add('deploy-modules.static');
    if (
      /\.bicep(param)?$/i.test(path) ||
      /^(?:deploy|infra|\.github\/workflows)\//.test(path) ||
      path === 'scripts/check-scope.mjs'
    )
      add('ci/infrastructure.static');
    if (
      ['infra/compose/pq.yaml', 'infra/compose/standalone.yaml', 'scripts/agentdb.mjs'].includes(
        path,
      )
    )
      add('agentdb-launcher.unit', 'pq-postgres.unit');
    if (/^infra\/(postgres|compose)\//.test(path)) add('compose-foundation.postgres');
    if (/^pnpm-(lock|workspace)\.yaml$/.test(path)) add('lockfile.contract');
  }
  return tests;
}

async function relatedTests(paths) {
  const sources = paths.filter(
    (p) => executable.test(p) && !p.endsWith('.test.ts') && !deploymentModule.test(p),
  );
  if (!sources.length) return [];
  const related = sources.flatMap((p) => [p, p.replace('/src/', '/dist/').replace(/\.ts$/, '.js')]);
  const ctx = await createVitest('test', {
    related,
    watch: false,
    run: true,
    forceRerunTriggers: [],
  });
  try {
    const specs = await ctx.getRelevantTestSpecifications();
    return specs.map((spec) => relative(process.cwd(), spec.moduleId).split(sep).join('/'));
  } finally {
    await ctx.close();
  }
}

export function selection(paths, related) {
  const tests = new Set([...explicitTests(paths), ...related]);
  // The inventory check runs for every database change; it is no focused regression.
  const focused = [...tests].filter((p) => p !== CORE_FUNCTIONS_TEST);
  if (
    !focused.length &&
    paths.some((p) => /^(packages|services)\/.+\/src\//.test(p) && executable.test(p))
  )
    throw new Error(
      'No affected test found for product code. Include a focused regression in this PR.',
    );
  return [...tests].sort();
}

export async function selectTests(paths) {
  return selection(paths, await relatedTests(paths));
}

function checkFiles(base, paths) {
  run('git', 'diff', '--check', base, 'HEAD');
  const files = paths.filter((p) => existsSync(p)).map((p) => './' + p);
  if (files.length) node('prettier/bin/prettier.cjs', '--check', '--ignore-unknown', ...files);
  const scripts = files.filter((p) => executable.test(p));
  if (scripts.length) node('eslint/bin/eslint.js', '--no-warn-ignored', ...scripts);
}

// Light mode (--light, or STAGING_LIGHT=1) is the hosted staging gate: it keeps the
// changed-file rules but runs only unit, contract and architecture style tests. Anything
// that needs PostgreSQL, an object store, the stack or a packaged runtime runs on main.
const heavyTest = /\.(postgres|object-store|stack|runtime|cross-repo)\.test\.ts$/;
const light = process.argv.includes('--light') || process.env.STAGING_LIGHT === '1';

async function main() {
  const base =
    process.argv.slice(2).find((a) => !a.startsWith('--')) ??
    git('merge-base', 'origin/staging', 'HEAD');
  if (!/^[\da-f]{40}$/.test(base)) throw new Error('Expected the immutable staging base SHA.');
  const paths = git('diff', '--no-renames', '--name-only', '-z', base, 'HEAD')
    .split('\0')
    .filter(Boolean);
  console.log('[staging] Compared with', base, paths);
  checkFiles(base, paths);
  if (paths.some((p) => /^clients\/python-canonical(?:-tests)?\//.test(p))) {
    run('python', '-m', 'venv', '.venv-canonical');
    const python =
      process.platform === 'win32'
        ? '.venv-canonical/Scripts/python.exe'
        : '.venv-canonical/bin/python';
    run(python, '-m', 'pip', 'install', './clients/python-canonical');
    run(python, '-m', 'unittest', 'discover', '-s', 'clients/python-canonical-tests');
  }
  if (!paths.some((p) => executable.test(p)) && !explicitTests(paths).size) {
    console.log('[staging] File checks only. No applicable workspace test.');
    return;
  }
  node('typescript/bin/tsc', '-b');
  const selected = await selectTests(paths);
  const tests = light ? selected.filter((p) => !heavyTest.test(p)) : selected;
  console.log('[staging] Selected workspace tests', tests);
  if (light && tests.length < selected.length)
    console.log(
      '[staging] Light mode: left to the main gate',
      selected.filter((p) => heavyTest.test(p)),
    );
  if (paths.some((p) => /\.(runtime|cross-repo)\.test\.ts$/.test(p)))
    console.log(
      '[staging] Packaged cross-repository qualification runs in the consumer repository.',
    );
  if (!tests.length) return;
  if (
    process.env.GITHUB_ACTIONS === 'true' &&
    tests.some((p) => /\.(postgres|stack)\.test\.ts$/.test(p))
  ) {
    // As in ci.yml database-integration: keep client sockets' ephemeral source ports
    // off the fixture block, or a connection can take a port a fixture is about to bind.
    const reserved = execFileSync('sysctl', ['-n', 'net.ipv4.ip_local_reserved_ports'], {
      encoding: 'utf8',
    }).trim();
    run(
      'sudo',
      'sysctl',
      '-w',
      `net.ipv4.ip_local_reserved_ports=${reserved ? reserved + ',' : ''}55432-55799`,
    );
    run('docker', 'build', '-t', 'agentdb-postgres:17', 'infra/postgres');
  }
  if (
    process.env.GITHUB_ACTIONS === 'true' &&
    tests.some((p) => p.endsWith('/artifact-store-filesystem.object-store.test.ts'))
  ) {
    const mount = '/mnt/agentdb-small-fs';
    run('sudo', 'mkdir', '-p', mount);
    run('sudo', 'mount', '-t', 'tmpfs', '-o', 'size=2m,mode=1777', 'tmpfs', mount);
    process.env.AGENTDB_TEST_SMALL_FS_ROOT = mount;
  }
  node('vitest/vitest.mjs', 'run', ...tests);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
