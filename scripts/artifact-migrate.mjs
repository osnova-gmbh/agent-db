#!/usr/bin/env node
// Copies every artifact between the filesystem and S3-compatible backends with the
// handles unchanged. See docs/operations.md#artifact-store-migration.
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  assertFilesystemArtifactRoot,
  configuredObjectStoreFromEnv,
  createFilesystemArtifactStore,
  createS3ArtifactStore,
} from '../packages/artifact-store/dist/index.js';

const BACKENDS = ['filesystem', 's3'];
const MISMATCH_CODES = new Set(['hash_mismatch', 'size_mismatch']);

export const USAGE = `Usage: node scripts/artifact-migrate.mjs --from <filesystem|s3> --to <filesystem|s3> [options]

  --root <path>             filesystem root for the filesystem side (default AGENTDB_ARTIFACT_ROOT)
  --from-root <path>        filesystem source root (filesystem to filesystem only)
  --to-root <path>          filesystem target root (filesystem to filesystem only)
  --prefix <prefix>         only artifacts whose handle starts with prefix
  --verify-only             compare source and target without copying
  --overwrite-mismatched    replace target objects whose content differs from the source
  --max-artifact-bytes <n>  largest artifact accepted (default 104857600)
  --log-objects             print one JSON line per artifact to stderr

S3 settings come from AGENTDB_OBJECT_STORE_ENDPOINT, _BUCKET, _REGION, _ACCESS_KEY,
_SECRET_KEY and _PATH_STYLE. The source is never modified. Prints one JSON summary line
and exits 1 when any artifact failed, conflicted or (with --verify-only) is missing.`;

class UsageError extends Error {}

function errorCode(error) {
  if (error && typeof error === 'object' && typeof error.code === 'string') return error.code;
  return 'unavailable';
}

/** Store errors carry sanitized messages; anything else is reported by name only. */
function errorSummary(error) {
  if (error && typeof error === 'object' && error.name === 'ArtifactStoreError') {
    return { code: errorCode(error), message: String(error.message).slice(0, 240) };
  }
  const name = error && typeof error === 'object' && error.name ? String(error.name) : 'Error';
  return { code: 'unavailable', message: name.slice(0, 80) };
}

async function digestOf(body) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of body) {
    hash.update(chunk);
    size += chunk.byteLength;
  }
  return { sha256: hash.digest('hex'), size };
}

/** Reads a source artifact and checks it against the listed size and any recorded digest. */
async function sourceDigest(source, entry) {
  const recorded = await source.head(entry.handle);
  const digest = await digestOf(await source.get(entry.handle));
  if (digest.size !== entry.size || digest.size !== recorded.size) {
    return { digest, problem: 'source size does not match the stored size' };
  }
  if (recorded.sha256 !== undefined && recorded.sha256 !== digest.sha256) {
    return { digest, problem: 'source content does not match its recorded SHA-256' };
  }
  return { digest };
}

/** Returns 'match', 'missing' or 'mismatch' for the target copy of an artifact. */
async function targetState(target, handle, digest) {
  try {
    await target.head(handle);
  } catch (error) {
    if (errorCode(error) === 'not_found') return 'missing';
    throw error;
  }
  try {
    await target.verify(handle, digest);
    return 'match';
  } catch (error) {
    if (MISMATCH_CODES.has(errorCode(error))) return 'mismatch';
    throw error;
  }
}

/**
 * Copies or compares every source artifact. Objects already present at the target
 * with the same size and SHA-256 are skipped, so an interrupted run can be repeated.
 * The target writes are atomic: the filesystem backend renames a synced temporary
 * file into place and S3 commits a single PUT, so no partial object becomes visible.
 */
export async function migrateArtifacts(options) {
  const {
    source,
    target,
    prefix = '',
    verifyOnly = false,
    overwriteMismatched = false,
    onObject = () => undefined,
  } = options;
  const counts = {
    mode: verifyOnly ? 'verify-only' : 'copy',
    total: 0,
    copied: 0,
    skipped: 0,
    failed: 0,
    conflicts: 0,
    missing: 0,
    bytes: 0,
  };
  for await (const entry of source.list(prefix)) {
    counts.total += 1;
    const handle = entry.handle;
    const report = (result, extra = {}) => onObject({ handle, result, ...extra });
    let digest;
    try {
      const checked = await sourceDigest(source, entry);
      digest = checked.digest;
      if (checked.problem) {
        counts.failed += 1;
        report('failed', { code: 'source_mismatch', message: checked.problem });
        continue;
      }
    } catch (error) {
      counts.failed += 1;
      report('failed', errorSummary(error));
      continue;
    }
    try {
      const state = await targetState(target, handle, digest);
      if (state === 'match') {
        counts.skipped += 1;
        report('skipped', { size: digest.size });
        continue;
      }
      if (verifyOnly) {
        if (state === 'missing') counts.missing += 1;
        else counts.conflicts += 1;
        report(state === 'missing' ? 'missing' : 'conflict', { size: digest.size });
        continue;
      }
      if (state === 'mismatch' && !overwriteMismatched) {
        counts.conflicts += 1;
        report('conflict', { message: 'target content differs from the source' });
        continue;
      }
      // The source stream is checked against the digest again while it is copied;
      // a body that changed since it was hashed fails before its last chunk.
      await target.writeStream(handle, await source.get(handle, digest), digest);
      await target.verify(handle, digest);
      counts.copied += 1;
      counts.bytes += digest.size;
      report('copied', { size: digest.size });
    } catch (error) {
      counts.failed += 1;
      report('failed', errorSummary(error));
    }
  }
  return counts;
}

