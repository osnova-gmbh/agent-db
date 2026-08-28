import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalJson,
  completeEvidence,
  computeSchedule,
  createInitialState,
  normalizeEnablementEvidence,
  proposeLiveEnablement,
  reconcile,
  reserveSelected,
  schedulerAttestation,
  sha256,
  STATUSES,
  validateEnablementEvidence,
  validateState,
  validateTransition,
} from './scheduler.mjs';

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
    dispatchEnabled: true,
    baseSha: sha,
    tokenFor: (id) => `token-${id}`,
  });
  assert.equal(result.state.tasks.B.status, 'dispatched');
  assert.throws(() => reserveSelected(result, manifest, { dispatchEnabled: false }), /disabled/);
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
  const trust = { factoryAppSlug: 'factory', validationAppId: 7, validationWorkflowSha: sha };
  assert.equal(
    reconcile(state, { A: { label: 'factory:done' } }, trust).state.tasks.A.status,
    'in_progress',
  );
  const evidence = fullEvidence();
  assert(completeEvidence(state.tasks.A, evidence, trust));
  assert.equal(reconcile(state, { A: evidence }, trust).state.tasks.A.status, 'completed');
  evidence.validateCheck.conclusion = 'failure';
  assert(!completeEvidence(state.tasks.A, evidence, trust));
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
        pr: { open: true },
      },
    },
    { factoryAppSlug: 'factory', validationAppId: 7, validationWorkflowSha: sha },
  );
  assert.equal(result.state.tasks.A.status, 'in_progress');
  assert.deepEqual(result.transitions, [{ id: 'A', from: 'dispatched', to: 'in_progress' }]);
});

test('live enablement requires passing 001O evidence and changes only the flag', () => {
  const manifest = fixture(),
    before = createInitialState(manifest, sha),
    log = 'dispatch-log-000\n',
    evidencePath = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001o-dry-run.json',
    evidence = {
      verdict: 'PASS — DRY RUN ONLY',
      evidencePath,
      testedCommit: sha,
      schedulerRun: 12,
      schedulerAttempt: 1,
      manifestDigest: digest,
      stateDigest: digest,
      protectionDigest: digest,
      workflowSha: sha,
      dispatchLogSha256: sha256(log),
      frontier: ['A-001'],
      noSideEffects: true,
    },
    context = {
      evidencePath,
      evidenceSha256: 'b'.repeat(64),
      testedCommit: sha,
      schedulerRun: 12,
      schedulerAttempt: 1,
      manifestDigest: digest,
      stateDigest: digest,
      protectionDigest: digest,
      workflowSha: sha,
      frontier: ['A-001'],
      testedCommitIsAncestor: true,
      noConcurrentSprintWork: true,
      authorizedBy: 'dhosno',
      updateCommit: nextSha,
      manifest,
    };
  assert.equal(
    normalizeEnablementEvidence({
      verdict: 'FAIL — DISPATCH BLOCKED',
      capture: { testedDefaultBranchCommit: sha, schedulerRun: { id: 9, attempt: 1 } },
    }).testedCommit,
    sha,
  );
  const after = proposeLiveEnablement(before, evidence, log, context);
  assert.equal(after.dispatchEnabled, true);
  assert.equal(after.liveEnablement.authorizedBy, 'dhosno');
  assert.equal(after.liveEnablement.testedCommit, sha);
  assert.equal(after.tasks.A.status, before.tasks.A.status);
  assert.equal(after.tasks.A.dispatchReservation, undefined);
  assert.throws(
    () =>
      proposeLiveEnablement(
        before,
        { ...evidence, verdict: 'FAIL — DISPATCH BLOCKED' },
        log,
        context,
      ),
    /did not pass/,
  );
  assert.throws(
    () => validateEnablementEvidence({ ...evidence, noSideEffects: false }, log, context),
    /zero side effects/,
  );
  assert.throws(() => proposeLiveEnablement(after, evidence, log, context), /already enabled/);
  assert.throws(
    () => validateTransition(before, after, manifest, { eventName: 'schedule' }),
    /authorized manual/,
  );
  const mutated = structuredClone(after);
  mutated.tasks.A.status = 'ready';
  assert.throws(
    () =>
      validateTransition(before, mutated, manifest, {
        eventName: 'workflow_dispatch',
        authorizedHuman: true,
      }),
    /unrelated state/,
  );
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
    pr: { merged: true, sameRepository: true, author: 'factory[bot]', headSha: nextSha },
    mergedDefaultBranchSha: sha,
    defaultBranchContainsMerge: true,
    factoryAttestation: { issue: 9, run: 10, attempt: 2, head: nextSha },
    validateCheck: {
      conclusion: 'success',
      appId: 7,
      workflowPath: '.github/workflows/pr-validation.yml',
      workflowSha: sha,
    },
  };
}
