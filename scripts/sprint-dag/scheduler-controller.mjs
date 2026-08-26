#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { canonicalJson, computeSchedule, createInitialState, validateState } from './scheduler.mjs';

const root = resolve(import.meta.dirname, '../..');
const manifestPath = resolve(
  root,
  'docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json',
);
const statePath = resolve(root, 'docs/sprints/001-agent-db-canonical-implementation/state.json');
const args = new Set(process.argv.slice(2));

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (args.has('--generate-initial')) {
    const commitArgument = process.argv.find((value) => value.startsWith('--commit='));
    const commit = commitArgument?.slice('--commit='.length) ?? process.env.GITHUB_SHA;
    if (!commit) throw new Error('--generate-initial requires --commit=<full-sha> or GITHUB_SHA');
    await writeFile(statePath, canonicalJson(createInitialState(manifest, commit)));
    return;
  }
  for (const args of [
    ['scripts/sprint-dag/parse-tasks.mjs', '--check'],
    ['scripts/sprint-dag/validate-graph.mjs'],
  ]) {
    const output = execFileSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (output) process.stderr.write(output);
  }
  const bytes = await readFile(statePath, 'utf8'),
    state = JSON.parse(bytes);
  validateState(state, manifest);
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
