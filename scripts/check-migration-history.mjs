import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  discoverCoreMigrations,
  parseMigrationFilename,
} from '../packages/db-core/dist/migration/discover.js';
import { checksumMigrationSql } from '../packages/db-core/dist/migration/normalize.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// Inspect Git objects only when comparing commits. Never substitute working files for missing history.
const git = (...args) =>
  execFileSync('git', ['--no-replace-objects', ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  });

class InvalidHistory extends Error {}

// The v2 schema re-baselines the history once: the twelve v2 files replace the v1
// chain and upgrades from it are not supported. migrations/HISTORY_EPOCH names the
// history a tree belongs to. A candidate may move from no epoch to REBASELINE_EPOCH
// exactly once (reported as migration_epoch_reset); any other epoch change fails, and
// inside one epoch every released migration is compared append-only as before.
const EPOCH_FILE = 'migrations/HISTORY_EPOCH';
const REBASELINE_EPOCH = 'v2';

function epochAt(commit) {
  const entry = git('ls-tree', commit, '--', EPOCH_FILE).toString().trim();
  if (entry === '') return null;
  return git('cat-file', 'blob', `${commit}:${EPOCH_FILE}`).toString().trim();
}

// Core migrations use UTC timestamps. Module streams keep their own zero-padded
// sequence (NNNNNN__slug.sql); each stream is compared only against itself.
function migrationVersion(stream, filename) {
  if (stream === 'migrations/core') return parseMigrationFilename(filename).version;
  const match = /^(\d{6})__[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/.exec(filename);
  if (!match) throw new InvalidHistory('migration_invalid_filename');
  return match[1];
}

function inventory(commit) {
  const streams = new Map();
  const tree = git('ls-tree', '-rz', commit, '--', 'migrations/core', 'modules');
  for (const entry of tree.toString().split('\0')) {
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const path = entry.slice(tab + 1);
    const match = /^(migrations\/core|modules\/[^/]+\/migrations)\/([^/]+)$/.exec(path);
    if (!match) continue;
    const [, stream, filename] = match;
    if (filename === 'README.md') continue;
    const [mode, type, blob] = entry.slice(0, tab).split(' ');
    if (type !== 'blob' || !mode.startsWith('100')) {
      throw new InvalidHistory('migration_invalid_file');
    }
    let version;
    try {
      version = migrationVersion(stream, filename);
    } catch {
      throw new InvalidHistory('migration_invalid_filename');
    }
    const slots = streams.get(stream) ?? new Map();
    if (slots.has(version)) throw new InvalidHistory('migration_duplicate');
    slots.set(version, { filename, blob });
    streams.set(stream, slots);
  }
  return streams;
}

const digest = (slot) => checksumMigrationSql(git('cat-file', 'blob', slot.blob));

/**
 * Set-based (version, sha256) history verification:
 * Every previously released (version, filename, sha256) must remain unchanged
 * in the candidate tree. Parallel branches may introduce earlier UTC timestamps
 * without triggering backfill rejections.
 */
function compare(released, candidate) {
  for (const [stream, prior] of released) {
    const current = candidate.get(stream);
    if (!current) throw new InvalidHistory('migration_removed');
    for (const [version, old] of prior) {
      const next = current.get(version);
      if (!next) throw new InvalidHistory('migration_removed');
      if (next.filename !== old.filename) throw new InvalidHistory('migration_reused');
      if (next.blob !== old.blob && digest(next) !== digest(old)) {
        throw new InvalidHistory('migration_changed');
      }
    }
  }
}

function checkWorkingTree() {
  try {
    const discovered = discoverCoreMigrations(repoRoot);
    if (discovered.length === 0) {
      return ['fail', 'migration_corpus_empty'];
    }
    return ['pass'];
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === 'DUPLICATE') return ['fail', 'migration_duplicate'];
    if (code === 'MALFORMED' || code === 'SEQUENCE') return ['fail', 'migration_invalid_filename'];
    return ['fail', 'migration_history_unavailable'];
  }
}

function check(base) {
  if (base === undefined) return checkWorkingTree();
  if (!base || /^0+$/.test(base)) return ['unknown', 'migration_base_missing'];
  if (!/^[0-9a-f]{40}$/.test(base)) return ['unknown', 'migration_base_invalid'];
  let released;
  try {
    if (git('cat-file', '-t', base).toString().trim() !== 'commit') {
      return ['unknown', 'migration_base_invalid'];
    }
    released = inventory(base);
    if (!released.has('migrations/core')) return ['unknown', 'migration_base_empty'];
  } catch (error) {
    if (error instanceof InvalidHistory) return ['unknown', 'migration_base_invalid'];
    // A shallow checkout can lack the event's base even when HEAD is present.
    return ['unknown', 'migration_base_unavailable'];
  }
  try {
    const head = git('rev-parse', 'HEAD').toString().trim();
    if (head === base) return ['unknown', 'migration_base_is_candidate'];
    const baseEpoch = epochAt(base);
    const headEpoch = epochAt(head);
    if (baseEpoch !== headEpoch) {
      if (baseEpoch !== null || headEpoch !== REBASELINE_EPOCH) {
        return ['fail', 'migration_epoch_changed'];
      }
      inventory(head);
      return ['pass', 'migration_epoch_reset'];
    }
    compare(released, inventory(head));
    return ['pass'];
  } catch (error) {
    if (error instanceof InvalidHistory) return ['fail', error.message];
    return ['unknown', 'migration_history_unavailable'];
  }
}

// CI checks source only. The caller supplies the installation and artifact
// bindings when available. Null bindings cannot certify an installation.
const [status, ...reasons] = check(process.argv[2]);
const result = {
  version: 2,
  check: 'migrations',
  target: process.env.MIGRATION_TARGET || null,
  candidate: process.env.MIGRATION_CANDIDATE || null,
  snapshot: process.env.MIGRATION_SNAPSHOT || null,
  status,
  reasons,
};
console.log(JSON.stringify(result));
process.exitCode = status === 'pass' ? 0 : status === 'fail' ? 1 : 2;
