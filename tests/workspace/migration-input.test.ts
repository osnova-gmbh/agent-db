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
  verifyAppliedPrefix,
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
  it('parses the exact filename grammar', () => {
    expect(parseMigrationFilename('000001__core_bootstrap.sql')).toEqual({
      sequence: 1,
      slug: 'core_bootstrap',
    });
    expect(() => parseMigrationFilename('1__short.sql')).toThrow(MigrationInputError);
    expect(() => parseMigrationFilename('000001-core.sql')).toThrow(MigrationInputError);
    try {
      parseMigrationFilename('000001-core.sql');
    } catch (err) {
      expect(err).toBeInstanceOf(MigrationInputError);
      expect((err as MigrationInputError).exitCode).toBe(MIGRATION_EXIT.MALFORMED);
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
    // Golden value pinned so a change to the normalization or hashing pipeline
    // (BOM strip, newline folding, digest casing) is caught deterministically.
    const body = '-- keep spaces  \nSELECT 1;\n';
    expect(checksumMigrationSql(body)).toBe(
      'd95cc302fed9a4508572fb795a28f72d3e1f1a772038935a67e7b4229c4cd2dd',
    );
    // The digest is lowercase hex regardless of input casing.
    expect(checksumMigrationSql(body)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('handles Windows-style path separators in discovery', async () => {
    const root = await corpus({
      '000001__first.sql': 'SELECT 1;\n',
      '000002__second.sql': 'SELECT 2;\n',
    });
    // Join with backslashes to emulate a Windows path; discovery must still
    // resolve the canonical migrations/core corpus and order by sequence.
    const winRoot = root.replace(/\//g, '\\');
    const found = discoverCoreMigrations(winRoot);
    expect(found.map((row) => row.identity)).toEqual(['000001__first', '000002__second']);
    expect(found[0]?.path).toMatch(/migrations[\\/]core[\\/]000001__first\.sql$/);
  });

  it('prefers an existing root when backslashes are valid filename characters', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'agentdb-mig-root-'));
    fixtures.add(parent);
    const root = join(parent, sep === '/' ? 'literal\\root' : 'literal-root');
    await mkdir(join(root, 'migrations', 'core'), { recursive: true });
    await writeFile(join(root, 'migrations', 'core', '000001__first.sql'), 'SELECT 1;\n');

    const found = discoverCoreMigrations(root);

    expect(found.map((row) => row.identity)).toEqual(['000001__first']);
  });

  it('discovers ordered files and rejects duplicates, unreserved gaps, and malformed names', async () => {
    const ok = await corpus({
      '000002__second.sql': 'SELECT 2;\n',
      '000001__first.sql': 'SELECT 1;\n',
    });
    const found = discoverCoreMigrations(ok);
    expect(found.map((row) => row.identity)).toEqual(['000001__first', '000002__second']);
    expect(found[0]?.digest).toMatch(/^[0-9a-f]{64}$/);

    const dup = await corpus({
      '000001__a.sql': 'SELECT 1;\n',
      '000001__b.sql': 'SELECT 2;\n',
    });
    expect(() => discoverCoreMigrations(dup)).toThrow(/duplicate migration sequence/);

    const gap = await corpus({
      '000001__a.sql': 'SELECT 1;\n',
      '000003__c.sql': 'SELECT 3;\n',
    });
    expect(() => discoverCoreMigrations(gap)).toThrow(/gapped or out-of-order/);

    const reservedGap = await corpus({
      '000001__a.sql': 'SELECT 1;\n',
      '000002__b.sql': 'SELECT 2;\n',
      '000005__e.sql': 'SELECT 5;\n',
    });
    const reserved = discoverCoreMigrations(reservedGap);
    expect(reserved.map((row) => row.sequence)).toEqual([1, 2, 5]);
    const laterReserved = await corpus({
      '000001__a.sql': 'SELECT 1;\n',
      '000002__b.sql': 'SELECT 2;\n',
      '000003__c.sql': 'SELECT 3;\n',
      '000004__d.sql': 'SELECT 4;\n',
      '000005__e.sql': 'SELECT 5;\n',
    });
    const discoveredLater = discoverCoreMigrations(laterReserved);
    const pendingReserved = verifyAppliedPrefix(
      discoveredLater,
      reserved.map((row) => ({
        identity: row.identity,
        sequence: row.sequence,
        digest: row.digest,
      })),
    );
    expect(pendingReserved.map((row) => row.identity)).toEqual(['000003__c', '000004__d']);
    expect(() =>
      verifyAppliedPrefix(discoveredLater, [
        { identity: '000002__b', sequence: 2, digest: reserved[1]!.digest },
      ]),
    ).toThrow(/prefix diverged/);

    const bad = await corpus({ 'README.md': '# ok\n', 'oops.sql': 'SELECT 1;\n' });
    expect(() => discoverCoreMigrations(bad)).toThrow(/malformed migration filename/);
  });

  it('redacts credentials from error text and never includes SQL parameters', () => {
    const text = redactMigrationText(
      'connect postgres://agent:secret@localhost:5432/db password=super-secret',
    );
    expect(text).toBe('connect postgres://REDACTED password=REDACTED');
    expect(text).not.toMatch(/secret/);
  });
});
