import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const WORKFLOW_PREFIX = '.github/workflows/';

export function isWorkflowPath(path) {
  const normalized = String(path ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
  return normalized === '.github/workflows' || normalized.startsWith(WORKFLOW_PREFIX);
}

export function workflowPathsInPatch(patch) {
  const paths = new Set();
  for (const line of String(patch).split(/\r?\n/)) {
    const git = line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if (git) {
      if (isWorkflowPath(git[1])) paths.add(git[1]);
      if (isWorkflowPath(git[2])) paths.add(git[2]);
      continue;
    }
    const plus = line.match(/^\+\+\+ b\/(.+)$/);
    if (plus && isWorkflowPath(plus[1])) {
      paths.add(plus[1]);
      continue;
    }
    if (
      /^(?:diff --git|\+\+\+) /.test(line) &&
      /(?:^|["\s])(?:[ab]\/)?\.github\/workflows(?:\/|(?=["\s]|$))/.test(line)
    ) {
      paths.add('.github/workflows/<quoted-path>');
    }
  }
  return [...paths].sort();
}

export function assertNoWorkflowPatch(patch) {
  const hits = workflowPathsInPatch(patch);
  if (hits.length === 0) return hits;
  throw new Error(
    `Factory candidates must not change GitHub workflow files: ${hits.join(', ')}. ` +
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
  process.stdout.write('Factory candidate does not change GitHub workflow files.\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
