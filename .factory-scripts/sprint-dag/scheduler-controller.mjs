#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  ACTIVE_STATUSES,
  canonicalJson,
  computeSchedule,
  createInitialState,
  reserveSelected,
  sha256,
  validateState,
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
  const result = computeSchedule(manifest, state);

  if (args.has('--reserve')) {
    if (!isLive) throw new Error('--reserve requires DRY_RUN != true');
    if (!result.selected.length) {
      process.stdout.write(canonicalJson({ action: 'none', reason: 'empty batch' }));
      return;
    }
    const baseSha = process.env.GITHUB_SHA;
    if (!GIT_SHA.test(baseSha ?? '')) throw new Error('GITHUB_SHA is required for --reserve');
    reserveSelected(result, manifest, {
      dispatchEnabled: true,
      baseSha,
    });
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
        expected_state_sha: process.env.GITHUB_SHA,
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
main().catch((error) => {
  console.error(error.stack);
  process.exitCode = 1;
});