export function migrationSucceeded(counts) {
  return counts.failed === 0 && counts.conflicts === 0 && counts.missing === 0;
}

function parseCli(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      strict: true,
      options: {
        from: { type: 'string' },
        to: { type: 'string' },
        root: { type: 'string' },
        'from-root': { type: 'string' },
        'to-root': { type: 'string' },
        prefix: { type: 'string' },
        'verify-only': { type: 'boolean' },
        'overwrite-mismatched': { type: 'boolean' },
        'max-artifact-bytes': { type: 'string' },
        'log-objects': { type: 'boolean' },
        help: { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : 'invalid arguments');
  }
  return parsed.values;
}

function requireBackend(value, flag) {
  if (!BACKENDS.includes(value ?? '')) {
    throw new UsageError(`${flag} must be filesystem or s3`);
  }
  return value;
}

function requireRoot(value, flag) {
  const root = value?.trim();
  if (!root) throw new UsageError(`${flag} is required for the filesystem side`);
  if (!isAbsolute(root)) throw new UsageError(`${flag} must be an absolute path`);
  return resolve(root);
}

function maxArtifactBytes(raw) {
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new UsageError('--max-artifact-bytes must be a non-negative integer');
  }
  return value;
}

/** Builds source and target stores from flags and AGENTDB_* settings. */
export async function storesFromCli(values, env = process.env) {
  const from = requireBackend(values.from, '--from');
  const to = requireBackend(values.to, '--to');
  if (from === 's3' && to === 's3') {
    throw new UsageError('S3 to S3 is not supported; both sides would use the same settings');
  }
  const maxBytes = maxArtifactBytes(values['max-artifact-bytes']);
  const fsOptions = maxBytes === undefined ? {} : { maxArtifactBytes: maxBytes };
  let sourceRoot;
  let targetRoot;
  if (from === 'filesystem' && to === 'filesystem') {
    sourceRoot = requireRoot(values['from-root'], '--from-root');
    targetRoot = requireRoot(values['to-root'], '--to-root');
    if (sourceRoot === targetRoot) throw new UsageError('source and target roots are the same');
  } else if (from === 'filesystem') {
    sourceRoot = requireRoot(
      values['from-root'] ?? values.root ?? env.AGENTDB_ARTIFACT_ROOT,
      '--root',
    );
  } else {
    targetRoot = requireRoot(
      values['to-root'] ?? values.root ?? env.AGENTDB_ARTIFACT_ROOT,
      '--root',
    );
  }
  const s3 = () => {
    const config = configuredObjectStoreFromEnv(env);
    return createS3ArtifactStore(
      maxBytes === undefined ? config : { ...config, maxArtifactBytes: maxBytes },
    );
  };
  let source;
  if (sourceRoot) {
    await assertFilesystemArtifactRoot(sourceRoot);
    source = createFilesystemArtifactStore(sourceRoot, fsOptions);
  } else {
    source = s3();
  }
  let target;
  if (targetRoot) {
    if (!values['verify-only']) await mkdir(targetRoot, { recursive: true, mode: 0o700 });
    if (!values['verify-only']) await assertFilesystemArtifactRoot(targetRoot);
    target = createFilesystemArtifactStore(targetRoot, fsOptions);
  } else {
    target = s3();
  }
  return { source, target, from, to };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  let values;
  try {
    values = parseCli(argv);
    if (values.help) {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : 'invalid arguments'}\n`);
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  let stores;
  try {
    stores = await storesFromCli(values, env);
  } catch (error) {
    const summary =
      error instanceof UsageError ? { code: 'usage', message: error.message } : errorSummary(error);
    process.stderr.write(`${JSON.stringify({ result: 'error', ...summary })}\n`);
    return 2;
  }
  const logObjects = Boolean(values['log-objects']);
  try {
    const counts = await migrateArtifacts({
      source: stores.source,
      target: stores.target,
      prefix: values.prefix ?? '',
      verifyOnly: Boolean(values['verify-only']),
      overwriteMismatched: Boolean(values['overwrite-mismatched']),
      onObject: (event) => {
        const notable = event.result !== 'copied' && event.result !== 'skipped';
        if (logObjects || notable) process.stderr.write(`${JSON.stringify(event)}\n`);
      },
    });
    process.stdout.write(`${JSON.stringify({ from: stores.from, to: stores.to, ...counts })}\n`);
    return migrationSucceeded(counts) ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ result: 'error', ...errorSummary(error) })}\n`);
    return 1;
  } finally {
    await stores.source.close?.();
    await stores.target.close?.();
  }
}

const invokedDirectly =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (invokedDirectly) {
  process.exitCode = await main();
}
