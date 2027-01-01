import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { cmkKeyRefProblem } from './config/parse.js';
import type { AgentDbDeploymentConfig, StorageEncryptionMode } from './config/types.js';

/**
 * Startup gate that refuses to run a production process unless its data at rest is
 * proven encrypted. Every check fails closed: an unreadable input, an unexpected
 * shape or an unknown value is a refusal, never a pass.
 */

export const MOUNTINFO_PATH = '/proc/self/mountinfo';
export const BOOT_ID_PATH = '/proc/sys/kernel/random/boot_id';
export const UNLOCK_MARKER_SERVICE = 'cogit-unlock.service';
export const UNLOCK_MARKER_VERSION = 1;
/** Largest tolerated clock difference for a marker `unlocked_at` in the future. */
export const MARKER_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_MARKER_BYTES = 64 * 1024;

export interface MountInfoEntry {
  readonly mountId: number;
  readonly parentId: number;
  readonly root: string;
  readonly mountPoint: string;
  readonly fsType: string;
  readonly source: string;
}

function unescapeMountField(value: string): string {
  return value.replace(/\\([0-7]{3})/g, (_match, octal: string) =>
    String.fromCharCode(parseInt(octal, 8)),
  );
}

/**
 * Parses `/proc/self/mountinfo`. Lines have a variable number of optional fields
 * before the `-` separator. A malformed line throws: a partial table could hide
 * the mount that actually covers a data directory.
 */
export function parseMountInfo(content: string): MountInfoEntry[] {
  const entries: MountInfoEntry[] = [];
  const lines = content.split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim().length === 0) continue;
    const fields = line.split(' ');
    const separator = fields.indexOf('-', 6);
    if (separator < 0 || fields.length < separator + 3) {
      throw new Error(`malformed mountinfo line ${index + 1}`);
    }
    const mountId = Number(fields[0]);
    const parentId = Number(fields[1]);
    const root = fields[3] ?? '';
    const mountPoint = fields[4] ?? '';
    const fsType = fields[separator + 1] ?? '';
    const source = fields[separator + 2] ?? '';
    if (
      !Number.isSafeInteger(mountId) ||
      !Number.isSafeInteger(parentId) ||
      !/^\d+:\d+$/.test(fields[2] ?? '') ||
      !mountPoint.startsWith('/') ||
      fsType.length === 0 ||
      source.length === 0
    ) {
      throw new Error(`malformed mountinfo line ${index + 1}`);
    }
    entries.push({
      mountId,
      parentId,
      root: unescapeMountField(root),
      mountPoint: unescapeMountField(mountPoint),
      fsType: unescapeMountField(fsType),
      source: unescapeMountField(source),
    });
  }
  return entries;
}

function coversPath(mountPoint: string, path: string): boolean {
  if (mountPoint === '/') return true;
  const base = mountPoint.endsWith('/') ? mountPoint.slice(0, -1) : mountPoint;
  return path === base || path.startsWith(`${base}/`);
}

/**
 * Returns the mount that covers an absolute path: the longest mount point on a
 * directory boundary, and the later entry when mounts are stacked on one point.
 */
export function findMountForPath(
  entries: readonly MountInfoEntry[],
  path: string,
): MountInfoEntry | undefined {
  if (!isAbsolute(path)) return undefined;
  let best: MountInfoEntry | undefined;
  for (const entry of entries) {
    if (!coversPath(entry.mountPoint, path)) continue;
    if (!best || entry.mountPoint.length >= best.mountPoint.length) best = entry;
  }
  return best;
}

const MAPPER_SOURCE = /^\/dev\/mapper\/[A-Za-z0-9._-]+$/;

/** True only for a device-mapper volume path such as `/dev/mapper/cogit-data`. */
export function isDmCryptMountSource(source: string): boolean {
  if (!MAPPER_SOURCE.test(source)) return false;
  const name = source.slice('/dev/mapper/'.length);
  return name !== 'control' && name !== '.' && name !== '..';
}

export interface StorageEncryptionFs {
  readFile(path: string): string;
  realpath(path: string): string;
  lstat(path: string): {
    isFile(): boolean;
    isSymbolicLink(): boolean;
    readonly size: number;
  };
}

const nodeFs: StorageEncryptionFs = {
  readFile: (path) => readFileSync(path, 'utf8'),
  realpath: (path) => realpathSync(path),
  lstat: (path) => lstatSync(path),
};

export interface VerifyStorageEncryptionOptions {
  /** Mount table content; read from `/proc/self/mountinfo` when omitted. */
  readonly mountInfoContent?: string;
  /**
   * Kernel boot id. A string is used as is; `null` means it is unavailable;
   * omitted, it is read from `/proc/sys/kernel/random/boot_id`.
   */
  readonly bootId?: string | null;
  readonly now?: () => Date;
  readonly fs?: Partial<StorageEncryptionFs>;
  readonly platform?: NodeJS.Platform;
}

export type StorageEncryptionInput = Pick<
  AgentDbDeploymentConfig,
  'mode' | 'artifactStore' | 'storageEncryption'
>;

