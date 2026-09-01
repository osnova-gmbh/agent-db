#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalJson,
  computeSchedule,
  createInitialState,
  reconcile,
  reserveSelected,
  sha256,
  validateState,
  validateTransition,
} from './scheduler.mjs';
import { ROOT_DIR, PATHS } from './config.mjs';

const root = ROOT_DIR;
const manifestPath = resolve(root, PATHS.manifest);
const statePath = resolve(root, PATHS.state);
const args = new Set(process.argv.slice(2));
const GIT_SHA = /^[a-f0-9]{40}$/;

function opt(name) {
  const prefix = `--${name}=`;
  const value = process.argv.find((arg) => arg.startsWith(prefix));
  return value?.slice(prefix.length);
}

export function validateManualCompletionEvidence(taskId, evidence) {
  if (
    evidence.taskId !== taskId ||
    evidence.type !== 'manual-verified-existing-implementation' ||
    evidence.pullRequest?.merged !== true ||
    !GIT_SHA.test(evidence.pullRequest?.headSha ?? '') ||
    !GIT_SHA.test(evidence.pullRequest?.mergeCommitSha ?? '') ||
    evidence.defaultBranch?.containsMerge !== true ||
    !GIT_SHA.test(evidence.defaultBranch?.headSha ?? '') ||
    !Number.isInteger(evidence.validation?.runId) ||
    evidence.validation?.workflowPath !== '.github/workflows/pr-validation.yml' ||
    !GIT_SHA.test(evidence.validation?.workflowSha ?? '')
  )
    throw new Error('manual completion evidence is incomplete');
  return true;
}

