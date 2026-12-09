import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  readPlatformCatalog,
  readPublishedPlatformContract,
} from '../../packages/deployment/src/modules/platform-contract.ts';
import {
  assertPlatformContractHistory,
  MODULE_PLATFORM_CONTRACT_SNAPSHOTS,
  platformContractDifferences,
  platformContractDigest,
  platformContractObjectNames,
  platformContractSnapshot,
  type PlatformContractSnapshot,
} from '../../packages/module-kit/src/index.ts';
import { startPostgresBaseline, stopPostgresBaseline } from './postgres-baseline.bootstrap.ts';
import {
  createPilotDatabase,
  type PilotDatabase,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

let baseline: PostgresBaseline;
let pilot: PilotDatabase;
let client: pg.Client;

/**
 * Every published version has its committed snapshot with the same digest, the latest
 * published version is the latest snapshot, and the live catalog matches it exactly.
 */
async function contractDifferences(
  snapshots: readonly PlatformContractSnapshot[],
): Promise<string[]> {
  const differences: string[] = [];
  const latest = snapshots.at(-1);
  if (!latest) return ['no committed platform contract snapshot'];
  const published = (
    await client.query(
      'SELECT major,minor,sha256 FROM core.module_platform_contracts ORDER BY major,minor',
    )
  ).rows as { major: number; minor: number; sha256: string }[];
  for (const row of published) {
    const snapshot = platformContractSnapshot(row, snapshots);
    if (!snapshot) differences.push(`published ${row.major}.${row.minor} has no snapshot`);
    else if (platformContractDigest(snapshot) !== row.sha256)
      differences.push(`published ${row.major}.${row.minor} digest differs from its snapshot`);
  }
  const current = await readPublishedPlatformContract(client);
  if (!current || current.major !== latest.major || current.minor !== latest.minor)
    differences.push(`latest snapshot ${latest.major}.${latest.minor} is not published`);
  const catalog = await readPlatformCatalog(client, [...platformContractObjectNames(latest)]);
  return [...differences, ...platformContractDifferences(latest, catalog)];
}

async function inRolledBackTransaction(work: () => Promise<void>): Promise<void> {
  await client.query('BEGIN');
  try {
    await work();
  } finally {
    await client.query('ROLLBACK');
  }
}

describe('module platform contract', () => {
  beforeAll(async () => {
    baseline = await startPostgresBaseline();
    pilot = await createPilotDatabase(baseline);
    client = new pg.Client({
      host: '127.0.0.1',
      port: pilot.port,
      database: pilot.database,
      user: 'agentdb_fixture',
      password: baseline.adminPassword,
      connectionTimeoutMillis: 10_000,
      query_timeout: 30_000,
    });
    await client.connect();
  }, 300_000);

  afterAll(async () => {
    await client?.end();
    await pilot?.close();
    if (baseline) await stopPostgresBaseline(baseline);
  }, 120_000);

  it('writes a catalog snapshot for named objects when asked to seed a new version', async () => {
    const seed = process.env['AGENTDB_PLATFORM_CONTRACT_SEED'];
    const out = process.env['AGENTDB_PLATFORM_CONTRACT_OUT'];
    if (!seed || !out) return;
    const catalog = await readPlatformCatalog(client, seed.split(','));
    await writeFile(out, `${JSON.stringify(catalog, null, 2)}\n`);
  });

  it('matches the fresh catalog and the published version exactly', async () => {
    expect(() => assertPlatformContractHistory(MODULE_PLATFORM_CONTRACT_SNAPSHOTS)).not.toThrow();
    expect(await contractDifferences(MODULE_PLATFORM_CONTRACT_SNAPSHOTS)).toEqual([]);
    const published = await readPublishedPlatformContract(client);
    expect(published).toMatchObject({ major: 1, minor: 0 });
  });

  it('passes a migration that touches no listed object', async () => {
    await inRolledBackTransaction(async () => {
      const name = `zz_unrelated_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
      await client.query(
        `CREATE FUNCTION core.${name}() RETURNS integer LANGUAGE sql AS 'SELECT 1'`,
      );
      await client.query(`CREATE TABLE core.${name}_t (value integer)`);
      expect(await contractDifferences(MODULE_PLATFORM_CONTRACT_SNAPSHOTS)).toEqual([]);
    });
  });

  it('fails a migration that changes a listed object until the version is raised', async () => {
    await inRolledBackTransaction(async () => {
      await client.query('ALTER TABLE core.tenants ADD COLUMN zz_contract_probe text');
      expect(await contractDifferences(MODULE_PLATFORM_CONTRACT_SNAPSHOTS)).toEqual([
        'column tenants.zz_contract_probe is not recorded',
      ]);
      const latest = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.at(-1)!;
      const raised: PlatformContractSnapshot = {
        ...latest,
        minor: latest.minor + 1,
        relations: latest.relations.map((relation) =>
          relation.name === 'tenants'
            ? {
                ...relation,
                columns: [...relation.columns, { name: 'zz_contract_probe', type: 'text' }].sort(
                  (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
                ),
              }
            : relation,
        ),
      };
      const snapshots = [...MODULE_PLATFORM_CONTRACT_SNAPSHOTS, raised];
      expect(() => assertPlatformContractHistory(snapshots)).not.toThrow();
      expect(await contractDifferences(snapshots)).toEqual([
        `latest snapshot 1.${raised.minor} is not published`,
      ]);
      await client.query(
        'INSERT INTO core.module_platform_contracts(major,minor,sha256) VALUES($1,$2,$3)',
        [raised.major, raised.minor, platformContractDigest(raised)],
      );
      expect(await contractDifferences(snapshots)).toEqual([]);
    });
  });

  it('rejects a minor version that removes or changes an earlier entry', async () => {
    const latest = MODULE_PLATFORM_CONTRACT_SNAPSHOTS.at(-1)!;
    const removed: PlatformContractSnapshot = {
      ...latest,
      minor: latest.minor + 1,
      functions: latest.functions.slice(1),
    };
    expect(() =>
      assertPlatformContractHistory([...MODULE_PLATFORM_CONTRACT_SNAPSHOTS, removed]),
    ).toThrow();
    const major: PlatformContractSnapshot = { ...removed, major: latest.major + 1, minor: 0 };
    expect(() =>
      assertPlatformContractHistory([...MODULE_PLATFORM_CONTRACT_SNAPSHOTS, major]),
    ).not.toThrow();
  });

  it('keeps the published history immutable', async () => {
    await expect(
      inRolledBackTransaction(async () => {
        await client.query("UPDATE core.module_platform_contracts SET sha256=repeat('0',64)");
      }),
    ).rejects.toThrow(/invalid_transition/);
  });
});
