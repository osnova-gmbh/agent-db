// Tests for scripts/check-migration-history.mjs. Requires `pnpm build` (the script
// imports packages/db-core/dist). Fixtures are throwaway git repositories; the
// script inspects Git objects of the current directory, so it runs with cwd set
// to the fixture.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-migration-history.mjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const A = '20260101000000__first.sql';
const B = '20260102000000__second.sql';
const C = '20260103000000__third.sql';

function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'migration-history-'));
  roots.push(dir);
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'user.name', 'test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  mkdirSync(join(dir, 'migrations/core'), { recursive: true });
  for (const [name, sql] of Object.entries(files)) write(dir, name, sql);
  return { dir, base: commit(dir, 'base') };
}

const write = (dir, name, sql) => writeFileSync(join(dir, 'migrations/core', name), sql);

function commit(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--allow-empty', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
}

function run(dir, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, MIGRATION_TARGET: '', MIGRATION_CANDIDATE: '', MIGRATION_SNAPSHOT: '' },
  });
  assert.equal(result.stderr, '', result.stderr);
  return { code: result.status, report: JSON.parse(result.stdout) };
}

function expect(result, code, status, reasons) {
  assert.equal(result.code, code, JSON.stringify(result.report));
  assert.equal(result.report.status, status);
  assert.deepEqual(result.report.reasons, reasons);
}

describe('base comparison', () => {
  test('a migration appended after the newest one passes', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n', [B]: 'select 2;\n' });
    write(dir, C, 'select 3;\n');
    commit(dir, 'append');
    expect(run(dir, base), 0, 'pass', []);
  });

  test('an unchanged history passes when the candidate differs only outside migrations', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    writeFileSync(join(dir, 'other.txt'), 'x');
    commit(dir, 'other');
    expect(run(dir, base), 0, 'pass', []);
  });

  test('a migration older than the newest is accepted (no backfill rule)', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n', [C]: 'select 3;\n' });
    write(dir, B, 'select 2;\n');
    commit(dir, 'insert between');
    expect(run(dir, base), 0, 'pass', []);
  });

  test('editing an existing migration fails', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n', [B]: 'select 2;\n' });
    write(dir, A, 'select 999;\n');
    commit(dir, 'edit');
    expect(run(dir, base), 1, 'fail', ['migration_changed']);
  });

  test('a line-ending-only change is not an edit (checksums are normalised)', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    write(dir, A, 'select 1;\r\n');
    commit(dir, 'crlf');
    expect(run(dir, base), 0, 'pass', []);
  });

  test('deleting a migration fails', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n', [B]: 'select 2;\n' });
    unlinkSync(join(dir, 'migrations/core', B));
    commit(dir, 'delete');
    expect(run(dir, base), 1, 'fail', ['migration_removed']);
  });

  test('renaming a migration slug fails (the version is removed or reused)', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    unlinkSync(join(dir, 'migrations/core', A));
    write(dir, '20260101000000__renamed.sql', 'select 1;\n');
    commit(dir, 'rename');
    expect(run(dir, base), 1, 'fail', ['migration_reused']);
  });

  test('a duplicate version in the candidate fails', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    write(dir, '20260101000000__other.sql', 'select 2;\n');
    commit(dir, 'duplicate');
    expect(run(dir, base), 1, 'fail', ['migration_duplicate']);
  });

  test('a malformed new filename fails', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    write(dir, '0002_legacy.sql', 'select 2;\n');
    commit(dir, 'bad name');
    expect(run(dir, base), 1, 'fail', ['migration_invalid_filename']);
  });
});

