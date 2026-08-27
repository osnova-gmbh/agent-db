import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createStateOnlyCommit,
  openStateOnlyPr,
  rejectOpenStatePrs,
  stateBranchName,
} from './create-state-pr.mjs';

function fakeApi(overrides = {}) {
  const calls = [];
  return {
    calls,
    async listPulls() {
      return overrides.pulls ?? [];
    },
    async createBlob() {
      return { sha: 'b'.repeat(40) };
    },
    async getCommit() {
      return { treeSha: 'c'.repeat(40) };
    },
    async createTree() {
      return { sha: 'd'.repeat(40) };
    },
    async createCommit() {
      return { sha: 'e'.repeat(40) };
    },
    async createRef(ref, sha) {
      calls.push(['createRef', ref, sha]);
    },
    async createPull(input) {
      calls.push(['createPull', input]);
      return { number: 7, html_url: 'https://example.test/pr/7' };
    },
  };
}

test('state branch names are exact and reject lookalikes', () => {
  assert.equal(stateBranchName(12, 3), 'sprint-001/state-12-3');
  assert.throws(() => stateBranchName(0, 1), /invalid/);
  assert.throws(() => stateBranchName('012', 1), /invalid/);
});

test('open Scheduler state PRs fail closed', () => {
  assert.equal(rejectOpenStatePrs([]), true);
  assert.throws(
    () => rejectOpenStatePrs([{ state: 'open', headRef: 'sprint-001/state-9-1' }]),
    /already exists/,
  );
});

test('creates a state-only commit on the attested branch', async () => {
  const api = fakeApi();
  const created = await createStateOnlyCommit(api, {
    run: 12,
    attempt: 3,
    baseSha: '1'.repeat(40),
    afterBytes: 'after\n',
    message: 'chore(scheduler): enable live Sprint 001 dispatch',
  });
  assert.deepEqual(created, { branch: 'sprint-001/state-12-3', headSha: 'e'.repeat(40) });
  assert.deepEqual(api.calls[0], ['createRef', 'refs/heads/sprint-001/state-12-3', 'e'.repeat(40)]);
  await assert.rejects(
    () =>
      createStateOnlyCommit(
        fakeApi({ pulls: [{ state: 'open', headRef: 'sprint-001/state-1-1' }] }),
        {
          run: 12,
          attempt: 3,
          baseSha: '1'.repeat(40),
          afterBytes: 'after\n',
          message: 'x',
        },
      ),
    /already exists/,
  );
});

test('opens only the exact Scheduler state PR', async () => {
  const api = fakeApi();
  const pull = await openStateOnlyPr(api, {
    run: 12,
    attempt: 3,
    defaultBranch: 'main',
    title: 'chore(scheduler): enable live Sprint 001 dispatch',
    body: 'enablement only',
  });
  assert.equal(pull.number, 7);
  assert.equal(api.calls[0][1].head, 'sprint-001/state-12-3');
  assert.equal(api.calls[0][1].base, 'main');
});
