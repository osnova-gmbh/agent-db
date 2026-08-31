import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertNoWorkflowPatch } from './reject-workflow-patch.mjs';

export const CANDIDATE_VERSION = 1;
export const MAX_PATCH_BYTES = 5 * 1024 * 1024;
export const MAX_SUMMARY_BYTES = 8 * 1024;

const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const POSITIVE_INTEGER = /^[1-9][0-9]*$/;

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function createCandidateMetadata({
  baseSha,
  patchSha256,
  priorPatchSha256 = null,
  generation,
  candidateKind,
  workflowRun,
  workflowAttempt,
}) {
  const metadata = {
    version: CANDIDATE_VERSION,
    baseSha,
    patchSha256,
    priorPatchSha256,
    generation: Number(generation),
    candidateKind,
    workflowRun: String(workflowRun),
    workflowAttempt: Number(workflowAttempt),
  };
  validateCandidateMetadata(metadata);
  return metadata;
}

export function validateCandidateMetadata(metadata) {
  invariant(metadata?.version === CANDIDATE_VERSION, 'invalid candidate metadata version');
  invariant(SHA.test(String(metadata.baseSha)), 'invalid candidate base SHA');
  invariant(DIGEST.test(String(metadata.patchSha256)), 'invalid candidate patch digest');
  invariant(
    Number.isInteger(metadata.generation) && metadata.generation >= 0 && metadata.generation <= 2,
    'invalid candidate generation',
  );
  invariant(
    metadata.candidateKind === (metadata.generation === 0 ? 'initial' : 'repaired'),
    'candidate kind does not match generation',
  );
  invariant(POSITIVE_INTEGER.test(String(metadata.workflowRun)), 'invalid candidate workflow run');
  invariant(
    Number.isInteger(metadata.workflowAttempt) && metadata.workflowAttempt > 0,
    'invalid candidate workflow attempt',
  );
  if (metadata.generation === 0) {
    invariant(metadata.priorPatchSha256 === null, 'initial candidate has a prior patch digest');
  } else {
    invariant(
      DIGEST.test(String(metadata.priorPatchSha256)),
      'repaired candidate lacks prior digest',
    );
    invariant(
      metadata.priorPatchSha256 !== metadata.patchSha256,
      'repair did not replace the candidate patch',
    );
  }
  return metadata;
}

export function packageCandidate({
  patchPath,
  summaryPath,
  outputDirectory,
  baseSha,
  generation,
  candidateKind,
  workflowRun,
  workflowAttempt,
  priorPatchSha256 = null,
}) {
  const patchSize = statSync(patchPath).size;
  const summarySize = statSync(summaryPath).size;
  invariant(
    patchSize > 0 && patchSize <= MAX_PATCH_BYTES,
    'candidate patch is missing or oversized',
  );
  invariant(
    summarySize > 0 && summarySize <= MAX_SUMMARY_BYTES,
    'candidate summary is missing or oversized',
  );
  assertNoWorkflowPatch(readFileSync(patchPath, 'utf8'));
  const metadata = createCandidateMetadata({
    baseSha,
    patchSha256: sha256File(patchPath),
    priorPatchSha256,
    generation,
    candidateKind,
    workflowRun,
    workflowAttempt,
  });
  mkdirSync(outputDirectory, { recursive: true });
  copyFileSync(patchPath, join(outputDirectory, 'change.patch'));
  copyFileSync(summaryPath, join(outputDirectory, 'implementation-summary.md'));
  writeFileSync(join(outputDirectory, 'base-sha'), `${baseSha}\n`);
  writeFileSync(join(outputDirectory, 'candidate.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  return metadata;
}

export function verifyCandidatePackage(directory) {
  const root = resolve(directory);
  const metadata = JSON.parse(readFileSync(join(root, 'candidate.json'), 'utf8'));
  validateCandidateMetadata(metadata);
  invariant(
    readFileSync(join(root, 'base-sha'), 'utf8').trim() === metadata.baseSha,
    'base SHA drift',
  );
  invariant(sha256File(join(root, 'change.patch')) === metadata.patchSha256, 'patch digest drift');
  const patchSize = statSync(join(root, 'change.patch')).size;
  const summarySize = statSync(join(root, 'implementation-summary.md')).size;
  invariant(
    patchSize > 0 && patchSize <= MAX_PATCH_BYTES,
    'candidate patch is missing or oversized',
  );
  invariant(
    summarySize > 0 && summarySize <= MAX_SUMMARY_BYTES,
    'candidate summary is missing or oversized',
  );
  assertNoWorkflowPatch(readFileSync(join(root, 'change.patch'), 'utf8'));
  return metadata;
}

function options(argv) {
  return Object.fromEntries(
    argv.map((value) => {
      const match = value.match(/^--([^=]+)=(.*)$/s);
      invariant(match, `invalid option: ${value}`);
      return [match[1], match[2]];
    }),
  );
}

function main(argv = process.argv.slice(2)) {
  const [operation, ...rest] = argv;
  const value = options(rest);
  if (operation === 'verify') {
    verifyCandidatePackage(value.dir);
    return;
  }
  invariant(operation === 'pack', 'operation must be pack or verify');
  packageCandidate({
    patchPath: value.patch,
    summaryPath: value.summary,
    outputDirectory: value.out,
    baseSha: value.base,
    generation: Number(value.generation),
    candidateKind: value.kind,
    workflowRun: value.run,
    workflowAttempt: Number(value.attempt),
    priorPatchSha256: value.prior || null,
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exitCode = 1;
  }
}
