import type { Dirent } from 'node:fs';
import { lstat, readdir, rmdir, unlink } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { ArtifactStoreError } from './errors.js';

/** Lowercase canonical UUID, the form Postgres renders `uuid::text` in artifact handles. */
const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Rejects anything that is not a lowercase canonical UUID before storage is touched. */
export function assertTenantId(tenantId: unknown): asserts tenantId is string {
  if (typeof tenantId !== 'string' || !CANONICAL_UUID.test(tenantId)) {
    throw new ArtifactStoreError('invalid_config', 'tenant id must be a lowercase canonical UUID');
  }
}

/** Object-key prefix holding every artifact body of one tenant; always ends with '/'. */
export function tenantKeyPrefix(tenantId: string): string {
  assertTenantId(tenantId);
  return `t/${tenantId}/`;
}

function errnoCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

function unavailable(error: unknown, fallback: string): ArtifactStoreError {
  if (error instanceof ArtifactStoreError) return error;
  const code = errnoCode(error);
  return new ArtifactStoreError('unavailable', code ? `${fallback} (${code})` : fallback);
}

async function unlinkIfPresent(path: string): Promise<boolean> {
  try {
    await unlink(path);
    return true;
  } catch (error) {
    if (errnoCode(error) === 'ENOENT') return false;
    throw error;
  }
}

/** Count regular files without following links, optionally removing the tree. */
async function visitTree(dir: string, remove: boolean): Promise<number> {
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (errnoCode(error) === 'ENOENT') return 0;
    throw error;
  }
  let removed = 0;
  for (const entry of entries) {
    const path = join(dir, entry.name);
    // Dirent types come from lstat semantics: a symlink is never reported as a directory.
    if (entry.isDirectory()) {
      removed += await visitTree(path, remove);
    } else if ((!remove || (await unlinkIfPresent(path))) && entry.isFile()) {
      removed += 1;
    }
  }
  if (!remove) return removed;
  try {
    await rmdir(dir);
  } catch (error) {
    if (errnoCode(error) !== 'ENOENT') throw error;
  }
  return removed;
}

/**
 * Filesystem implementation of ArtifactStoreBackend.deleteTenantPrefix: removes
 * `<root>/t/<tenantId>/` recursively and returns the number of regular files removed.
 * Symlinks are unlinked, never followed. A symlinked `<root>/t` is refused because
 * removing it would affect other tenants. Missing directory returns { deleted: 0 }.
 */
export async function deleteLocalTenantPrefix(
  root: string,
  tenantId: string,
  remove = true,
): Promise<{ deleted: number }> {
  assertTenantId(tenantId);
  const resolvedRoot = resolve(root);
  const tenantsDir = join(resolvedRoot, 't');
  const tenantDir = join(tenantsDir, tenantId);
  const rel = relative(resolvedRoot, tenantDir);
  if (rel !== `t${sep}${tenantId}` || isAbsolute(rel)) {
    throw new ArtifactStoreError('invalid_config', 'tenant directory escapes artifact root');
  }
  try {
    try {
      const tenants = await lstat(tenantsDir);
      if (tenants.isSymbolicLink() || !tenants.isDirectory()) {
        throw new ArtifactStoreError(
          'unavailable',
          'artifact tenant directory is not a real directory; refusing tenant delete',
        );
      }
    } catch (error) {
      if (errnoCode(error) === 'ENOENT') return { deleted: 0 };
      throw error;
    }
    let stats;
    try {
      stats = await lstat(tenantDir);
    } catch (error) {
      if (errnoCode(error) === 'ENOENT') return { deleted: 0 };
      throw error;
    }
    if (stats.isDirectory()) return { deleted: await visitTree(tenantDir, remove) };
    // Symlink (to anything) or stray non-directory entry: remove the entry itself only.
    const removed = !remove || (await unlinkIfPresent(tenantDir));
    return { deleted: removed && stats.isFile() ? 1 : 0 };
  } catch (error) {
    throw unavailable(error, 'tenant artifact delete failed');
  }
}
