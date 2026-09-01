import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalJson,
  completeEvidence,
  computeSchedule,
  createInitialState,
  reconcile,
  reserveSelected,
  schedulerAttestation,
  sha256,
  STATUSES,
  validateState,
  validateTransition,
} from './scheduler.mjs';
import { createTerminalReport } from '../terminal-report.mjs';

const sha = '1'.repeat(40),
  nextSha = '2'.repeat(40),
  digest = 'a'.repeat(64);
function fixture() {
  const task = (id, extra = {}) => ({
    id,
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
    source: `${id}.md`,
    ...extra,
  });
  return {
    manifestVersion: 1,
    canonicalAuthorityVersion: '1.1',
    canonicalAuthorityChecksum: digest,
    sourceDigest: digest,
    profiles: { baseline: { optional: false, selectable: true } },
    tasks: {
      A: task('A', { gateMemberships: ['G'] }),
      B: task('B', { dependencies: ['G'] }),
      C: task('C', { stage: 1, resources: ['db'], migrationSlot: 'one' }),
      D: task('D', { stage: 1, resources: ['db'] }),
      G: {
        ...task('G'),
        kind: 'gate',
        executionMode: 'gate',
        dispatchable: false,
        requiredLeaves: ['A'],
      },
      ZERO: {
        ...task('ZERO'),
        phase: '0',
        stage: null,
        profile: 'control-plane',
        controlPlane: true,
        dispatchable: false,
      },
    },
    edges: [
      { from: 'A', to: 'G', type: 'gateMembership' },
      { from: 'G', to: 'B', type: 'dependency' },
    ],
  };
}

test('initial state contains only candidates and all statuses are recognized', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha);
  assert.deepEqual(Object.keys(state.tasks), ['A', 'B', 'C', 'D']);
  for (const status of STATUSES) {
    const copy = structuredClone(state);
    copy.tasks.A.status = status;
    if (['dispatched', 'in_progress'].includes(status))
      copy.tasks.A.dispatchReservation = reservation(manifest, 'A');
    assert.doesNotThrow(() => validateState(copy, manifest));
  }
  const bad = structuredClone(state);
  bad.tasks.A.status = 'skipped';
  assert.throws(() => validateState(bad, manifest), /invalid status/);
});

test('transition table allows lifecycle and rejects illegal completion', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha);
  for (const [from, to] of [
    ['pending', 'ready'],
    ['ready', 'blocked'],
    ['blocked', 'pending'],
    ['failed', 'pending'],
  ]) {
    const before = structuredClone(state),
      after = structuredClone(state);
    before.tasks.A.status = from;
    after.tasks.A.status = to;
    after.baseCommit = before.updateCommit;
    assert.doesNotThrow(() => validateTransition(before, after, manifest));
  }
  for (const from of ['pending', 'blocked']) {
    const before = structuredClone(state),
      after = structuredClone(state);
    before.tasks.A.status = from;
    after.tasks.A = {
      status: 'dispatched',
      dispatchReservation: reservation(manifest, 'A'),
    };
    after.baseCommit = before.updateCommit;
    assert.doesNotThrow(() => validateTransition(before, after, manifest));
  }
  const bad = structuredClone(state);
  bad.tasks.A.status = 'completed';
  bad.baseCommit = state.updateCommit;
  assert.throws(() => validateTransition(state, bad, manifest), /illegal transition/);
  const controlMutation = structuredClone(state);
  controlMutation.baseCommit = state.updateCommit;
  controlMutation.maxConcurrent++;
  assert.throws(() => validateTransition(state, controlMutation, manifest), /control state/);
  const silentTaskMutation = structuredClone(state);
  silentTaskMutation.baseCommit = state.updateCommit;
  silentTaskMutation.tasks.A.unrelated = true;
  assert.throws(
    () => validateTransition(state, silentTaskMutation, manifest),
    /without a status transition/,
  );
  const legacy = structuredClone(state),
    migrated = structuredClone(state);
  legacy.dispatchEnabled = true;
  legacy.liveEnablement = { obsolete: true };
  migrated.baseCommit = legacy.updateCommit;
  assert.doesNotThrow(() => validateTransition(legacy, migrated, manifest));
});

test('member satisfies gate without waiting on it; locks and ordering bound batch', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha);
  state.maxConcurrent = 2;
  let result = computeSchedule(manifest, state);
  assert.deepEqual(result.frontier, ['A', 'C', 'D']);
  assert.deepEqual(result.selected, ['A', 'C']);
  state.tasks.A.status = 'completed';
  result = computeSchedule(manifest, state);
  assert.deepEqual(result.frontier, ['B', 'C', 'D']);
  result = reserveSelected(result, manifest, {
    baseSha: sha,
    tokenFor: (id) => `token-${id}`,
  });
  assert.equal(result.state.tasks.B.status, 'dispatched');
});