export interface CheckedStoragePath {
  readonly path: string;
  readonly resolvedPath: string;
  readonly mountPoint: string;
  readonly source: string;
}

export type StorageEncryptionVerification =
  | {
      readonly ok: true;
      readonly mode: StorageEncryptionMode;
      readonly checkedPaths: readonly CheckedStoragePath[];
      readonly mapperDevice?: string;
    }
  | {
      readonly ok: false;
      readonly mode: StorageEncryptionMode;
      readonly problems: readonly string[];
    };

function message(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return error instanceof Error ? error.message : String(error);
}

const RFC3339 = /^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/;

interface MarkerContext {
  readonly fs: StorageEncryptionFs;
  readonly mounts: readonly MountInfoEntry[];
  readonly now: Date;
  readonly bootId: string | undefined;
  /** Mapper device the marker must name, from the primary data directory. */
  readonly expectedMapper: string | undefined;
  /** Mapper devices of all checked data directories. */
  readonly dataMappers: ReadonlySet<string>;
}

function verifyMarker(markerPath: string, context: MarkerContext, problems: string[]): string {
  const { fs } = context;
  let info;
  try {
    info = fs.lstat(markerPath);
  } catch (error) {
    problems.push(`unlock marker ${markerPath} is unreadable (${message(error)})`);
    return '';
  }
  if (info.isSymbolicLink() || !info.isFile()) {
    problems.push(`unlock marker ${markerPath} must be a regular file, not a link or special file`);
    return '';
  }
  if (info.size > MAX_MARKER_BYTES) {
    problems.push(`unlock marker ${markerPath} is larger than ${MAX_MARKER_BYTES} bytes`);
    return '';
  }
  let resolved: string;
  let raw: string;
  try {
    resolved = fs.realpath(markerPath);
    raw = fs.readFile(markerPath);
  } catch (error) {
    problems.push(`unlock marker ${markerPath} is unreadable (${message(error)})`);
    return '';
  }
  const mount = findMountForPath(context.mounts, resolved);
  if (!mount || !isDmCryptMountSource(mount.source)) {
    problems.push(
      `unlock marker ${markerPath} is not on a dm-crypt mapper mount (source ${mount?.source ?? 'unknown'})`,
    );
    return '';
  }
  if (context.dataMappers.size > 0 && !context.dataMappers.has(mount.source)) {
    problems.push(
      `unlock marker ${markerPath} is on ${mount.source}, not on the mapper device of the checked data directories`,
    );
  }
  let marker: unknown;
  try {
    marker = JSON.parse(raw);
  } catch {
    problems.push(`unlock marker ${markerPath} is not valid JSON`);
    return '';
  }
  if (!marker || typeof marker !== 'object' || Array.isArray(marker)) {
    problems.push(`unlock marker ${markerPath} must be a JSON object`);
    return '';
  }
  const record = marker as Record<string, unknown>;
  if (record['version'] !== UNLOCK_MARKER_VERSION) {
    problems.push(`unlock marker version must be ${UNLOCK_MARKER_VERSION}`);
  }
  if (record['service'] !== UNLOCK_MARKER_SERVICE) {
    problems.push(`unlock marker service must be ${UNLOCK_MARKER_SERVICE}`);
  }
  const mapper = record['mapper_device'];
  if (typeof mapper !== 'string' || !isDmCryptMountSource(mapper)) {
    problems.push('unlock marker mapper_device must be a /dev/mapper/<name> path');
  } else {
    if (mapper !== mount.source) {
      problems.push(
        `unlock marker mapper_device ${mapper} does not match the marker mount source ${mount.source}`,
      );
    }
    if (context.expectedMapper !== undefined && mapper !== context.expectedMapper) {
      problems.push(
        `unlock marker mapper_device ${mapper} does not match the data directory mapper ${context.expectedMapper}`,
      );
    }
  }
  const unlockedAt = record['unlocked_at'];
  const unlockedMs =
    typeof unlockedAt === 'string' && RFC3339.test(unlockedAt) ? Date.parse(unlockedAt) : NaN;
  if (!Number.isFinite(unlockedMs)) {
    problems.push('unlock marker unlocked_at must be an RFC 3339 timestamp');
  } else if (unlockedMs > context.now.getTime() + MARKER_FUTURE_SKEW_MS) {
    problems.push('unlock marker unlocked_at lies in the future');
  }
  if (context.bootId !== undefined) {
    const markerBoot = record['boot_id'];
    if (typeof markerBoot !== 'string' || markerBoot.trim().length === 0) {
      problems.push('unlock marker boot_id is missing');
    } else if (markerBoot.trim() !== context.bootId) {
      problems.push('unlock marker boot_id does not match the current boot; the marker is stale');
    }
  }
  return mount.source;
}

function resolveBootId(
  options: VerifyStorageEncryptionOptions,
  fs: StorageEncryptionFs,
  problems: string[],
): string | undefined {
  if (options.bootId === null) return undefined;
  let raw: string;
  if (typeof options.bootId === 'string') {
    raw = options.bootId;
  } else {
    try {
      raw = fs.readFile(BOOT_ID_PATH);
    } catch {
      return undefined;
    }
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    problems.push('kernel boot_id is readable but empty');
    return undefined;
  }
  return trimmed;
}

