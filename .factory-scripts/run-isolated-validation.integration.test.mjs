import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('./run-isolated-validation.sh', import.meta.url));
const helper = fileURLToPath(new URL('./validation-report.mjs', import.meta.url));

function runValidation(outcomes) {
  const root = mkdtempSync(join(process.cwd(), '.tmp-isolated-validation-'));
  try {
    const workspace = join(root, 'workspace');
    const bin = join(root, 'bin');
    const cache = join(root, 'cache');
    const store = join(root, 'store');
    for (const directory of [workspace, bin, cache, store]) mkdirSync(directory);
    writeFileSync(join(workspace, 'README.md'), 'fixture\n');
    const patch = join(root, 'change.patch');
    const report = join(root, 'validation-report.json');
    const count = join(root, 'docker-count');
    writeFileSync(patch, 'fixture patch\n');
    const docker = join(bin, 'docker');
    writeFileSync(
      docker,
      `#!/usr/bin/env bash
set -euo pipefail
count="$(cat "$STUB_DOCKER_COUNT_FILE" 2>/dev/null || echo 0)"
IFS=, read -ra outcomes <<<"$STUB_DOCKER_OUTCOMES"
outcome="\${outcomes[$count]:-0}"
echo "$((count + 1))" > "$STUB_DOCKER_COUNT_FILE"
echo "AWS_SECRET_ACCESS_KEY=stubsecret"
echo "mysql://user:password@db/prod" >&2
exit "$outcome"
`,
    );
    chmodSync(docker, 0o755);
    const result = spawnSync('bash', [runner], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        GITHUB_WORKSPACE: workspace,
        RUNNER_TEMP: root,
        VALIDATION_IMAGE: 'stub-image',
        COREPACK_CACHE: cache,
        PNPM_STORE: store,
        VALIDATION_REPORT_HELPER: helper,
        VALIDATION_REPORT_PATH: report,
        VALIDATION_BASE_SHA: 'a'.repeat(40),
        VALIDATION_PATCH_PATH: patch,
        VALIDATION_GENERATION: '0',
        VALIDATION_CANDIDATE_KIND: 'initial',
        GITHUB_RUN_ID: '123',
        GITHUB_RUN_ATTEMPT: '1',
        STUB_DOCKER_COUNT_FILE: count,
        STUB_DOCKER_OUTCOMES: outcomes.join(','),
      },
    });
    return {
      result,
      report: JSON.parse(readFileSync(report, 'utf8')),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test(
  'isolated runner executes deterministic, nondeterministic, infrastructure, and pass paths',
  { skip: process.platform === 'win32' ? 'requires the canonical Linux runner' : false },
  () => {
    const deterministic = runValidation([64, 64]);
    assert.equal(deterministic.result.status, 64);
    assert.equal(deterministic.report.repairable, true);
    assert.equal(deterministic.report.failureCategory, 'format');

    const nondeterministic = runValidation([64, 0]);
    assert.equal(nondeterministic.result.status, 64);
    assert.equal(nondeterministic.report.repairable, false);
    assert.equal(nondeterministic.report.failureCategory, 'nondeterministic');

    const infrastructure = runValidation([125]);
    assert.equal(infrastructure.result.status, 125);
    assert.equal(infrastructure.report.repairable, false);
    assert.equal(infrastructure.report.failureCategory, 'infrastructure');

    const passed = runValidation(Array(8).fill(0));
    assert.equal(passed.result.status, 0);
    assert.equal(passed.report.entries.length, 8);
    assert.equal(passed.report.failedGate, null);

    for (const report of [
      deterministic.report,
      nondeterministic.report,
      infrastructure.report,
      passed.report,
    ]) {
      assert.doesNotMatch(JSON.stringify(report), /stubsecret|user:password/);
    }
  },
);
