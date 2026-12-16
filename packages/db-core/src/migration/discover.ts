import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { checksumMigrationSql } from './normalize.js';
import { MigrationInputError } from './errors.js';

export const MIGRATION_FILENAME = /^(?<seq>\d{6})__(?<slug>[a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.sql$/;

export const CORE_MIGRATIONS_REL = 'migrations/core';

export type DiscoveredMigration = {
  identity: string;
  sequence: number;
  slug: string;
  filename: string;
  path: string;
  digest: string;
};

export function parseMigrationFilename(filename: string): { sequence: number; slug: string } {
  const match = MIGRATION_FILENAME.exec(filename);
  if (!match?.groups) {
    throw new MigrationInputError('MALFORMED', `malformed migration filename: ${filename}`, {
      identity: filename,
    });
  }
  const seq = match.groups.seq;
  const slug = match.groups.slug;
  if (!seq || !slug) {
    throw new MigrationInputError('MALFORMED', `malformed migration filename: ${filename}`, {
      identity: filename,
    });
  }
  if (seq === '000000') {
    throw new MigrationInputError('SEQUENCE', `migration sequence must be positive: ${filename}`, {
      identity: filename,
    });
  }
  return { sequence: Number(seq), slug };
}

export function discoverCoreMigrations(root: string): DiscoveredMigration[] {
  return discoverMigrations(root, 'core');
}

export function discoverMigrations(
  root: string,
  directory: 'core' | 'core-legacy-invoice',
): DiscoveredMigration[] {
  const originalDir = join(root, 'migrations', directory);
  const normalizedRoot = root.replaceAll(sep === '/' ? '\\' : '/', sep);
  const dir = existsSync(originalDir) ? originalDir : join(normalizedRoot, 'migrations', directory);
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name !== 'README.md' && !name.startsWith('.'));
  } catch (err) {
    if (err instanceof MigrationInputError) {
      throw err;
    }
    throw new MigrationInputError('CONFIG', `missing migrations/${directory} under ${root}`, {
      identity: `migrations/${directory}`,
    });
  }
  const files = names.filter((name) => {
    const st = statSync(join(dir, name));
    return st.isFile();
  });
  const seenSeq = new Map<number, string>();
  const seenName = new Set<string>();
  const discovered: DiscoveredMigration[] = [];
  for (const filename of files) {
    if (seenName.has(filename)) {
      throw new MigrationInputError('DUPLICATE', `duplicate migration filename: ${filename}`, {
        identity: filename,
      });
    }
    seenName.add(filename);
    const { sequence, slug } = parseMigrationFilename(filename);
    const prior = seenSeq.get(sequence);
    if (prior) {
      throw new MigrationInputError('DUPLICATE', `duplicate migration sequence ${sequence}`, {
        identity: filename,
      });
    }
    seenSeq.set(sequence, filename);
    const path = join(dir, filename);
    const digest = checksumMigrationSql(readFileSync(path));
    discovered.push({
      identity: `${String(sequence).padStart(6, '0')}__${slug}`,
      sequence,
      slug,
      filename,
      path,
      digest,
    });
  }
  discovered.sort((a, b) => a.sequence - b.sequence || a.filename.localeCompare(b.filename));
  return discovered;
}

export function migrationBasename(path: string): string {
  return basename(path);
}