describe('module streams (sequence-numbered)', () => {
  const M1 = 'modules/demo/migrations/000001__init.sql';
  const put = (dir, rel, sql) => {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), sql);
  };

  test('appending a module migration passes; editing one fails', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    put(dir, M1, 'select 1;\n');
    const withModule = commit(dir, 'module');
    put(dir, 'modules/demo/migrations/000002__next.sql', 'select 2;\n');
    commit(dir, 'append');
    expect(run(dir, withModule), 0, 'pass', []);
    put(dir, M1, 'select 9;\n');
    commit(dir, 'edit');
    expect(run(dir, withModule), 1, 'fail', ['migration_changed']);
    assert.equal(run(dir, base).code, 0);
  });
});

describe('inconclusive inputs exit 2 instead of passing', () => {
  test('all-zero base', () => {
    const { dir } = fixture({ [A]: 'select 1;\n' });
    expect(run(dir, '0'.repeat(40)), 2, 'unknown', ['migration_base_missing']);
  });

  test('empty base', () => {
    const { dir } = fixture({ [A]: 'select 1;\n' });
    expect(run(dir, ''), 2, 'unknown', ['migration_base_missing']);
  });

  test('malformed base', () => {
    const { dir } = fixture({ [A]: 'select 1;\n' });
    expect(run(dir, 'main'), 2, 'unknown', ['migration_base_invalid']);
  });

  test('base missing from the clone (shallow checkout)', () => {
    const { dir } = fixture({ [A]: 'select 1;\n' });
    expect(run(dir, 'a'.repeat(40)), 2, 'unknown', ['migration_base_unavailable']);
  });

  test('base equal to HEAD', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    expect(run(dir, base), 2, 'unknown', ['migration_base_is_candidate']);
  });

  test('base without any core migrations', () => {
    const { dir, base } = fixture({});
    write(dir, A, 'select 1;\n');
    commit(dir, 'first');
    expect(run(dir, base), 2, 'unknown', ['migration_base_empty']);
  });
});

describe('one-time v2 re-baseline (migrations/HISTORY_EPOCH)', () => {
  const epoch = (dir, value) => writeFileSync(join(dir, 'migrations/HISTORY_EPOCH'), value);

  test('moving from no epoch to v2 may rewrite and delete migrations, and says so', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n', [B]: 'select 2;\n' });
    epoch(dir, 'v2\n');
    write(dir, A, 'select 999;\n');
    unlinkSync(join(dir, 'migrations/core', B));
    commit(dir, 'rebaseline');
    expect(run(dir, base), 0, 'pass', ['migration_epoch_reset']);
  });

  test('a re-baseline still rejects a malformed candidate tree', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    epoch(dir, 'v2\n');
    write(dir, 'not-a-migration.sql', 'select 1;\n');
    commit(dir, 'rebaseline with a bad file');
    expect(run(dir, base), 1, 'fail', ['migration_invalid_filename']);
  });

  test('moving to any other epoch fails', () => {
    const { dir, base } = fixture({ [A]: 'select 1;\n' });
    epoch(dir, 'v3\n');
    write(dir, A, 'select 999;\n');
    commit(dir, 'other epoch');
    expect(run(dir, base), 1, 'fail', ['migration_epoch_changed']);
  });

  test('inside the v2 epoch, editing a released migration fails again', () => {
    const { dir } = fixture({ [A]: 'select 1;\n' });
    epoch(dir, 'v2\n');
    const rebased = commit(dir, 'rebaseline');
    write(dir, A, 'select 999;\n');
    commit(dir, 'edit');
    expect(run(dir, rebased), 1, 'fail', ['migration_changed']);
  });

  test('removing or changing the epoch after it is set fails', () => {
    const { dir } = fixture({ [A]: 'select 1;\n' });
    epoch(dir, 'v2\n');
    const rebased = commit(dir, 'rebaseline');
    unlinkSync(join(dir, 'migrations/HISTORY_EPOCH'));
    commit(dir, 'drop epoch');
    expect(run(dir, rebased), 1, 'fail', ['migration_epoch_changed']);
  });
});

describe('working-tree mode (no base argument)', () => {
  test('the repository migration corpus is valid', () => {
    const result = run(repoRoot);
    expect(result, 0, 'pass', []);
  });
});
