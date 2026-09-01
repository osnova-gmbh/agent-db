import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { packageCandidate, verifyCandidatePackage } from './package-candidate.mjs';
import { selectValidatedCandidate, writeSelection } from './select-candidate.mjs';
import { createTerminalReport, validateTerminalReport } from './terminal-report.mjs';
import {
  CANDIDATE_FAILURE_EXIT,
  createValidationReport,
  recordValidationEntry,
  writeValidationReport,
} from './validation-report.mjs';

const baseSha = 'a'.repeat(40);
const workflowSha = 'b'.repeat(40);
const gates = [
  ['format:check', 'format'],
  ['lint', 'lint'],
  ['build+test', 'test'],
  ['factory-controller-tests', 'test'],
  ['check:scope', 'static-contract'],
  ['check:roles', 'static-contract'],
  ['check:normative', 'static-contract'],
  ['check:antisuppression', 'static-contract'],
];

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'factory-candidates-'));
  const candidates = join(root, 'candidates');
  const reports = join(root, 'reports');
  mkdirSync(candidates);
  mkdirSync(reports);
  return { root, candidates, reports };
}

function addCandidate(value, generation, priorPatchSha256 = null) {
  const input = join(value.root, `input-${generation}`);
  const output = join(value.candidates, `codex-candidate-101-${generation + 1}-g${generation}`);
  mkdirSync(input);
  writeFileSync(
    join(input, 'change.patch'),
    `diff --git a/example-${generation}.txt b/example-${generation}.txt\n` +
      `--- a/example-${generation}.txt\n+++ b/example-${generation}.txt\n` +
      `@@ -1 +1 @@\n-old\n+generation-${generation}\n`,
  );
  writeFileSync(join(input, 'summary.md'), `generation ${generation}\n`);
  return packageCandidate({
    patchPath: join(input, 'change.patch'),
    summaryPath: join(input, 'summary.md'),
    outputDirectory: output,
    baseSha,
    generation,
    candidateKind: generation === 0 ? 'initial' : 'repaired',
    workflowRun: '101',
    workflowAttempt: generation + 1,
    priorPatchSha256,
  });
}

function addReport(value, candidate, { pass, repairable = true, exit = 1 } = {}) {
  const report = createValidationReport({
    baseSha,
    patchSha256: candidate.patchSha256,
    generation: candidate.generation,
    candidateKind: candidate.candidateKind,
    workflowRun: candidate.workflowRun,
    workflowAttempt: candidate.workflowAttempt + 1,
    startedAt: '2026-01-01T00:00:00.000Z',
  });
  if (pass) {
    for (const [id, category] of gates) {
      recordValidationEntry(report, {
        id,
        category,
        command: `run ${id}`,
        exit: 0,
        durationMs: 1,
        stdout: '',
        stderr: '',
      });
    }
  } else {
    recordValidationEntry(report, {
      id: 'format:check',
      category: 'format',
      command: 'run format:check',
      exit: 0,
      durationMs: 1,
      stdout: '',
      stderr: '',
      execution: 'candidate',
    });
    recordValidationEntry(report, {
      id: 'lint',
      category: 'lint',
      command: 'corepack pnpm run lint',
      exit: repairable ? CANDIDATE_FAILURE_EXIT : exit,
      durationMs: 1,
      stdout: '',
      stderr: repairable ? 'lint failed' : 'docker unavailable',
      execution: repairable ? 'candidate' : 'infrastructure',
      confirmationExit: repairable ? CANDIDATE_FAILURE_EXIT : null,
    });
  }
  const directory = join(
    value.reports,
    `codex-validation-101-${candidate.workflowAttempt + 1}-g${candidate.generation}`,
  );
  mkdirSync(directory);
  const path = join(directory, 'validation-report.json');
  writeValidationReport(path, report);
  return report;
}

test('selects a first-pass repair after generation zero fails', () => {
  const value = fixture();
  const initial = addCandidate(value, 0);
  addReport(value, initial, { pass: false });
  const repaired = addCandidate(value, 1, initial.patchSha256);
  addReport(value, repaired, { pass: true });

  const selected = writeSelection({
    candidateRoot: value.candidates,
    reportRoot: value.reports,
    outputDirectory: join(value.root, 'selected'),
  });
  assert.equal(selected.generation, 1);
  assert.equal(
    JSON.parse(readFileSync(join(value.root, 'selected', 'candidate.json'), 'utf8')).patchSha256,
    repaired.patchSha256,
  );
});

