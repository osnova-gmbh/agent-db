import { createHash } from 'node:crypto';
import { ModuleContractError } from './contracts.js';
import { canonicalJson } from './manifest.js';
import { MODULE_PLATFORM_CONTRACT_SNAPSHOTS } from './platform-contract-data.js';

/** One `core` function overload a module may call. */
export interface PlatformContractFunction {
  name: string;
  arguments: string;
  result: string;
}
/** One `core` table or view a module may read or reference. */
export interface PlatformContractRelation {
  name: string;
  kind: 'table' | 'view';
  columns: { name: string; type: string }[];
}
/** A versioned list of the `core` objects modules may use. */
export interface PlatformContractSnapshot {
  major: number;
  minor: number;
  functions: PlatformContractFunction[];
  relations: PlatformContractRelation[];
}
export interface PlatformContractVersion {
  major: number;
  minor: number;
}
/** One row of `core.module_platform_contracts`, published by a core migration. */
export interface PublishedPlatformContract extends PlatformContractVersion {
  sha256: string;
}

export function platformContractDigest(snapshot: PlatformContractSnapshot): string {
  return createHash('sha256').update(canonicalJson(snapshot), 'utf8').digest('hex');
}

export function platformContractObjectNames(snapshot: PlatformContractSnapshot): Set<string> {
  return new Set([
    ...snapshot.functions.map((f) => f.name),
    ...snapshot.relations.map((r) => r.name),
  ]);
}

export function comparePlatformContractVersions(
  a: PlatformContractVersion,
  b: PlatformContractVersion,
): number {
  return a.major - b.major || a.minor - b.minor;
}

export function platformContractSnapshot(
  version: PlatformContractVersion,
  snapshots: readonly PlatformContractSnapshot[] = MODULE_PLATFORM_CONTRACT_SNAPSHOTS,
): PlatformContractSnapshot | undefined {
  return snapshots.find((s) => s.major === version.major && s.minor === version.minor);
}

/** Lowercase names of `core` objects named by module SQL; comments are ignored. */
export function coreObjectReferences(sql: string): string[] {
  const stripped = sql.replace(/--[^\r\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
  const names = new Set<string>();
  for (const match of stripped.matchAll(
    /(?<![A-Za-z0-9_."$])core\s*\.\s*"?([A-Za-z_][A-Za-z0-9_$]*)/gi,
  ))
    names.add(match[1]!.toLowerCase());
  return [...names].sort();
}

/**
 * Format-2 compatibility: equal `major`, published `minor` at least the declared one,
 * and every `core` object the bundle's SQL names is listed in the published contract.
 */
export function assertPlatformContractCompatible(
  declared: PlatformContractVersion,
  published: PublishedPlatformContract | undefined,
  sql: Iterable<string>,
  snapshots: readonly PlatformContractSnapshot[] = MODULE_PLATFORM_CONTRACT_SNAPSHOTS,
): void {
  if (!published || published.major !== declared.major || published.minor < declared.minor)
    throw new ModuleContractError('platform compatibility');
  const snapshot = platformContractSnapshot(published, snapshots);
  if (!snapshot || platformContractDigest(snapshot) !== published.sha256)
    throw new ModuleContractError('platform contract unavailable');
  const listed = platformContractObjectNames(snapshot);
  for (const text of sql)
    for (const name of coreObjectReferences(text))
      if (!listed.has(name)) throw new ModuleContractError('platform contract object');
}

function functionKey(f: PlatformContractFunction): string {
  return `${f.name}(${f.arguments})`;
}

/**
 * Differences between two snapshots' listed objects, as bounded human-readable lines.
 * `catalog` is read from a database for the names `expected` lists.
 */
export function platformContractDifferences(
  expected: PlatformContractSnapshot,
  catalog: Pick<PlatformContractSnapshot, 'functions' | 'relations'>,
): string[] {
  const differences: string[] = [];
  const actualFunctions = new Map(catalog.functions.map((f) => [functionKey(f), f.result]));
  const expectedFunctions = new Map(expected.functions.map((f) => [functionKey(f), f.result]));
  for (const [key, result] of expectedFunctions) {
    if (!actualFunctions.has(key)) differences.push(`function ${key} is missing`);
    else if (actualFunctions.get(key) !== result)
      differences.push(`function ${key} returns ${actualFunctions.get(key)}, not ${result}`);
  }
  for (const key of actualFunctions.keys())
    if (!expectedFunctions.has(key)) differences.push(`function ${key} is not recorded`);
  const actualRelations = new Map(catalog.relations.map((r) => [r.name, r]));
  for (const relation of expected.relations) {
    const actual = actualRelations.get(relation.name);
    if (!actual) {
      differences.push(`${relation.kind} ${relation.name} is missing`);
      continue;
    }
    if (actual.kind !== relation.kind)
      differences.push(`${relation.name} is a ${actual.kind}, not a ${relation.kind}`);
    const columns = new Map(actual.columns.map((c) => [c.name, c.type]));
    const recorded = new Map(relation.columns.map((c) => [c.name, c.type]));
    for (const [name, type] of recorded) {
      if (!columns.has(name)) differences.push(`column ${relation.name}.${name} is missing`);
      else if (columns.get(name) !== type)
        differences.push(`column ${relation.name}.${name} is ${columns.get(name)}, not ${type}`);
    }
    for (const name of columns.keys())
      if (!recorded.has(name)) differences.push(`column ${relation.name}.${name} is not recorded`);
  }
  return differences;
}

/**
 * Version rules for the committed snapshots: unique ascending versions, starting at
 * `minor` 0 for every `major`; within one `major` every earlier function and column
 * is still present unchanged, so a later `minor` only adds.
 */
export function assertPlatformContractHistory(
  snapshots: readonly PlatformContractSnapshot[],
): void {
  for (const [index, snapshot] of snapshots.entries()) {
    const previous = snapshots[index - 1];
    if (!Number.isInteger(snapshot.major) || snapshot.major < 1)
      throw new ModuleContractError('platform contract major');
    if (!Number.isInteger(snapshot.minor) || snapshot.minor < 0)
      throw new ModuleContractError('platform contract minor');
    if (!previous) {
      if (snapshot.minor !== 0) throw new ModuleContractError('platform contract history');
      continue;
    }
    if (comparePlatformContractVersions(snapshot, previous) <= 0)
      throw new ModuleContractError('platform contract order');
    if (snapshot.major !== previous.major) {
      if (snapshot.major !== previous.major + 1 || snapshot.minor !== 0)
        throw new ModuleContractError('platform contract history');
      continue;
    }
    if (snapshot.minor !== previous.minor + 1)
      throw new ModuleContractError('platform contract history');
    const removed = platformContractDifferences(previous, snapshot).filter(
      (line) => !line.endsWith('is not recorded'),
    );
    if (removed.length) throw new ModuleContractError('platform contract minor removes or changes');
  }
}