function verifyDmCrypt(
  config: StorageEncryptionInput,
  options: VerifyStorageEncryptionOptions,
  problems: string[],
): { checkedPaths: CheckedStoragePath[]; mapperDevice?: string } {
  const fs: StorageEncryptionFs = { ...nodeFs, ...options.fs };
  const checkedPaths: CheckedStoragePath[] = [];
  let content: string;
  if (options.mountInfoContent !== undefined) {
    content = options.mountInfoContent;
  } else if ((options.platform ?? process.platform) !== 'linux') {
    problems.push(`dm-crypt verification needs Linux ${MOUNTINFO_PATH}`);
    return { checkedPaths };
  } else {
    try {
      content = fs.readFile(MOUNTINFO_PATH);
    } catch (error) {
      problems.push(`${MOUNTINFO_PATH} is unreadable (${message(error)})`);
      return { checkedPaths };
    }
  }
  let mounts: MountInfoEntry[];
  try {
    mounts = parseMountInfo(content);
  } catch (error) {
    problems.push(message(error));
    return { checkedPaths };
  }
  if (mounts.length === 0) {
    problems.push(`${MOUNTINFO_PATH} lists no mounts`);
    return { checkedPaths };
  }

  const required: string[] = [];
  if (config.artifactStore.backend === 'filesystem') required.push(config.artifactStore.root);
  required.push(...config.storageEncryption.checkPaths);

  const dataMappers = new Set<string>();
  let primaryMapper: string | undefined;
  for (const [index, path] of required.entries()) {
    if (!isAbsolute(path)) {
      problems.push(`data directory ${path} must be an absolute path`);
      continue;
    }
    let resolvedPath: string;
    try {
      resolvedPath = fs.realpath(path);
    } catch (error) {
      problems.push(`data directory ${path} cannot be resolved (${message(error)})`);
      continue;
    }
    const mount = findMountForPath(mounts, resolvedPath);
    if (!mount) {
      problems.push(`data directory ${path} has no covering mount`);
      continue;
    }
    if (!isDmCryptMountSource(mount.source)) {
      problems.push(
        `data directory ${path} is on ${mount.source} (${mount.fsType} at ${mount.mountPoint}), not a dm-crypt mapper device`,
      );
      continue;
    }
    dataMappers.add(mount.source);
    if (index === 0) primaryMapper = mount.source;
    checkedPaths.push({ path, resolvedPath, mountPoint: mount.mountPoint, source: mount.source });
  }

  const markerPath = config.storageEncryption.markerPath;
  if (!markerPath || !isAbsolute(markerPath)) {
    problems.push('dm-crypt mode needs an absolute unlock marker path');
    return { checkedPaths };
  }
  const bootId = resolveBootId(options, fs, problems);
  const mapperDevice = verifyMarker(
    markerPath,
    {
      fs,
      mounts,
      now: options.now?.() ?? new Date(),
      bootId,
      expectedMapper: primaryMapper,
      dataMappers,
    },
    problems,
  );
  return mapperDevice ? { checkedPaths, mapperDevice } : { checkedPaths };
}

/** Checks storage encryption for the configured mode; never throws. */
export function verifyStorageEncryption(
  config: StorageEncryptionInput,
  options: VerifyStorageEncryptionOptions = {},
): StorageEncryptionVerification {
  const mode = config.storageEncryption.mode;
  const problems: string[] = [];
  if (mode === 'disabled') {
    if (config.mode !== 'test') {
      problems.push('storage encryption cannot be disabled in production mode');
      return { ok: false, mode, problems };
    }
    return { ok: true, mode, checkedPaths: [] };
  }
  if (mode === 'managed-cloud-cmk') {
    const problem = cmkKeyRefProblem(config.storageEncryption.cmkKeyRef);
    if (problem) {
      problems.push(`AGENTDB_STORAGE_CMK_KEY_REF ${problem}`);
      return { ok: false, mode, problems };
    }
    return { ok: true, mode, checkedPaths: [] };
  }
  if (mode !== 'dm-crypt') {
    problems.push(`unknown storage encryption mode ${String(mode)}`);
    return { ok: false, mode, problems };
  }
  const result = verifyDmCrypt(config, options, problems);
  if (problems.length > 0) return { ok: false, mode, problems };
  return {
    ok: true,
    mode,
    checkedPaths: result.checkedPaths,
    ...(result.mapperDevice ? { mapperDevice: result.mapperDevice } : {}),
  };
}

/** Throws unless storage is proven encrypted; call before serving, migrating or connecting. */
export function assertStorageEncryptionReady(
  config: StorageEncryptionInput,
  options: VerifyStorageEncryptionOptions = {},
): void {
  const result = verifyStorageEncryption(config, options);
  if (!result.ok) {
    throw new Error(
      `storage encryption check failed (mode ${result.mode}): ${result.problems.join('; ')}`,
    );
  }
}
