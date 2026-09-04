import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function removePath(path) {
  rmSync(path, { recursive: true, force: true });
}

export async function withDisposableDirectory(prefix, fn) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  try {
    return await fn(directory);
  } finally {
    removePath(directory);
  }
}

export function dockerAvailable() {
  const result = spawnSync('docker', ['version'], { encoding: 'utf8' });
  return result.status === 0;
}

export function createDisposableDockerContainerName(prefix) {
  return `${prefix}-${randomBytes(4).toString('hex')}`;
}

export function removeDockerContainer(containerName) {
  spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
}

export async function withDockerContainer(containerName, fn) {
  try {
    return await fn();
  } finally {
    removeDockerContainer(containerName);
  }
}
