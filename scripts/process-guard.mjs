import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const COMPOSE_PROJECT = 'agentdb-slice-a';
export const SHUTDOWN_TIMEOUT_MS = 10_000;

export function pidAlive(pid) {
  if (!pid) {
    return false;
  }
  if (process.platform === 'linux') {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
      if (state === 'Z') {
        return false;
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
        return false;
      }
    }
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function posixProcessTree(pid) {
  const result = spawnSync('ps', ['-eo', 'pid=,ppid='], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  if (result.status !== 0) {
    return [pid];
  }
  const children = new Map();
  for (const line of result.stdout.split(/\r?\n/)) {
    const [childText, parentText] = line.trim().split(/\s+/);
    const child = Number(childText);
    const parent = Number(parentText);
    if (!Number.isInteger(child) || !Number.isInteger(parent)) {
      continue;
    }
    const siblings = children.get(parent) ?? [];
    siblings.push(child);
    children.set(parent, siblings);
  }
  const tree = [];
  const visit = (parent) => {
    for (const child of children.get(parent) ?? []) {
      visit(child);
      tree.push(child);
    }
  };
  visit(pid);
  tree.push(pid);
  return tree;
}

export function killTree(pid) {
  if (!pid || !pidAlive(pid)) {
    return;
  }
  if (process.platform === 'win32') {
    // Windows has no POSIX signals. `taskkill /T /F` terminates the process
    // and its entire descendant tree, which is the portable tree-kill here.
    const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
    });
    if (result.status !== 0 && pidAlive(pid)) {
      throw new Error(`taskkill failed to terminate tree ${pid}: ${result.stderr.trim()}`);
    }
    return;
  }
  for (const target of posixProcessTree(pid)) {
    try {
      process.kill(target, 'SIGKILL');
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ESRCH') {
        continue;
      }
      throw err;
    }
  }
}

export function leakedPids(before, after) {
  return [...after].filter((pid) => !before.has(pid) && pidAlive(pid));
}

export function snapshotComposeContainers(env = process.env) {
  const result = spawnSync(
    env.AGENTDB_DOCKER_BIN || 'docker',
    [
      'ps',
      '-a',
      '--filter',
      `label=com.docker.compose.project=${COMPOSE_PROJECT}`,
      '--format',
      '{{.ID}}',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true, env },
  );
  if (result.status !== 0) {
    return [];
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function leakedComposeContainers(before, after) {
  const prior = new Set(before);
  return after.filter((id) => !prior.has(id));
}