test('active reservations hold resources and consume maxConcurrent', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha);
  state.maxConcurrent = 1;
  state.tasks.C = { status: 'in_progress', dispatchReservation: reservation(manifest, 'C') };
  const result = computeSchedule(manifest, state);
  assert.deepEqual(result.selected, []);
  assert.match(result.blocked.D.join(), /resource:db/);
});

test('trusted chain completes; labels or closure alone do not', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha);
  state.tasks.A = { status: 'in_progress', dispatchReservation: reservation(manifest, 'A') };
  const trust = {
    factoryAppSlug: 'factory',
    validationAppId: 7,
    validationWorkflowSha: sha,
    factoryWorkflowSha: nextSha,
  };
  assert.equal(
    reconcile(state, { A: { label: 'factory:done' } }, trust).state.tasks.A.status,
    'in_progress',
  );
  const evidence = fullEvidence();
  assert(completeEvidence(state.tasks.A, evidence, trust));
  assert.equal(reconcile(state, { A: evidence }, trust).state.tasks.A.status, 'completed');
  const advancedBase = fullEvidence();
  advancedBase.pr.mergeParents[0] = 'f'.repeat(40);
  assert(completeEvidence(state.tasks.A, advancedBase, trust));
  const historicalFactory = fullEvidence();
  historicalFactory.factoryWorkflowSha = 'e'.repeat(40);
  assert(!completeEvidence(state.tasks.A, historicalFactory, trust));
  evidence.validateCheck.conclusion = 'failure';
  assert(!completeEvidence(state.tasks.A, evidence, trust));
  const squashed = fullEvidence();
  squashed.pr.mergeParents = [squashed.pr.headSha];
  assert(!completeEvidence(state.tasks.A, squashed, trust));
});

test('only an open factory PR advances a dispatch to in progress', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha);
  state.tasks.A = { status: 'dispatched', dispatchReservation: reservation(manifest, 'A') };
  const result = reconcile(
    state,
    {
      A: {
        token: 'token-A',
        issue: { number: 9, token: 'token-A' },
        adapterRun: { token: 'token-A' },
        factoryRun: '10',
        factoryAttempt: 2,
        branch: 'codex/issue-9-10-2',
        factoryAttestation: {
          issue: 9,
          run: '10',
          attempt: 2,
          head: nextSha,
          dispatchToken: 'token-A',
        },
        pr: {
          open: true,
          merged: false,
          currentAttempt: true,
          sameRepository: true,
          author: 'factory[bot]',
          headSha: nextSha,
        },
      },
    },
    { factoryAppSlug: 'factory', validationAppId: 7, validationWorkflowSha: sha },
  );
  assert.equal(result.state.tasks.A.status, 'in_progress');
  assert.deepEqual(result.transitions, [{ id: 'A', from: 'dispatched', to: 'in_progress' }]);
});

test('only a dispatch-bound closed factory PR fails active work', () => {
  const manifest = fixture();
  const state = createInitialState(manifest, sha);
  state.tasks.A = { status: 'in_progress', dispatchReservation: reservation(manifest, 'A') };
  const evidence = {
    token: 'token-A',
    issue: { number: 9, token: 'token-A' },
    adapterRun: { token: 'token-A' },
    factoryRun: '10',
    factoryAttempt: 2,
    branch: 'codex/issue-9-10-2',
    factoryAttestation: {
      issue: 9,
      run: '10',
      attempt: 2,
      head: nextSha,
      dispatchToken: 'token-A',
    },
    pr: {
      open: false,
      closed: true,
      merged: false,
      sameRepository: true,
      author: 'factory[bot]',
      headSha: nextSha,
      currentAttempt: true,
    },
  };
  assert.equal(
    reconcile(state, { A: evidence }, { factoryAppSlug: 'factory' }).state.tasks.A.status,
    'failed',
  );
  const stale = structuredClone(evidence);
  stale.factoryAttestation.dispatchToken = 'stale-token';
  assert.equal(
    reconcile(state, { A: stale }, { factoryAppSlug: 'factory' }).state.tasks.A.status,
    'in_progress',
  );
  assert.equal(
    reconcile(state, { A: { pr: { closed: true, merged: false } } }, { factoryAppSlug: 'factory' })
      .state.tasks.A.status,
    'in_progress',
  );
});

