import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { checksumMigrationSql } from './normalize.js';
import { MigrationInputError } from './errors.js';

export const MIGRATION_FILENAME =
  /^(?<version>\d{14})__(?<slug>[a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.sql$/;

export const CORE_MIGRATIONS_REL = 'migrations/core';

export type DiscoveredMigration = {
  version: string;
  slug: string;
  identity: string;
  filename: string;
  path: string;
  sha256: string;
  digest: string;
};

function assertValidUtcTimestamp(version: string, filename: string): void {
  const year = Number(version.slice(0, 4));
  const month = Number(version.slice(4, 6));
  const day = Number(version.slice(6, 8));
  const hour = Number(version.slice(8, 10));
  const minute = Number(version.slice(10, 12));
  const second = Number(version.slice(12, 14));
  if (
    year < 1970 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new MigrationInputError('SEQUENCE', `invalid migration UTC timestamp: ${filename}`, {
      identity: filename,
    });
  }
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second
  ) {
    throw new MigrationInputError('SEQUENCE', `invalid migration calendar date: ${filename}`, {
      identity: filename,
    });
  }
}

export function parseMigrationFilename(filename: string): {
  version: string;
  slug: string;
  identity: string;
} {
  const match = MIGRATION_FILENAME.exec(filename);
  if (!match?.groups) {
    throw new MigrationInputError('MALFORMED', `malformed migration filename: ${filename}`, {
      identity: filename,
    });
  }
  const version = match.groups.version;
  const slug = match.groups.slug;
  if (!version || !slug) {
    throw new MigrationInputError('MALFORMED', `malformed migration filename: ${filename}`, {
      identity: filename,
    });
  }
  assertValidUtcTimestamp(version, filename);
  return { version, slug, identity: `${version}__${slug}` };
}

export function discoverCoreMigrations(root: string): DiscoveredMigration[] {
  const originalDir = join(root, 'migrations', 'core');
  const normalizedRoot = root.replaceAll(sep === '/' ? '\\' : '/', sep);
  const dir = existsSync(originalDir) ? originalDir : join(normalizedRoot, 'migrations', 'core');
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name !== 'README.md' && !name.startsWith('.'));
  } catch (err) {
    if (err instanceof MigrationInputError) {
      throw err;
    }
    throw new MigrationInputError('CONFIG', `missing migrations/core under ${root}`, {
      identity: CORE_MIGRATIONS_REL,
    });
  }
  const files = names.filter((name) => {
    const st = statSync(join(dir, name));
    return st.isFile();
  });
  const seenVersion = new Map<string, string>();
  const seenName = new Set<string>();
  const discovered: DiscoveredMigration[] = [];
  for (const filename of files) {
    if (seenName.has(filename)) {
      throw new MigrationInputError('DUPLICATE', `duplicate migration filename: ${filename}`, {
        identity: filename,
      });
    }
    seenName.add(filename);
    const { version, slug, identity } = parseMigrationFilename(filename);
    const prior = seenVersion.get(version);
    if (prior) {
      throw new MigrationInputError('DUPLICATE', `duplicate migration version ${version}`, {
        identity: filename,
      });
    }
    seenVersion.set(version, filename);
    const path = join(dir, filename);
    const sha256 = checksumMigrationSql(readFileSync(path));
    discovered.push({
      version,
      slug,
      identity,
      filename,
      path,
      sha256,
      digest: sha256,
    });
  }
  discovered.sort(
    (a, b) => a.version.localeCompare(b.version) || a.filename.localeCompare(b.filename),
  );
  return discovered;
}

export function migrationBasename(path: string): string {
  return basename(path);
}
