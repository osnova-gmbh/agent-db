import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { classifyValidationJob } from './classify-validation.mjs';
import {
  CANDIDATE_FAILURE_EXIT,
  VALIDATION_GATES,
  VALIDATION_GATE_CATEGORIES,
  createValidationReport,
  recordValidationEntry,
} from './validation-report.mjs';

function report(generation) {
  return createValidationReport({
    baseSha: 'a'.repeat(40),
    patchSha256: 'b'.repeat(64),
    generation,
    candidateKind: generation === 0 ? 'initial' : 'repaired',
    workflowRun: '123',
    workflowAttempt: 1,
    startedAt: '2026-01-01T00:00:00.000Z',
  });
}

function pass(generation) {
  const value = report(generation);
  for (const id of VALIDATION_GATES) {
    recordValidationEntry(value, {
      id,
      category: VALIDATION_GATE_CATEGORIES[id],
      command: `run ${id}`,
      exit: 0,
      durationMs: 1,
      stdout: '',
      stderr: '',
    });
  }
  return value;
}

function fail(generation, { repairable = true } = {}) {
  const value = report(generation);
  recordValidationEntry(value, {
    id: 'format:check',
    category: VALIDATION_GATE_CATEGORIES['format:check'],
    command: 'run format:check',
    exit: repairable ? CANDIDATE_FAILURE_EXIT : 1,
    confirmationExit: repairable ? CANDIDATE_FAILURE_EXIT : null,
    execution: repairable ? 'candidate' : 'infrastructure',
    durationMs: 1,
    stdout: '',
    stderr: '',
  });
  return value;
}

function runCli(generation, value) {
  const root = mkdtempSync(join(tmpdir(), 'classify-validation-'));
  const reportPath = join(root, 'validation-report.json');
  const outputPath = join(root, 'github-output');
  writeFileSync(reportPath, `${JSON.stringify(value)}\n`);
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./classify-validation.mjs', import.meta.url)),
      `--generation=${generation}`,
      '--candidate=success',
      '--dependencies=success',
      `--report=${reportPath}`,
      `--github-output=${outputPath}`,
    ],
    { encoding: 'utf8' },
  );
  return {
    ...result,
    output: readFileSync(outputPath, 'utf8'),
  };
}

test('validation dispositions form the bounded repair transition matrix', () => {
  for (const generation of [0, 1, 2]) {
    assert.deepEqual(
      classifyValidationJob({
        generation,
        candidateOutcome: 'success',
        dependenciesOutcome: 'success',
        report: pass(generation),
      }),
      {
        passed: true,
        repairable: false,
        failedGate: 'none',
        failureCategory: 'none',
        disposition: 'select',
        jobSucceeds: true,
      },
    );
  }

  for (const generation of [0, 1]) {
    const result = classifyValidationJob({
      generation,
      candidateOutcome: 'success',
      dependenciesOutcome: 'success',
      report: fail(generation),
    });
    assert.equal(result.disposition, 'repair');
    assert.equal(result.jobSucceeds, true);
    assert.equal(result.passed, false);
  }

  const exhausted = classifyValidationJob({
    generation: 2,
    candidateOutcome: 'success',
    dependenciesOutcome: 'success',
    report: fail(2),
  });
  assert.equal(exhausted.disposition, 'exhausted');
  assert.equal(exhausted.jobSucceeds, false);
});

test('non-repairable and infrastructure failures remain terminal', () => {
  const nonRepairable = classifyValidationJob({
    generation: 0,
    candidateOutcome: 'success',
    dependenciesOutcome: 'success',
    report: fail(0, { repairable: false }),
  });
  assert.equal(nonRepairable.disposition, 'terminal');
  assert.equal(nonRepairable.jobSucceeds, false);

  for (const [candidateOutcome, dependenciesOutcome, failedGate] of [
    ['failure', 'skipped', 'candidate-integrity'],
    ['success', 'failure', 'dependency-preparation'],
    ['success', 'success', 'missing-artifact'],
  ]) {
    const result = classifyValidationJob({
      generation: 0,
      candidateOutcome,
      dependenciesOutcome,
      report: null,
    });
    assert.equal(result.failedGate, failedGate);
    assert.equal(result.failureCategory, 'infrastructure');
    assert.equal(result.jobSucceeds, false);
  }
});

test('classifier CLI writes GitHub outputs and returns disposition exit status', () => {
  for (const [generation, value, status, disposition] of [
    [0, pass(0), 0, 'select'],
    [0, fail(0), 0, 'repair'],
    [0, fail(0, { repairable: false }), 1, 'terminal'],
    [2, fail(2), 1, 'exhausted'],
  ]) {
    const result = runCli(generation, value);
    assert.equal(result.status, status, result.stderr);
    assert.match(result.output, new RegExp(`^disposition=${disposition}$`, 'm'));
    assert.match(result.output, /^passed=(?:true|false)$/m);
    assert.match(result.output, /^repairable=(?:true|false)$/m);
  }
});

test('classifier rejects a report from a different generation', () => {
  assert.throws(
    () =>
      classifyValidationJob({
        generation: 1,
        candidateOutcome: 'success',
        dependenciesOutcome: 'success',
        report: pass(0),
      }),
    /generation mismatch/,
  );
});
