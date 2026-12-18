import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MIGRATION_EXIT,
  MigrationInputError,
  checksumMigrationSql,
  discoverCoreMigrations,
  parseMigrationFilename,
  redactMigrationText,
  verifyAppliedSet,
} from '../../packages/db-core/src/migration/index.ts';

const fixtures = new Set<string>();

afterEach(async () => {
  for (const dir of fixtures) {
    await rm(dir, { recursive: true, force: true });
  }
  fixtures.clear();
});

async function corpus(files: Record<string, string | Buffer>) {
  const root = await mkdtemp(join(tmpdir(), 'agentdb-mig-'));
  fixtures.add(root);
  await mkdir(join(root, 'migrations', 'core'), { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    await writeFile(join(root, 'migrations', 'core', name), body);
  }
  return root;
}

describe('migration input', () => {
  it('parses the exact UTC timestamp filename grammar', () => {
    expect(parseMigrationFilename('20261218000100__core_bootstrap.sql')).toEqual({
      version: '20261218000100',
      slug: 'core_bootstrap',
      identity: '20261218000100__core_bootstrap',
    });
    expect(() => parseMigrationFilename('000001__legacy_seq.sql')).toThrow(MigrationInputError);
    expect(() => parseMigrationFilename('20261218000100-core.sql')).toThrow(MigrationInputError);
    expect(() => parseMigrationFilename('20261301000000__bad_month.sql')).toThrow(
      MigrationInputError,
    );
    expect(() => parseMigrationFilename('20260230000000__bad_day.sql')).toThrow(
      MigrationInputError,
    );
    try {
      parseMigrationFilename('20261218000100-core.sql');
    } catch (err) {
      expect(err).toBeInstanceOf(MigrationInputError);
      expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.MALFORMED);
    }
    try {
      parseMigrationFilename('00000000000000__zero.sql');
    } catch (err) {
      expect(err).toBeInstanceOf(MigrationInputError);
      expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.SEQUENCE);
    }
  });

  it('hashes LF, CRLF, CR, and BOM-equivalent content identically', () => {
    const body = '-- keep spaces  \nSELECT 1;\n';
    const lf = checksumMigrationSql(body);
    const crlf = checksumMigrationSql(body.replace(/\n/g, '\r\n'));
    const cr = checksumMigrationSql(body.replace(/\n/g, '\r'));
    const bom = checksumMigrationSql(`\uFEFF${body}`);
    expect(lf).toBe(crlf);
    expect(lf).toBe(cr);
    expect(lf).toBe(bom);
    expect(lf).toBe(createHash('sha256').update(body, 'utf8').digest('hex'));
    expect(checksumMigrationSql(`${body} `)).not.toBe(lf);
  });

  it('matches a golden SHA-256 digest for a fixed normalized input', () => {
    const body = '-- keep spaces  \nSELECT 1;\n';
    expect(checksumMigrationSql(body)).toBe(
      'd95cc302fed9a4508572fb795a28f72d3e1f1a772038935a67e7b4229c4cd2dd',
    );
    expect(checksumMigrationSql(body)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('handles Windows-style path separators in discovery', async () => {
    const root = await corpus({
      '20261218000100__first.sql': 'SELECT 1;\n',
      '20261218000200__second.sql': 'SELECT 2;\n',
    });
    const winRoot = root.replace(/\//g, '\\');
    const found = discoverCoreMigrations(winRoot);
    expect(found.map((row) => row.identity)).toEqual([
      '20261218000100__first',
      '20261218000200__second',
    ]);
    expect(found[0]?.path).toMatch(/migrations[\\/]core[\\/]20261218000100__first\.sql$/);
  });

  it('prefers an existing root when backslashes are valid filename characters', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'agentdb-mig-root-'));
    fixtures.add(parent);
    const root = join(parent, sep === '/' ? 'literal\\root' : 'literal-root');
    await mkdir(join(root, 'migrations', 'core'), { recursive: true });
    await writeFile(join(root, 'migrations', 'core', '20261218000100__first.sql'), 'SELECT 1;\n');

    const found = discoverCoreMigrations(root);

    expect(found.map((row) => row.identity)).toEqual(['20261218000100__first']);
  });

  it('discovers timestamps in ascending order and rejects duplicates and malformed names', async () => {
    const ok = await corpus({
      '20261218020000__last.sql': 'SELECT 3;\n',
      '20261218000100__first.sql': 'SELECT 1;\n',
      '20261218000500__fifth.sql': 'SELECT 2;\n',
    });
    const found = discoverCoreMigrations(ok);
    expect(found.map((row) => row.identity)).toEqual([
      '20261218000100__first',
      '20261218000500__fifth',
      '20261218020000__last',
    ]);
    expect(found[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);

    const dup = await corpus({
      '20261218000100__a.sql': 'SELECT 1;\n',
      '20261218000100__b.sql': 'SELECT 2;\n',
    });
    expect(() => discoverCoreMigrations(dup)).toThrow(/duplicate migration version/);

    const bad = await corpus({ 'README.md': '# ok\n', 'oops.sql': 'SELECT 1;\n' });
    expect(() => discoverCoreMigrations(bad)).toThrow(/malformed migration filename/);
  });

  it('verifies applied migrations as a set and returns unapplied timestamps in ascending order', async () => {
    const root = await corpus({
      '20261218000100__first.sql': 'SELECT 1;\n',
      '20261218000150__parallel_earlier.sql': 'SELECT 150;\n',
      '20261218000200__second.sql': 'SELECT 2;\n',
      '20261218000300__third.sql': 'SELECT 3;\n',
    });
    const discovered = discoverCoreMigrations(root);
    const applied = [discovered[0]!, discovered[2]!].map((m) => ({
      version: m.version,
      slug: m.slug,
      sha256: m.sha256,
      identity: m.identity,
      digest: m.sha256,
    }));
    const pending = verifyAppliedSet(discovered, applied);
    expect(pending.map((m) => m.version)).toEqual(['20261218000150', '20261218000300']);

    const tampered = [{ ...applied[0]!, sha256: '0'.repeat(64), digest: '0'.repeat(64) }];
    expect(() => verifyAppliedSet(discovered, tampered)).toThrow(MigrationInputError);

    const missing = [
      {
        version: '20261218000050',
        slug: 'deleted',
        sha256: 'a'.repeat(64),
        identity: '20261218000050__deleted',
        digest: 'a'.repeat(64),
      },
    ];
    expect(() => verifyAppliedSet(discovered, missing)).toThrow(MigrationInputError);
  });

  it('redacts credentials from error text and never includes SQL parameters', () => {
    const text = redactMigrationText(
      'connect postgres://agent:secret@localhost:5432/db password=super-secret',
    );
    expect(text).toBe('connect postgres://REDACTED password=REDACTED');
    expect(text).not.toMatch(/secret/);
  });
});
