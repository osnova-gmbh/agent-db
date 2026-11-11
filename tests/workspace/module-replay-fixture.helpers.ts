import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  manifestDigest,
  parseModuleManifest,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.ts';
import { resourceManifest, resourceSql } from './resource-abi-fixture.helpers.ts';

export interface ReplayBundle {
  directory: string;
  manifest: ModuleManifest;
  digest: string;
}

const digest = (text: string): string => createHash('sha256').update(text).digest('hex');

async function saveBundle(manifest: ModuleManifest, migrations: string[]): Promise<ReplayBundle> {
  const directory = await mkdtemp(join(tmpdir(), 'agentdb-d03-replay-'));
  await mkdir(join(directory, 'migrations'));
  manifest.migrations = [];
  for (const [index, sql] of migrations.entries()) {
    const id = `${String(index + 1).padStart(6, '0')}__records`;
    const path = `migrations/${id}.sql`;
    await writeFile(join(directory, path), sql);
    manifest.migrations.push({ id, path, sha256: digest(sql) });
  }
  parseModuleManifest(manifest);
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest));
  return { directory, manifest, digest: manifestDigest(manifest) };
}

export async function createReplayBundles(suffix: string): Promise<[ReplayBundle, ReplayBundle]> {
  const first = resourceManifest(suffix);
  first.platform = { minSchema: 180, maxSchema: 216 };
  const sql = resourceSql(first);
  const second = structuredClone(first);
  second.version = '2.0.0';
  second.upgradeFrom = ['1.0.0'];
  const create = second.exports.find((entry) => entry.key === 'records.create')!;
  create.version = '2.0.0';
  create.contractId = 'records.create.v2';
  create.functionName += '_v2';
  create.inputSchema.properties!['revisionToken'] = { type: 'string', minLength: 1, maxLength: 16 };
  create.inputSchema.required!.push('revisionToken');
  const start = sql.indexOf(`CREATE FUNCTION {{tenantSchema}}.abi_create_${suffix}(`);
  const end = sql.indexOf(`CREATE FUNCTION {{tenantSchema}}.abi_get_${suffix}(`);
  if (start < 0 || end <= start) throw new Error('Missing immutable fixture create function');
  const upgrade = sql
    .slice(start, end)
    .replaceAll(`abi_create_${suffix}`, create.functionName)
    .replaceAll("'draft'", "'done'");
  return [await saveBundle(first, [sql]), await saveBundle(second, [sql, upgrade])];
}
