import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalJson,
  createInitialState,
  proposeLiveEnablement,
  schedulerAttestation,
  sha256,
  STATE_PATH,
} from './scheduler.mjs';
import { classifySchedulerPr, validateStatePr } from './scheduler-state-pr.mjs';

const base = '1'.repeat(40),
  head = '2'.repeat(40),
  workflow = '3'.repeat(40),
  digest = 'a'.repeat(64);
const manifest = {
  canonicalAuthorityVersion: '1.1',
  canonicalAuthorityChecksum: digest,
  sourceDigest: digest,
  profiles: { baseline: { optional: false, selectable: true } },
  tasks: {
    A: {
      id: 'A',
      phase: 'A',
      stage: 0,
      kind: 'implementation',
      profile: 'baseline',
      controlPlane: false,
      executionMode: 'agent',
      dispatchable: true,
      dependencies: [],
      requiredLeaves: [],
      resources: [],
      migrationSlot: null,
      source: 'a.md',
    },
  },
  edges: [],
};
function valid() {
  const beforeState = createInitialState(manifest, base),
    afterState = structuredClone(beforeState);
  afterState.baseCommit = beforeState.updateCommit;
  afterState.updateCommit = head;
  const beforeBytes = canonicalJson(beforeState),
    afterBytes = canonicalJson(afterState);
  return {
    schedulerBot: 'scheduler[bot]',
    pr: {
      headRef: 'sprint-001/state-12-3',
      headRepository: 'o/r',
      repository: 'o/r',
      author: 'scheduler[bot]',
      baseSha: base,
      headSha: head,
      defaultBranch: 'main',
    },
    changes: [{ path: STATE_PATH, type: 'regular', status: 'modified', modeChanged: false }],
    manifest,
    beforeState,
    afterState,
    beforeBytes,
    afterBytes,
    sourceRun: {
      path: '.github/workflows/sprint-001-scheduler.yml',
      attempt: 3,
      workflowSha: workflow,
      headBranch: 'main',
    },
    transitionOptions: {},
    attestation: schedulerAttestation(
      { repository: 'o/r', run: 12, attempt: 3, workflow, base, head, manifestDigest: digest },
      beforeBytes,
      afterBytes,
    ),
  };
}
test('accepts a state-only live-enablement PR and rejects cron enablement', () => {
  const beforeState = createInitialState(manifest, base),
    log = 'dispatch-log-000\n',
    evidencePath = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001o-dry-run.json',
    afterState = proposeLiveEnablement(
      beforeState,
      {
        verdict: 'PASS — DRY RUN ONLY',
        evidencePath,
        testedCommit: base,
        schedulerRun: 12,
        schedulerAttempt: 3,
        manifestDigest: digest,
        stateDigest: digest,
        protectionDigest: digest,
        workflowSha: workflow,
        dispatchLogSha256: sha256(log),
        frontier: ['A-001'],
        noSideEffects: true,
      },
      log,
      {
        evidencePath,
        evidenceSha256: 'b'.repeat(64),
        testedCommit: base,
        schedulerRun: 12,
        schedulerAttempt: 3,
        manifestDigest: digest,
        stateDigest: digest,
        protectionDigest: digest,
        workflowSha: workflow,
        frontier: ['A-001'],
        testedCommitIsAncestor: true,
        noConcurrentSprintWork: true,
        authorizedBy: 'dhosno',
        updateCommit: head,
        manifest,
      },
    ),
    beforeBytes = canonicalJson(beforeState),
    afterBytes = canonicalJson(afterState),
    input = {
      schedulerBot: 'scheduler[bot]',
      pr: {
        headRef: 'sprint-001/state-12-3',
        headRepository: 'o/r',
        repository: 'o/r',
        author: 'scheduler[bot]',
        baseSha: base,
        headSha: head,
        defaultBranch: 'main',
      },
      changes: [{ path: STATE_PATH, type: 'regular', status: 'modified', modeChanged: false }],
      manifest,
      beforeState,
      afterState,
      beforeBytes,
      afterBytes,
      sourceRun: {
        path: '.github/workflows/sprint-001-scheduler.yml',
        attempt: 3,
        workflowSha: workflow,
        headBranch: 'main',
      },
      transitionOptions: { eventName: 'workflow_dispatch', authorizedHuman: true },
      attestation: schedulerAttestation(
        { repository: 'o/r', run: 12, attempt: 3, workflow, base, head, manifestDigest: digest },
        beforeBytes,
        afterBytes,
      ),
    };
  assert.equal(validateStatePr(input), true);
  input.transitionOptions = { eventName: 'schedule' };
  assert.throws(() => validateStatePr(input), /authorized manual/);
});

test('recognizes only exact Scheduler identity and validates state-only attestation', () => {
  assert.equal(validateStatePr(valid()), true);
  assert.equal(classifySchedulerPr({ headRef: 'feature' }, 'x').scheduler, false);
});
for (const mutate of [
  (v) => {
    v.pr.author = 'scheduler-lookalike[bot]';
  },
  (v) => {
    v.pr.author = 'factory[bot]';
  },
  (v) => {
    v.pr.author = 'github-actions[bot]';
  },
  (v) => {
    v.pr.headRef = 'sprint-001/state-12-3-extra';
  },
  (v) => {
    v.pr.headRepository = 'fork/r';
  },
  (v) => {
    v.changes.push({ path: 'README.md', type: 'regular', status: 'modified' });
  },
  (v) => {
    v.attestation.stateAfter = digest;
  },
  (v) => {
    v.attestation = null;
  },
  (v) => {
    v.sourceRun.path = '.github/workflows/lookalike.yml';
  },
])
  test('rejects Scheduler state PR lookalike', () => {
    const value = valid();
    mutate(value);
    assert.throws(() => validateStatePr(value));
  });
