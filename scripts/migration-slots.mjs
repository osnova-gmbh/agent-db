#!/usr/bin/env node
// Core migration slot registry: reserved blocks keep parallel work from competing
// for the next number. The runner's ordering and prefix checks are unchanged.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const SLOT_REGISTRY_PATH = join(repoRoot, 'migrations', 'slots.json');
export const CORE_MIGRATIONS_DIRECTORY = join(repoRoot, 'migrations', 'core');
const MAX_SLOT = 999999;
const WORK = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BLOCK_KEYS = new Set(['first', 'last', 'work', 'owner', 'reservedAt', 'exception']);

function slot(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_SLOT)
    throw new Error(`${label} must be a slot from 1 through ${MAX_SLOT}`);
  return value;
}

/** Validates the registry shape and returns its blocks sorted by first slot. */
export function validateSlotRegistry(registry) {
  if (!registry || typeof registry !== 'object' || Array.isArray(registry))
    throw new Error('slot registry must be an object');
  const keys = Object.keys(registry).sort().join(',');
  if (keys !== 'blockSize,blocks,closedThrough,formatVersion')
    throw new Error('slot registry has unexpected or missing fields');
  if (registry.formatVersion !== 1) throw new Error('slot registry formatVersion must be 1');
  if (registry.blockSize !== 10) throw new Error('slot registry blockSize must be 10');
  const closedThrough = slot(registry.closedThrough, 'closedThrough');
  if (!Array.isArray(registry.blocks)) throw new Error('slot registry blocks must be an array');
  const blocks = registry.blocks.map((block, index) => {
    const label = `block ${index}`;
    if (!block || typeof block !== 'object' || Array.isArray(block))
      throw new Error(`${label} must be an object`);
    for (const key of Object.keys(block))
      if (!BLOCK_KEYS.has(key)) throw new Error(`${label} has unknown field ${key}`);
    const first = slot(block.first, `${label} first`);
    const last = slot(block.last, `${label} last`);
    if (last < first) throw new Error(`${label} ends before it starts`);
    if (typeof block.work !== 'string' || !WORK.test(block.work))
      throw new Error(`${label} work must be a kebab-case name`);
    if (typeof block.owner !== 'string' || !block.owner.trim() || block.owner.length > 80)
      throw new Error(`${label} owner is required`);
    if (typeof block.reservedAt !== 'string' || !DATE.test(block.reservedAt))
      throw new Error(`${label} reservedAt must be YYYY-MM-DD`);
    const size = last - first + 1;
    const exception = block.exception;
    if (exception !== undefined && (typeof exception !== 'string' || !exception.trim()))
      throw new Error(`${label} exception must explain the deviation`);
    if (size !== registry.blockSize && exception === undefined)
      throw new Error(`${label} must span exactly ${registry.blockSize} slots`);
    if (size > registry.blockSize) throw new Error(`${label} is larger than a block`);
    if (first <= closedThrough && exception === undefined)
      throw new Error(`${label} starts inside the closed release range`);
    return { ...block, first, last };
  });
  blocks.sort((a, b) => a.first - b.first);
  const works = new Set();
  for (const [index, block] of blocks.entries()) {
    const previous = blocks[index - 1];
    if (previous && block.first <= previous.last)
      throw new Error(`blocks ${previous.work} and ${block.work} overlap`);
    if (works.has(block.work)) throw new Error(`work ${block.work} has more than one block`);
    works.add(block.work);
  }
  return { closedThrough, blocks };
}

/** Fails when a populated slot above the closed range lies outside every reserved block. */
export function assertMigrationsReserved(registry, slots) {
  const { closedThrough, blocks } = validateSlotRegistry(registry);
  for (const value of slots) {
    slot(value, 'migration slot');
    if (value <= closedThrough) continue;
    if (!blocks.some((block) => value >= block.first && value <= block.last))
      throw new Error(`migration slot ${value} is outside every reserved block`);
  }
}

/** Returns the next free aligned block after every reserved slot. */
export function nextFreeBlock(registry) {
  const { closedThrough, blocks } = validateSlotRegistry(registry);
  const highest = Math.max(closedThrough, ...blocks.map((block) => block.last));
  const first = Math.ceil((highest + 1) / registry.blockSize) * registry.blockSize;
  const last = first + registry.blockSize - 1;
  if (last > MAX_SLOT) throw new Error('no free migration slot block remains');
  return { first, last };
}

export function coreMigrationSlots(directory = CORE_MIGRATIONS_DIRECTORY) {
  return readdirSync(directory)
    .filter((name) => /^\d{6}__[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/.test(name))
    .map((name) => Number(name.slice(0, 6)));
}

export function readSlotRegistry(path = SLOT_REGISTRY_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function argument(args, name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function main(args) {
  const registry = readSlotRegistry();
  if (args[0] === 'check') {
    assertMigrationsReserved(registry, coreMigrationSlots());
    process.stdout.write('migration slot registry ok\n');
    return;
  }
  if (args[0] === 'reserve') {
    const work = argument(args, 'work');
    const owner = argument(args, 'owner');
    const reservedAt = argument(args, 'date') ?? new Date().toISOString().slice(0, 10);
    const block = { ...nextFreeBlock(registry), work, owner, reservedAt };
    const next = { ...registry, blocks: [...registry.blocks, block] };
    validateSlotRegistry(next);
    writeFileSync(SLOT_REGISTRY_PATH, `${JSON.stringify(next, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify(block)}\n`);
    return;
  }
  throw new Error(
    'usage: migration-slots.mjs check | reserve --work NAME --owner NAME [--date YYYY-MM-DD]',
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main(process.argv.slice(2));
}