test('trusted terminal evidence fails active tasks and releases held resources', () => {
  const manifest = fixture();
  const trust = {
    factoryAppSlug: 'factory',
    validationAppId: 7,
    validationWorkflowSha: sha,
    factoryWorkflowSha: nextSha,
  };
  for (const status of ['dispatched', 'in_progress']) {
    const state = createInitialState(manifest, sha);
    state.tasks.C = { status, dispatchReservation: reservation(manifest, 'C') };
    const evidence = {
      token: 'token-C',
      issue: { number: 9, token: 'token-C' },
      adapterRun: { token: 'token-C' },
      terminalFailure: true,
      factoryRun: '100',
      factoryAttempt: 2,
      terminalReport: createTerminalReport({
        repository: 'owner/repo',
        issueNumber: 9,
        dispatchToken: 'token-C',
        factoryRun: '100',
        factoryAttempt: 2,
        factoryWorkflowSha: nextSha,
        candidateBaseSha: sha,
        conclusion: 'policy-rejected',
        failedGate: 'workflow-patch',
        reports: [],
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
      terminalVerification: {
        runPath: '.github/workflows/codex-factory.yml',
        runConclusion: 'failure',
        runHeadSha: sha,
        workflowSha: nextSha,
      },
    };
    const reconciled = reconcile(state, { C: evidence }, trust);
    assert.equal(reconciled.state.tasks.C.status, 'failed');
    assert.deepEqual(reconciled.transitions, [{ id: 'C', from: status, to: 'failed' }]);
    assert.doesNotThrow(() => validateTransition(state, reconciled.state, manifest));
    assert.ok(computeSchedule(manifest, reconciled.state).frontier.includes('D'));

    assert.equal(
      reconcile(state, { C: evidence }, { ...trust, factoryWorkflowSha: '4'.repeat(40) }).state
        .tasks.C.status,
      status,
    );
    for (const mutate of [
      (value) => {
        value.terminalReport.dispatchToken = 'other-token';
      },
      (value) => {
        value.terminalReport.issueNumber = 10;
      },
      (value) => {
        value.terminalReport.factoryRun = '101';
      },
      (value) => {
        value.terminalReport.factoryAttempt = 3;
      },
      (value) => {
        value.terminalReport.factoryWorkflowPath = '.github/workflows/other.yml';
      },
      (value) => {
        value.terminalReport.candidateBaseSha = '4'.repeat(40);
      },
      (value) => {
        value.terminalVerification.runConclusion = 'success';
      },
    ]) {
      const untrusted = structuredClone(evidence);
      mutate(untrusted);
      assert.equal(reconcile(state, { C: untrusted }, trust).state.tasks.C.status, status);
    }
    evidence.terminalReport.factoryWorkflowSha = '3'.repeat(40);
    assert.equal(reconcile(state, { C: evidence }, trust).state.tasks.C.status, status);
  }
});

test('trusted policy rejection terminal evidence releases active work', () => {
  const manifest = fixture();
  const state = createInitialState(manifest, sha);
  state.tasks.C = {
    status: 'dispatched',
    dispatchReservation: reservation(manifest, 'C'),
  };
  const report = createTerminalReport({
    repository: 'owner/repo',
    issueNumber: 9,
    dispatchToken: 'token-C',
    factoryRun: '100',
    factoryAttempt: 1,
    factoryWorkflowSha: nextSha,
    candidateBaseSha: sha,
    conclusion: 'policy-rejected',
    failedGate: 'workflow-patch',
    reports: [],
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  const result = reconcile(
    state,
    {
      C: {
        token: 'token-C',
        issue: { number: 9, token: 'token-C' },
        adapterRun: { token: 'token-C' },
        terminalFailure: true,
        factoryRun: '100',
        factoryAttempt: 1,
        terminalReport: report,
        terminalVerification: {
          runPath: '.github/workflows/codex-factory.yml',
          runConclusion: 'failure',
          runHeadSha: sha,
          workflowSha: nextSha,
        },
      },
    },
    {
      factoryAppSlug: 'factory',
      validationAppId: 7,
      validationWorkflowSha: sha,
      factoryWorkflowSha: nextSha,
    },
  );
  assert.equal(result.state.tasks.C.status, 'failed');
  assert.ok(computeSchedule(manifest, result.state).frontier.includes('D'));
});

test('infrastructure terminal evidence does not fail a reserved task', () => {
  const manifest = fixture();
  const trust = {
    factoryAppSlug: 'factory',
    validationAppId: 7,
    validationWorkflowSha: sha,
    factoryWorkflowSha: nextSha,
  };
  const state = createInitialState(manifest, sha);
  state.tasks.C = {
    status: 'in_progress',
    dispatchReservation: reservation(manifest, 'C'),
  };
  const evidence = {
    token: 'token-C',
    issue: { number: 9, token: 'token-C' },
    adapterRun: { token: 'token-C' },
    terminalFailure: true,
    factoryRun: '100',
    factoryAttempt: 2,
    terminalReport: createTerminalReport({
      repository: 'owner/repo',
      issueNumber: 9,
      dispatchToken: 'token-C',
      factoryRun: '100',
      factoryAttempt: 2,
      factoryWorkflowSha: nextSha,
      candidateBaseSha: sha,
      conclusion: 'infrastructure',
      failedGate: 'runner',
      reports: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    }),
    terminalVerification: {
      runPath: '.github/workflows/codex-factory.yml',
      runConclusion: 'failure',
      runHeadSha: sha,
      workflowSha: nextSha,
    },
  };
  const reconciled = reconcile(state, { C: evidence }, trust);
  assert.equal(reconciled.state.tasks.C.status, 'in_progress');
  assert.deepEqual(reconciled.transitions, []);
});

test('failed reserved tasks revive on open PR and complete on trusted merge', () => {
  const manifest = fixture();
  const trust = {
    factoryAppSlug: 'factory',
    validationAppId: 7,
    validationWorkflowSha: sha,
    factoryWorkflowSha: nextSha,
  };
  const failed = createInitialState(manifest, sha);
  failed.tasks.A = { status: 'failed', dispatchReservation: reservation(manifest, 'A') };
  const open = {
    token: 'token-A',
    issue: { number: 9, token: 'token-A' },
    adapterRun: { token: 'token-A' },
    factoryRun: '10',
    factoryAttempt: 2,
    branch: 'codex/issue-9-10-2',
    factoryAttestation: {
      issue: 9,
      run: '10',
      attempt: 2,
      head: nextSha,
      dispatchToken: 'token-A',
    },
    pr: {
      open: true,
      closed: false,
      merged: false,
      sameRepository: true,
      author: 'factory[bot]',
      headSha: nextSha,
      currentAttempt: true,
    },
  };
  const revived = reconcile(failed, { A: open }, trust);
  assert.equal(revived.state.tasks.A.status, 'in_progress');
  assert.deepEqual(revived.transitions, [{ id: 'A', from: 'failed', to: 'in_progress' }]);
  assert.doesNotThrow(() => validateTransition(failed, revived.state, manifest));

  const superseded = structuredClone(open);
  superseded.pr.currentAttempt = false;
  const unchanged = reconcile(failed, { A: superseded }, trust);
  assert.equal(unchanged.state.tasks.A.status, 'failed');
  assert.deepEqual(unchanged.transitions, []);

  const completed = reconcile(failed, { A: fullEvidence() }, trust);
  assert.equal(completed.state.tasks.A.status, 'completed');
  assert.deepEqual(completed.transitions, [{ id: 'A', from: 'failed', to: 'completed' }]);
  assert.doesNotThrow(() => validateTransition(failed, completed.state, manifest));
});

test('dry-run computation is byte-immutable', () => {
  const manifest = fixture(),
    state = createInitialState(manifest, sha),
    before = canonicalJson(state);
  computeSchedule(manifest, state);
  assert.equal(canonicalJson(state), before);
});

test('scheduler attestation binds exact bytes and transition digest', () => {
  const attestation = schedulerAttestation(
    {
      repository: 'o/r',
      run: 1,
      attempt: 1,
      workflow: sha,
      base: sha,
      head: nextSha,
      manifestDigest: digest,
    },
    'before\n',
    'after\n',
  );
  assert.equal(attestation.stateBefore, sha256('before\n'));
});

function reservation(manifest, id) {
  const task = manifest.tasks[id];
  return {
    token: `token-${id}`,
    taskId: id,
    taskPath: task.source,
    manifestDigest: digest,
    authorityVersion: '1.1',
    authorityChecksum: digest,
    stateProposalBaseSha: sha,
    selectedProfile: task.profile,
    heldResources: [
      ...task.resources,
      ...(task.migrationSlot ? [`migration:${task.migrationSlot}`] : []),
    ],
    status: 'reserved',
  };
}
function fullEvidence() {
  return {
    token: 'token-A',
    issue: { number: 9, token: 'token-A' },
    adapterRun: { token: 'token-A' },
    factoryRun: 10,
    factoryAttempt: 2,
    branch: 'codex/issue-9-10-2',
    pr: {
      merged: true,
      sameRepository: true,
      author: 'factory[bot]',
      headSha: nextSha,
      mergeParents: [sha, nextSha],
    },
    mergedDefaultBranchSha: sha,
    defaultBranchContainsMerge: true,
    factoryAttestation: {
      issue: 9,
      run: 10,
      attempt: 2,
      base: sha,
      head: nextSha,
      dispatchToken: 'token-A',
    },
    factoryWorkflowSha: nextSha,
    validateCheck: {
      conclusion: 'success',
      appId: 7,
      workflowPath: '.github/workflows/pr-validation.yml',
      workflowSha: sha,
    },
  };
}
