import { isAbsolute, join, relative, resolve } from 'node:path';
import { ArtifactStoreError } from './errors.js';

export const MAX_HANDLE_LENGTH = 1024;
const MAX_SEGMENT_LENGTH = 200;
const MAX_SEGMENTS = 32;

/**
 * Handle segments use a portable subset of names. A leading dot is reserved for
 * temporary and tombstone files that the filesystem backend keeps next to artifacts.
 */
const SEGMENT_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
/** Device names that Windows resolves regardless of directory or extension. */
const RESERVED_DEVICE_NAME = /^(?:con|prn|aux|nul|com\d|lpt\d|conin\$|conout\$)(?:\..*)?$/i;

export const TEMP_FILE_PREFIX = '.tmp-';
export const TOMBSTONE_FILE_PREFIX = '.del-';
export const PROBE_FILE_PREFIX = '.probe-';

function invalid(reason: string): ArtifactStoreError {
  return new ArtifactStoreError('invalid_handle', `invalid artifact handle: ${reason}`);
}

/** Validates an artifact handle and returns its segments. */
export function artifactHandleSegments(handle: unknown): string[] {
  if (typeof handle !== 'string' || handle.length === 0) throw invalid('empty');
  if (handle.length > MAX_HANDLE_LENGTH) throw invalid('too long');
  const segments = handle.split('/');
  if (segments.length > MAX_SEGMENTS) throw invalid('too many segments');
  for (const segment of segments) {
    if (segment.length === 0) throw invalid('empty segment');
    if (segment.length > MAX_SEGMENT_LENGTH) throw invalid('segment too long');
    if (!SEGMENT_PATTERN.test(segment)) throw invalid('unsupported characters');
    if (segment.endsWith('.')) throw invalid('segment ends with a dot');
    if (RESERVED_DEVICE_NAME.test(segment)) throw invalid('reserved name');
  }
  return segments;
}

export function assertArtifactHandle(handle: unknown): asserts handle is string {
  artifactHandleSegments(handle);
}

const PREFIX_TAIL_PATTERN = /^[A-Za-z0-9._-]*$/;

/**
 * Validates a list prefix and returns its complete directory segments. A prefix is
 * empty, or complete handle segments followed by `/` and an optional partial final
 * segment, so every backend matches the same set of handles.
 */
export function artifactPrefixSegments(prefix: unknown): string[] {
  if (typeof prefix !== 'string') throw invalid('prefix is not a string');
  if (prefix.length === 0) return [];
  if (prefix.length > MAX_HANDLE_LENGTH) throw invalid('prefix too long');
  const slash = prefix.lastIndexOf('/');
  const tail = prefix.slice(slash + 1);
  if (tail.length > MAX_SEGMENT_LENGTH || !PREFIX_TAIL_PATTERN.test(tail)) {
    throw invalid('unsupported prefix characters');
  }
  return slash >= 0 ? artifactHandleSegments(prefix.slice(0, slash)) : [];
}

/** Returns true when a directory entry name belongs to the store's own bookkeeping. */
export function isReservedEntryName(name: string): boolean {
  return name.startsWith('.');
}

export function isSweepableEntryName(name: string): boolean {
  return (
    name.startsWith(TEMP_FILE_PREFIX) ||
    name.startsWith(TOMBSTONE_FILE_PREFIX) ||
    name.startsWith(PROBE_FILE_PREFIX)
  );
}

export interface ResolvedArtifactPath {
  /** Directory segments below the root. */
  readonly directories: readonly string[];
  /** Final file name. */
  readonly name: string;
  /** Absolute path of the containing directory. */
  readonly directory: string;
  /** Absolute path of the artifact file. */
  readonly file: string;
}

/** Resolves a validated handle below root and refuses any result outside it. */
export function resolveArtifactPath(root: string, handle: string): ResolvedArtifactPath {
  const segments = artifactHandleSegments(handle);
  const name = segments[segments.length - 1]!;
  const directories = segments.slice(0, -1);
  const file = resolve(root, ...segments);
  const rel = relative(root, file);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw invalid('escapes root');
  return { directories, name, directory: join(root, ...directories), file };
}
