#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  ACTIVE_STATUSES,
  canonicalJson,
  computeSchedule,
  createInitialState,
  normalizeEnablementEvidence,
  proposeLiveEnablement,
  sha256,
  validateState,
} from './scheduler.mjs';

const root = resolve(import.meta.dirname, '../..');
const manifestPath = resolve(
  root,
  'docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json',
);
const statePath = resolve(root, 'docs/sprints/001-agent-db-canonical-implementation/state.json');
const evidenceRel = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001o-dry-run.json';
const dispatchLogRel = 'docs/sprints/001-agent-db-canonical-implementation/dispatch-log-000.md';
const args = new Set(process.argv.slice(2));
const GIT_SHA = /^[a-f0-9]{40}$/;

function gitIsAncestor(ancestor, descendant) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd: root,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function hasConcurrentSprintWork(state) {
  return Object.values(state.tasks).some(
    (record) => ACTIVE_STATUSES.has(record.status) || record.dispatchReservation,
  );
}

async function writeEnablementPlan(manifest, state) {
  if (process.env.GITHUB_EVENT_NAME && process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch')
    throw new Error('enablement requires workflow_dispatch');
  if (process.env.DRY_RUN === 'true') throw new Error('enablement is not a dry run');
  const actor = process.env.GITHUB_ACTOR;
  if (!actor) throw new Error('enablement requires GITHUB_ACTOR');

  const evidenceBytes = await readFile(resolve(root, evidenceRel));
  const dispatchLogBytes = await readFile(resolve(root, dispatchLogRel));
  const evidence = JSON.parse(evidenceBytes.toString('utf8'));
  const normalized = normalizeEnablementEvidence(evidence);
  const capturedCommit = process.env.GITHUB_SHA;
  const testedCommitIsAncestor =
    process.env.TESTED_COMMIT_IS_ANCESTOR === 'true' ||
    (GIT_SHA.test(normalized.testedCommit ?? '') &&
      GIT_SHA.test(capturedCommit ?? '') &&
      gitIsAncestor(normalized.testedCommit, capturedCommit));
  const proposed = proposeLiveEnablement(state, evidence, dispatchLogBytes, {
    evidencePath: evidenceRel,
    evidenceSha256: sha256(evidenceBytes),
    testedCommit: normalized.testedCommit,
    schedulerRun: normalized.schedulerRun,
    schedulerAttempt: normalized.schedulerAttempt,
    manifestDigest: normalized.manifestDigest,
    stateDigest: normalized.stateDigest,
    protectionDigest: normalized.protectionDigest,
    workflowSha: normalized.workflowSha,
    frontier: normalized.frontier,
    testedCommitIsAncestor,
    noConcurrentSprintWork: !hasConcurrentSprintWork(state),
    authorizedBy: actor,
    updateCommit: GIT_SHA.test(capturedCommit ?? '') ? capturedCommit : state.updateCommit,
    manifest,
  });
  const proposedBytes = canonicalJson(proposed);
  const writeProposed = process.argv
    .find((value) => value.startsWith('--write-proposed-state='))
    ?.slice('--write-proposed-state='.length);
  if (writeProposed) await writeFile(resolve(writeProposed), proposedBytes);
  process.stdout.write(
    canonicalJson({
      dryRun: false,
      enable: true,
      frontier: [],
      batch: [],
      proposedStateDigest: sha256(proposedBytes),
      liveEnablement: proposed.liveEnablement,
    }),
  );
}

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (args.has('--generate-initial')) {
    const commitArgument = process.argv.find((value) => value.startsWith('--commit='));
    const commit = commitArgument?.slice('--commit='.length) ?? process.env.GITHUB_SHA;
    if (!commit) throw new Error('--generate-initial requires --commit=<full-sha> or GITHUB_SHA');
    await writeFile(statePath, canonicalJson(createInitialState(manifest, commit)));
    return;
  }
  for (const command of [
    ['scripts/sprint-dag/parse-tasks.mjs', '--check'],
    ['scripts/sprint-dag/validate-graph.mjs'],
  ]) {
    const output = execFileSync(process.execPath, command, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (output) process.stderr.write(output);
  }
  const bytes = await readFile(statePath, 'utf8'),
    state = JSON.parse(bytes);
  validateState(state, manifest);
  if (args.has('--enable') || process.env.ENABLE === 'true') {
    await writeEnablementPlan(manifest, state);
    return;
  }
  const result = computeSchedule(manifest, state);
  process.stdout.write(
    canonicalJson({
      dryRun: true,
      frontier: result.frontier,
      batch: result.selected,
      blocked: result.blocked,
      transitions: Object.entries(result.state.tasks)
        .filter(([id, value]) => value.status !== state.tasks[id].status)
        .map(([id, value]) => ({ id, from: state.tasks[id].status, to: value.status })),
    }),
  );
}
main().catch((error) => {
  console.error(error.stack);
  process.exitCode = 1;
});