test('selects a second-pass repair through a contiguous digest chain', () => {
  const value = fixture();
  const initial = addCandidate(value, 0);
  addReport(value, initial, { pass: false });
  const first = addCandidate(value, 1, initial.patchSha256);
  addReport(value, first, { pass: false });
  const second = addCandidate(value, 2, first.patchSha256);
  addReport(value, second, { pass: true });

  assert.equal(
    selectValidatedCandidate({
      candidateRoot: value.candidates,
      reportRoot: value.reports,
    }).candidate.generation,
    2,
  );
});

test('exhaustion and non-repairable generations cannot be selected', () => {
  const exhausted = fixture();
  const initial = addCandidate(exhausted, 0);
  addReport(exhausted, initial, { pass: false });
  const first = addCandidate(exhausted, 1, initial.patchSha256);
  addReport(exhausted, first, { pass: false });
  const second = addCandidate(exhausted, 2, first.patchSha256);
  addReport(exhausted, second, { pass: false });
  assert.throws(
    () =>
      selectValidatedCandidate({
        candidateRoot: exhausted.candidates,
        reportRoot: exhausted.reports,
      }),
    /exactly one generation/,
  );

  const blocked = fixture();
  const blockedInitial = addCandidate(blocked, 0);
  addReport(blocked, blockedInitial, { pass: false, repairable: false });
  const invalidRepair = addCandidate(blocked, 1, blockedInitial.patchSha256);
  addReport(blocked, invalidRepair, { pass: true });
  assert.throws(
    () =>
      selectValidatedCandidate({
        candidateRoot: blocked.candidates,
        reportRoot: blocked.reports,
      }),
    /without a repairable failure/,
  );
});

test('candidate selection fails closed on tampering and generation gaps', () => {
  const tampered = fixture();
  addCandidate(tampered, 0);
  const tamperedDirectory = join(tampered.candidates, 'codex-candidate-101-1-g0');
  writeFileSync(join(tamperedDirectory, 'change.patch'), 'tampered\n');
  assert.throws(() => verifyCandidatePackage(tamperedDirectory), /patch digest drift/);

  const gap = fixture();
  const initial = addCandidate(gap, 0);
  addReport(gap, initial, { pass: false });
  const second = addCandidate(gap, 2, initial.patchSha256);
  addReport(gap, second, { pass: true });
  assert.throws(
    () =>
      selectValidatedCandidate({
        candidateRoot: gap.candidates,
        reportRoot: gap.reports,
      }),
    /not contiguous/,
  );

  const forgedAttempt = fixture();
  const forged = addCandidate(forgedAttempt, 0);
  addReport(forgedAttempt, forged, { pass: true });
  const metadataPath = join(forgedAttempt.candidates, 'codex-candidate-101-1-g0', 'candidate.json');
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  writeFileSync(metadataPath, `${JSON.stringify({ ...metadata, workflowAttempt: 9 }, null, 2)}\n`);
  assert.throws(
    () =>
      selectValidatedCandidate({
        candidateRoot: forgedAttempt.candidates,
        reportRoot: forgedAttempt.reports,
      }),
    /artifact identity/,
  );
});

