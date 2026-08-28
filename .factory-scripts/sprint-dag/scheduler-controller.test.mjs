import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceStateControl, validateManualCompletionEvidence } from './scheduler-controller.mjs';

const sha = 'a'.repeat(40);

function evidence() {
  return {
    type: 'manual-verified-existing-implementation',
    taskId: 'A-001',
    pullRequest: {
      merged: true,
      headSha: sha,
      mergeCommitSha: sha,
    },
    defaultBranch: {
      headSha: sha,
      containsMerge: true,
    },
    validation: {
      runId: 123,
      workflowPath: '.github/workflows/pr-validation.yml',
      workflowSha: sha,
    },
  };
}

test('accepts source-pinned manual completion evidence on the default branch', () => {
  assert.equal(validateManualCompletionEvidence('A-001', evidence()), true);
});

test('advances scheduler compare-and-swap identity to the proposal base', () => {
  const before = {
    baseCommit: 'b'.repeat(40),
    updateCommit: 'c'.repeat(40),
    dispatchEnabled: true,
    liveEnablement: { legacy: true },
  };
  const after = structuredClone(before);
  assert.equal(advanceStateControl(before, after, sha), after);
  assert.equal(after.baseCommit, before.updateCommit);
  assert.equal(after.updateCommit, sha);
  assert.equal(Object.hasOwn(after, 'dispatchEnabled'), false);
  assert.equal(Object.hasOwn(after, 'liveEnablement'), false);
  assert.throws(() => advanceStateControl(before, after, 'not-a-sha'), /invalid/);
});

for (const mutate of [
  (value) => {
    value.taskId = 'A-002';
  },
  (value) => {
    value.pullRequest.mergeCommitSha = null;
  },
  (value) => {
    value.defaultBranch.containsMerge = false;
  },
  (value) => {
    value.validation.workflowPath = '.github/workflows/lookalike.yml';
  },
]) {
  test('rejects incomplete manual completion evidence', () => {
    const value = evidence();
    mutate(value);
    assert.throws(() => validateManualCompletionEvidence('A-001', value), /incomplete/);
  });
}