export function advanceStateControl(before, after, updateCommit) {
  if (!GIT_SHA.test(updateCommit ?? '')) throw new Error('state update commit is invalid');
  after.baseCommit = before.updateCommit;
  after.updateCommit = updateCommit;
  delete after.dispatchEnabled;
  delete after.liveEnablement;
  return after;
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
    ['.factory-scripts/sprint-dag/parse-tasks.mjs', '--check'],
    ['.factory-scripts/sprint-dag/validate-graph.mjs'],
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

  const isLive = process.env.DRY_RUN !== 'true';
  const baseSha = process.env.GITHUB_SHA;

  if (args.has('--reconcile')) {
    if (!isLive) throw new Error('--reconcile requires DRY_RUN != true');
    if (!GIT_SHA.test(baseSha ?? '')) throw new Error('GITHUB_SHA is required for --reconcile');
    const evidencePath = opt('evidence');
    if (!evidencePath) throw new Error('--reconcile requires --evidence=<path>');
    const evidence = JSON.parse(await readFile(resolve(evidencePath), 'utf8'));
    const reconciled = reconcile(state, evidence.evidenceByTask, evidence.trust);
    if (!reconciled.transitions.length) {
      process.stdout.write(canonicalJson({ action: 'none', reason: 'no trusted transitions' }));
      return;
    }
    advanceStateControl(state, reconciled.state, baseSha);
    validateTransition(state, reconciled.state, manifest);
    const afterBytes = canonicalJson(reconciled.state);
    const afterPath =
      opt('write-state') ?? resolve(process.env.RUNNER_TEMP ?? '/tmp', 'proposed-state.json');
    await writeFile(afterPath, afterBytes);
    process.stdout.write(
      canonicalJson({
        action: 'reconcile',
        transitions: reconciled.transitions,
        afterPath,
        afterDigest: sha256(afterBytes),
        baseSha,
        manifestDigest: manifest.sourceDigest,
      }),
    );
    return;
  }

  const completeTask = opt('complete-task');
  if (completeTask) {
    if (!isLive) throw new Error('--complete-task requires DRY_RUN != true');
    if (!GIT_SHA.test(baseSha ?? '')) throw new Error('GITHUB_SHA is required for --complete-task');
    if (
      process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      process.env.AUTHORIZED_HUMAN !== 'true'
    )
      throw new Error('manual completion requires an authorized workflow_dispatch');
    const evidencePath = opt('completion-evidence');
    if (!evidencePath) throw new Error('--complete-task requires --completion-evidence=<path>');
    const evidence = JSON.parse(await readFile(resolve(evidencePath), 'utf8'));
    const record = state.tasks[completeTask];
    if (
      !record ||
      !['dispatched', 'in_progress', 'failed'].includes(record.status) ||
      !record.dispatchReservation
    )
      throw new Error(`${completeTask} is not reserved`);
    validateManualCompletionEvidence(completeTask, evidence);
    const next = structuredClone(state);
    next.tasks[completeTask].status = 'completed';
    next.tasks[completeTask].completionEvidence = evidence;
    advanceStateControl(state, next, baseSha);
    validateTransition(state, next, manifest, {
      eventName: process.env.GITHUB_EVENT_NAME,
      authorizedHuman: true,
    });
    const afterBytes = canonicalJson(next);
    const afterPath =
      opt('write-state') ?? resolve(process.env.RUNNER_TEMP ?? '/tmp', 'proposed-state.json');
    await writeFile(afterPath, afterBytes);
    process.stdout.write(
      canonicalJson({
        action: 'complete',
        transitions: [{ id: completeTask, from: record.status, to: 'completed' }],
        afterPath,
        afterDigest: sha256(afterBytes),
        baseSha,
        manifestDigest: manifest.sourceDigest,
      }),
    );
    return;
  }

  const result = computeSchedule(manifest, state);

  if (args.has('--reserve')) {
    if (!isLive) throw new Error('--reserve requires DRY_RUN != true');
    if (!result.selected.length) {
      process.stdout.write(canonicalJson({ action: 'none', reason: 'empty batch' }));
      return;
    }
    if (!GIT_SHA.test(baseSha ?? '')) throw new Error('GITHUB_SHA is required for --reserve');
    reserveSelected(result, manifest, {
      baseSha,
    });
    advanceStateControl(state, result.state, baseSha);
    const afterBytes = canonicalJson(result.state);
    const afterPath =
      opt('write-state') ?? resolve(process.env.RUNNER_TEMP ?? '/tmp', 'proposed-state.json');
    await writeFile(afterPath, afterBytes);
    process.stdout.write(
      canonicalJson({
        action: 'reserve',
        batch: result.selected,
        afterPath,
        afterDigest: sha256(afterBytes),
        baseSha,
        manifestDigest: manifest.sourceDigest,
      }),
    );
    return;
  }

  if (args.has('--dispatch-workers')) {
    if (!isLive) throw new Error('--dispatch-workers requires DRY_RUN != true');
    const dispatched = Object.entries(state.tasks)
      .filter(([, r]) => r.status === 'dispatched' && r.dispatchReservation?.status === 'reserved')
      .map(([id, r]) => ({
        task_id: id,
        task_file: r.dispatchReservation.taskPath,
        dispatch_token: r.dispatchReservation.token,
        manifest_digest: r.dispatchReservation.manifestDigest,
        state_proposal_base_sha: r.dispatchReservation.stateProposalBaseSha,
      }));
    process.stdout.write(canonicalJson({ action: 'dispatch-workers', tasks: dispatched }));
    return;
  }

  process.stdout.write(
    canonicalJson({
      dryRun: !isLive,
      frontier: result.frontier,
      batch: result.selected,
      blocked: result.blocked,
      active: result.active,
      dispatched: Object.entries(state.tasks)
        .filter(([, r]) => r.status === 'dispatched')
        .map(([id]) => id),
      transitions: Object.entries(result.state.tasks)
        .filter(([id, value]) => value.status !== state.tasks[id].status)
        .map(([id, value]) => ({ id, from: state.tasks[id].status, to: value.status })),
    }),
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.stack);
    process.exitCode = 1;
  });