test('terminal report binds exhausted attempts to dispatch and workflow identity', () => {
  const value = fixture();
  const initial = addCandidate(value, 0);
  const firstReport = addReport(value, initial, { pass: false });
  const first = addCandidate(value, 1, initial.patchSha256);
  const secondReport = addReport(value, first, { pass: false });
  const second = addCandidate(value, 2, first.patchSha256);
  const thirdReport = addReport(value, second, { pass: false });
  const report = createTerminalReport({
    repository: 'owner/repo',
    issueNumber: 42,
    dispatchToken: 'dispatch-token',
    factoryRun: '101',
    factoryAttempt: 3,
    factoryWorkflowSha: workflowSha,
    candidateBaseSha: baseSha,
    conclusion: 'exhausted',
    failedGate: 'lint',
    reports: [firstReport, secondReport, thirdReport],
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(validateTerminalReport(report).terminalFailure, true);
  assert.throws(
    () => validateTerminalReport({ ...report, attempts: report.attempts.slice(0, 2) }),
    /all three failed generations/,
  );
  assert.throws(
    () =>
      validateTerminalReport({
        ...report,
        attempts: report.attempts.map((attempt, index) =>
          index === 0 ? { ...attempt, repairable: false } : attempt,
        ),
      }),
    /impossible/,
  );
  assert.throws(
    () => validateTerminalReport({ ...report, failedGate: 'build+test' }),
    /impossible repair history/,
  );
  assert.throws(
    () =>
      validateTerminalReport({
        ...report,
        attempts: report.attempts.map((attempt, index) =>
          index === 2 ? { ...attempt, repairable: false } : attempt,
        ),
      }),
    /all three failed generations/,
  );
  assert.throws(
    () => validateTerminalReport({ ...report, dispatchToken: '../unsafe' }),
    /dispatch token/,
  );
});

test('non-repairable terminal reports require a valid final failed generation', () => {
  const empty = {
    repository: 'owner/repo',
    issueNumber: 42,
    dispatchToken: 'dispatch-token',
    factoryRun: '101',
    factoryAttempt: 2,
    factoryWorkflowSha: workflowSha,
    candidateBaseSha: baseSha,
    conclusion: 'non-repairable',
    failedGate: 'lint',
    reports: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  assert.throws(() => createTerminalReport(empty), /non-repairable/);

  const initialOnly = fixture();
  const initial = addCandidate(initialOnly, 0);
  const initialFailure = addReport(initialOnly, initial, { pass: false, repairable: false });
  assert.doesNotThrow(() =>
    createTerminalReport({ ...empty, reports: [initialFailure], failedGate: 'lint' }),
  );

  const repaired = fixture();
  const generationZero = addCandidate(repaired, 0);
  const repairable = addReport(repaired, generationZero, { pass: false });
  const generationOne = addCandidate(repaired, 1, generationZero.patchSha256);
  const blocked = addReport(repaired, generationOne, { pass: false, repairable: false });
  assert.doesNotThrow(() =>
    createTerminalReport({ ...empty, reports: [repairable, blocked], failedGate: 'lint' }),
  );
  assert.throws(
    () =>
      createTerminalReport({
        ...empty,
        reports: [initialFailure, blocked],
        failedGate: 'lint',
      }),
    /impossible generation transition/,
  );
  assert.throws(
    () =>
      createTerminalReport({
        ...empty,
        reports: [repairable],
        failedGate: 'lint',
      }),
    /non-repairable/,
  );
});

test('terminal state machine rejects unrelated infrastructure after only repairable failures', () => {
  const value = fixture();
  const initial = addCandidate(value, 0);
  const repairable = addReport(value, initial, { pass: false });
  assert.throws(
    () =>
      createTerminalReport({
        repository: 'owner/repo',
        issueNumber: 42,
        dispatchToken: 'dispatch-token',
        factoryRun: '101',
        factoryAttempt: 2,
        factoryWorkflowSha: workflowSha,
        candidateBaseSha: baseSha,
        conclusion: 'infrastructure',
        failedGate: 'unrelated-stage',
        reports: [repairable],
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    /inconsistent attempt evidence/,
  );
});

test('workflow policy rejection is terminal without a validation attempt', () => {
  const report = createTerminalReport({
    repository: 'owner/repo',
    issueNumber: 42,
    dispatchToken: 'dispatch-token',
    factoryRun: '101',
    factoryAttempt: 1,
    factoryWorkflowSha: workflowSha,
    candidateBaseSha: baseSha,
    conclusion: 'policy-rejected',
    failedGate: 'workflow-patch',
    reports: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(report.attempts.length, 0);
  assert.throws(
    () => validateTerminalReport({ ...report, failedGate: 'generate' }),
    /policy rejection/,
  );
});

test('missing later-generation validation evidence preserves the prior repairable chain', () => {
  const value = fixture();
  const initial = addCandidate(value, 0);
  const repairable = addReport(value, initial, { pass: false });
  assert.doesNotThrow(() =>
    createTerminalReport({
      repository: 'owner/repo',
      issueNumber: 42,
      dispatchToken: 'dispatch-token',
      factoryRun: '101',
      factoryAttempt: 2,
      factoryWorkflowSha: workflowSha,
      candidateBaseSha: baseSha,
      conclusion: 'missing-artifact',
      failedGate: 'validation-generation-1-candidate-integrity',
      reports: [repairable],
      createdAt: '2026-01-01T00:00:00.000Z',
    }),
  );
});
