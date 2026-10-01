import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const WORKFLOW_PREFIX = '.github/workflows/';

export function isWorkflowPath(path) {
  const normalized = String(path ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
  return normalized === '.github/workflows' || normalized.startsWith(WORKFLOW_PREFIX);
}

export function isFactoryControlPath(path) {
  const normalized = String(path ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
  return (
    normalized === 'scripts/run-factory.mjs' ||
    ['.github/codex', '.factory-scripts'].some(
      (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
    )
  );
}

function decodeGitPathToken(token) {
  const value = String(token ?? '');
  if (!value.startsWith('"')) return value;
  if (!value.endsWith('"')) throw new Error('malformed Git-quoted path');
  let decoded = '';
  for (let index = 1; index < value.length - 1; index += 1) {
    const character = value[index];
    if (character !== '\\') {
      decoded += character;
      continue;
    }
    index += 1;
    const escaped = value[index];
    if (escaped === undefined) throw new Error('incomplete Git path escape');
    const simple = {
      a: '\x07',
      b: '\b',
      f: '\f',
      n: '\n',
      r: '\r',
      t: '\t',
      v: '\v',
      '"': '"',
      '\\': '\\',
    };
    if (Object.hasOwn(simple, escaped)) {
      decoded += simple[escaped];
      continue;
    }
    if (/[0-7]/.test(escaped)) {
      const remainder = value.slice(index, index + 3);
      const octal = remainder.match(/^[0-7]{1,3}/)?.[0];
      decoded += String.fromCharCode(Number.parseInt(octal, 8));
      index += octal.length - 1;
      continue;
    }
    throw new Error(`unsupported Git path escape: \\${escaped}`);
  }
  return decoded;
}

function pathTokens(value) {
  return String(value).match(/"(?:\\.|[^"\\])*"|\S+/g) ?? [];
}

function candidatePath(token) {
  const decoded = decodeGitPathToken(token);
  return decoded.replace(/^[ab]\//, '');
}

export function workflowPathsInPatch(patch) {
  const paths = new Set();
  for (const line of String(patch).split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      for (const token of pathTokens(line.slice('diff --git '.length))) {
        const path = candidatePath(token);
        if (isWorkflowPath(path) || isFactoryControlPath(path)) paths.add(path);
      }
      continue;
    }
    if (line.startsWith('+++ ')) {
      const [token] = pathTokens(line.slice('+++ '.length));
      if (!token) continue;
      const path = candidatePath(token);
      if (isWorkflowPath(path) || isFactoryControlPath(path)) paths.add(path);
      continue;
    }
  }
  return [...paths].sort();
}

export function assertNoWorkflowPatch(patch) {
  const hits = workflowPathsInPatch(patch);
  if (hits.length === 0) return hits;
  throw new Error(
    `Factory candidates must not change GitHub workflow files or factory controls: ${hits.join(', ')}. ` +
      'This ticket needs a human pull request; the Factory App does not have workflows permission.',
  );
}

function main(argv = process.argv.slice(2)) {
  const path = argv[0];
  if (!path) {
    process.stderr.write('usage: node reject-workflow-patch.mjs <change.patch>\n');
    process.exitCode = 2;
    return;
  }
  assertNoWorkflowPatch(readFileSync(path, 'utf8'));
  process.stdout.write('Factory candidate does not change GitHub workflows or factory controls.\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
