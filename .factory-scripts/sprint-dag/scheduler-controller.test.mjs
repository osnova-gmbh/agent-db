import assert from 'node:assert/strict';
import test from 'node:test';
import { validateManualCompletionEvidence } from './scheduler-controller.mjs';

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
