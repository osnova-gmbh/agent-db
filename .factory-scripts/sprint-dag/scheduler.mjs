import { createHash, randomUUID } from 'node:crypto';
import { PATHS } from './config.mjs';
import { validateTerminalReport } from '../terminal-report.mjs';

export const STATE_PATH = PATHS.state;
export const STATUSES = Object.freeze([
  'pending',
  'ready',
  'dispatched',
  'in_progress',
  'completed',
  'failed',
  'blocked',
]);
export const ACTIVE_STATUSES = new Set(['dispatched', 'in_progress']);
export const RECONCILE_STATUSES = new Set(['dispatched', 'in_progress', 'failed']);
const TASK_TERMINAL_CONCLUSIONS = new Set([
  'policy-rejected',
  'non-repairable',
  'exhausted',
  'repair-failed',
]);
const STATUS = new Set(STATUSES);
const SHA256 = /^[a-f0-9]{64}$/;
const GIT_SHA = /^[a-f0-9]{40}$/;
const COMPLETE_EVIDENCE = [
  'issue',
  'token',
  'adapterRun',
  'factoryRun',
  'factoryAttempt',
  'pr',
  'branch',
  'mergedDefaultBranchSha',
  'defaultBranchContainsMerge',
  'factoryAttestation',
  'factoryWorkflowSha',
  'validateCheck',
];
const allowedTransitions = new Map([
  ['pending', new Set(['pending', 'ready', 'blocked', 'dispatched'])],
  ['ready', new Set(['ready', 'pending', 'blocked', 'dispatched'])],
  ['dispatched', new Set(['dispatched', 'in_progress', 'completed', 'failed'])],
  ['in_progress', new Set(['in_progress', 'completed', 'failed'])],
  ['completed', new Set(['completed'])],
  ['failed', new Set(['failed', 'pending', 'in_progress', 'completed'])],
  ['blocked', new Set(['blocked', 'pending', 'ready', 'dispatched'])],
]);

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const canonicalJson = (value) => `${JSON.stringify(value, null, 2)}\n`;
export const isCandidate = (task) =>
  task?.dispatchable === true &&
  task.controlPlane === false &&
  /^[A-G]$/.test(task.phase) &&
  task.executionMode === 'agent' &&
  !['aggregate', 'gate'].includes(task.kind);
export const candidates = (manifest) => Object.values(manifest.tasks).filter(isCandidate);

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export function createInitialState(manifest, commit, profiles) {
  invariant(GIT_SHA.test(commit), 'base/update commit must be a full lowercase Git SHA');
  profiles ??= Object.entries(manifest.profiles ?? {})
    .filter(([, profile]) => profile.selectable === true && profile.optional === false)
    .map(([id]) => id);
  const tasks = {};
  for (const task of candidates(manifest).sort((a, b) => a.id.localeCompare(b.id, 'en')))
    tasks[task.id] = { status: 'pending' };
  return {
    schemaVersion: 1,
    authority: {
      version: manifest.canonicalAuthorityVersion,
      checksum: manifest.canonicalAuthorityChecksum,
    },
    manifestDigest: manifest.sourceDigest,
    selectedProfiles: [...new Set(profiles)].sort(),
    baseCommit: commit,
    updateCommit: commit,
    maxConcurrent: 5,
    tasks,
  };
}

export function validateState(state, manifest) {
  invariant(state?.schemaVersion === 1, 'unsupported scheduler state schema');
  invariant(
    state.authority?.version === manifest.canonicalAuthorityVersion,
    'authority version mismatch',
  );
  invariant(
    state.authority?.checksum === manifest.canonicalAuthorityChecksum,
    'authority checksum mismatch',
  );
  invariant(state.manifestDigest === manifest.sourceDigest, 'manifest digest mismatch');
  invariant(
    GIT_SHA.test(state.baseCommit) && GIT_SHA.test(state.updateCommit),
    'invalid state commit identity',
  );
  invariant(
    Number.isInteger(state.maxConcurrent) && state.maxConcurrent > 0,
    'maxConcurrent must be positive',
  );
  invariant(
    Array.isArray(state.selectedProfiles) &&
      new Set(state.selectedProfiles).size === state.selectedProfiles.length,
    'selectedProfiles must be unique',
  );
  const expected = new Set(candidates(manifest).map((task) => task.id));
  invariant(
    Object.keys(state.tasks ?? {}).length === expected.size,
    'task-state map is incomplete',
  );
  const tokens = new Set();
  for (const [id, record] of Object.entries(state.tasks ?? {})) {
    invariant(expected.has(id), `${id} is not an eligible agent leaf`);
    invariant(STATUS.has(record?.status), `${id} has invalid status`);
    const reservation = record.dispatchReservation;
    invariant(
      !ACTIVE_STATUSES.has(record.status) || reservation,
      `${id} active without reservation`,
    );
    if (!reservation) continue;
    const task = manifest.tasks[id];
    invariant(
      reservation.status === 'reserved' &&
        typeof reservation.token === 'string' &&
        reservation.token,
      `${id} has incomplete reservation`,
    );
    invariant(
      reservation.taskId === id && reservation.taskPath === task.source,
      `${id} reservation task identity mismatch`,
    );
    invariant(
      reservation.manifestDigest === state.manifestDigest &&
        reservation.authorityVersion === state.authority.version &&
        reservation.authorityChecksum === state.authority.checksum &&
        GIT_SHA.test(reservation.stateProposalBaseSha) &&
        reservation.selectedProfile === task.profile &&
        Array.isArray(reservation.heldResources),
      `${id} has incomplete reservation`,
    );
    invariant(
      new Set(reservation.heldResources).size === reservation.heldResources.length,
      `${id} reservation resources are duplicated`,
    );
    invariant(
      JSON.stringify([...reservation.heldResources].sort()) === JSON.stringify(resources(task)),
      `${id} reservation resources do not match the manifest`,
    );
    invariant(!tokens.has(reservation.token), `duplicate dispatch token ${reservation.token}`);
    tokens.add(reservation.token);
  }
  return state;
}

export function validateTransition(before, after, manifest) {
  validateState(before, manifest);
  validateState(after, manifest);
  invariant(before.updateCommit === after.baseCommit, 'stale compare-and-swap base');
  const beforeControl = structuredClone(before),
    afterControl = structuredClone(after);
  for (const value of [beforeControl, afterControl]) {
    delete value.baseCommit;
    delete value.updateCommit;
    delete value.tasks;
  }
  delete beforeControl.dispatchEnabled;
  delete beforeControl.liveEnablement;
  invariant(
    !Object.hasOwn(afterControl, 'dispatchEnabled') &&
      !Object.hasOwn(afterControl, 'liveEnablement'),
    'legacy live-enablement state must be removed',
  );
  invariant(
    JSON.stringify(beforeControl) === JSON.stringify(afterControl),
    'transition changed scheduler control state',
  );
  for (const id of Object.keys(before.tasks)) {
    const beforeRecord = before.tasks[id],
      afterRecord = after.tasks[id],
      from = beforeRecord.status,
      to = afterRecord.status;
    invariant(allowedTransitions.get(from)?.has(to), `illegal transition ${id}: ${from} -> ${to}`);
    if (from === to) {
      invariant(
        JSON.stringify(beforeRecord) === JSON.stringify(afterRecord),
        `${id} changed without a status transition`,
      );
      continue;
    }
    if (to === 'dispatched') {
      invariant(afterRecord.dispatchReservation, `${id} dispatch lacks reservation`);
      invariant(
        JSON.stringify(Object.keys(afterRecord).sort()) ===
          JSON.stringify(['dispatchReservation', 'status']),
        `${id} dispatch changed unrelated task state`,
      );
      continue;
    }
    if (['in_progress', 'failed'].includes(to)) {
      invariant(
        JSON.stringify(afterRecord.dispatchReservation) ===
          JSON.stringify(beforeRecord.dispatchReservation) &&
          JSON.stringify(Object.keys(afterRecord).sort()) ===
            JSON.stringify(['dispatchReservation', 'status']),
        `${id} active transition changed reservation or unrelated task state`,
      );
      continue;
    }
    if (to === 'completed') {
      invariant(
        JSON.stringify(afterRecord.dispatchReservation) ===
          JSON.stringify(beforeRecord.dispatchReservation) &&
          afterRecord.completionEvidence != null &&
          JSON.stringify(Object.keys(afterRecord).sort()) ===
            JSON.stringify(['completionEvidence', 'dispatchReservation', 'status']),
        `${id} completion changed reservation or unrelated task state`,
      );
      continue;
    }
    invariant(
      JSON.stringify(Object.keys(afterRecord).sort()) === JSON.stringify(['status']),
      `${id} lifecycle transition retained unrelated task state`,
    );
  }
  return after;
}

export function derivedSatisfaction(manifest, state) {
  const memo = new Map(),
    visiting = new Set();
  const satisfied = (id) => {
    if (state.tasks[id]) return state.tasks[id].status === 'completed';
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) throw new Error(`completion cycle at ${id}`);
    visiting.add(id);
    const task = manifest.tasks[id];
    const leaves = task?.requiredLeaves ?? [];
    const result =
      ['aggregate', 'gate'].includes(task?.executionMode) &&
      leaves.length > 0 &&
      leaves.every(satisfied);
    visiting.delete(id);
    memo.set(id, result);
    return result;
  };
  for (const id of Object.keys(manifest.tasks)) satisfied(id);
  return memo;
}

function resources(task) {
  return [
    ...new Set([
      ...(task.resources ?? []),
      ...(task.migrationSlot ? [`migration:${task.migrationSlot}`] : []),
    ]),
  ].sort();
}

export function computeSchedule(manifest, inputState) {
  validateState(inputState, manifest);
  const state = structuredClone(inputState),
    derived = derivedSatisfaction(manifest, state);
  const held = new Set();
  let active = 0;
  for (const [id, record] of Object.entries(state.tasks))
    if (ACTIVE_STATUSES.has(record.status)) {
      active++;
      for (const resource of record.dispatchReservation?.heldResources ??
        resources(manifest.tasks[id]))
        held.add(resource);
    }
  const frontier = [],
    blocked = {};
  const ordered = candidates(manifest).sort(
    (a, b) => a.stage - b.stage || a.id.localeCompare(b.id, 'en'),
  );
  for (const task of ordered) {
    const record = state.tasks[task.id];
    if (ACTIVE_STATUSES.has(record.status) || ['completed', 'failed'].includes(record.status))
      continue;
    const reasons = [];
    if (!state.selectedProfiles.includes(task.profile)) reasons.push('profile');
    for (const dependency of task.dependencies ?? []) {
      const depState = state.tasks[dependency]?.status;
      if (depState === 'failed') reasons.push(`failed:${dependency}`);
      else if (depState !== 'completed' && derived.get(dependency) !== true)
        reasons.push(`dependency:${dependency}`);
    }
    for (const edge of manifest.edges ?? [])
      if (edge.to === task.id && edge.type === 'dependency') {
        const depState = state.tasks[edge.from]?.status;
        if (depState !== 'completed' && derived.get(edge.from) !== true)
          reasons.push(`dependency:${edge.from}`);
      }
    const conflicts = resources(task).filter((resource) => held.has(resource));
    if (conflicts.length) reasons.push(...conflicts.map((r) => `resource:${r}`));
    if (reasons.length) {
      record.status = 'blocked';
      blocked[task.id] = [...new Set(reasons)].sort();
    } else {
      record.status = 'ready';
      frontier.push(task.id);
    }
  }
  const selected = [],
    selectedLocks = new Set();
  for (const id of frontier) {
    if (selected.length >= Math.max(0, state.maxConcurrent - active)) break;
    const locks = resources(manifest.tasks[id]);
    if (locks.some((lock) => selectedLocks.has(lock))) continue;
    selected.push(id);
    locks.forEach((lock) => selectedLocks.add(lock));
  }
  return { state, frontier, selected, blocked, active, heldResources: [...held].sort() };
}

export function reserveSelected(result, manifest, context) {
  for (const id of result.selected) {
    const task = manifest.tasks[id],
      token = context.tokenFor?.(id) ?? randomUUID();
    result.state.tasks[id] = {
      status: 'dispatched',
      dispatchReservation: {
        token,
        taskId: id,
        taskPath: task.source,
        manifestDigest: result.state.manifestDigest,
        authorityVersion: result.state.authority.version,
        authorityChecksum: result.state.authority.checksum,
        stateProposalBaseSha: context.baseSha,
        selectedProfile: task.profile,
        heldResources: resources(task),
        status: 'reserved',
      },
    };
  }
  return result;
}

export function reconcile(state, evidenceByTask, trust) {
  const next = structuredClone(state),
    transitions = [];
  for (const [id, record] of Object.entries(next.tasks)) {
    if (!RECONCILE_STATUSES.has(record.status)) continue;
    if (record.status === 'failed' && !record.dispatchReservation) continue;
    const evidence = evidenceByTask[id];
    if (!evidence) continue;
    let to = null;
    if (
      terminalFailureEvidence(record, evidence, trust) ||
      (trustedActivePullEvidence(record, evidence, trust) &&
        evidence.pr.closed &&
        evidence.pr.currentAttempt === true &&
        !evidence.pr.merged)
    ) {
      to = 'failed';
    } else if (completeEvidence(record, evidence, trust)) {
      to = 'completed';
    } else if (
      evidence.pr?.open &&
      evidence.pr.currentAttempt === true &&
      trustedActivePullEvidence(record, evidence, trust)
    ) {
      to = 'in_progress';
    }
    if (!to || to === record.status) continue;
    transitions.push({ id, from: record.status, to });
    record.status = to;
    if (to === 'completed') record.completionEvidence = evidence;
  }
  return { state: next, transitions };
}

function trustedActivePullEvidence(record, evidence, trust) {
  const reservation = record?.dispatchReservation;
  const attestation = evidence?.factoryAttestation;
  return (
    evidence?.token === reservation?.token &&
    evidence.issue?.token === reservation?.token &&
    evidence.adapterRun?.token === reservation?.token &&
    evidence.pr?.sameRepository === true &&
    evidence.pr?.author === `${trust?.factoryAppSlug}[bot]` &&
    evidence.pr?.headSha === attestation?.head &&
    evidence.branch ===
      `codex/issue-${evidence.issue?.number}-${evidence.factoryRun}-${evidence.factoryAttempt}` &&
    attestation?.issue === evidence.issue?.number &&
    String(attestation?.run) === String(evidence.factoryRun) &&
    Number(attestation?.attempt) === Number(evidence.factoryAttempt) &&
    attestation?.dispatchToken === reservation?.token
  );
}

export function terminalFailureEvidence(record, evidence, trust) {
  const report = evidence?.terminalReport;
  const reservation = record?.dispatchReservation;
  const verification = evidence?.terminalVerification;
  try {
    validateTerminalReport(report);
  } catch {
    return false;
  }
  return (
    evidence?.terminalFailure === true &&
    report?.terminalFailure === true &&
    report.version === 1 &&
    report.dispatchToken === reservation?.token &&
    evidence.token === reservation?.token &&
    evidence.issue?.token === reservation?.token &&
    report.issueNumber === evidence.issue.number &&
    report.factoryWorkflowPath === '.github/workflows/codex-factory.yml' &&
    verification?.runPath === report.factoryWorkflowPath &&
    ['failure', 'cancelled'].includes(verification?.runConclusion) &&
    verification?.workflowSha === report.factoryWorkflowSha &&
    trust?.factoryWorkflowSha === report.factoryWorkflowSha &&
    verification?.runHeadSha === report.candidateBaseSha &&
    String(report.factoryRun) === String(evidence.factoryRun) &&
    Number(report.factoryAttempt) === Number(evidence.factoryAttempt) &&
    TASK_TERMINAL_CONCLUSIONS.has(report.conclusion) &&
    GIT_SHA.test(report.candidateBaseSha)
  );
}

export function completeEvidence(record, evidence, trust) {
  if (!evidence || !COMPLETE_EVIDENCE.every((key) => evidence[key] != null)) return false;
  const reservation = record.dispatchReservation;
  return (
    evidence.token === reservation?.token &&
    evidence.issue.token === reservation.token &&
    evidence.adapterRun.token === reservation.token &&
    evidence.pr.merged === true &&
    evidence.defaultBranchContainsMerge === true &&
    evidence.pr.sameRepository === true &&
    evidence.pr.author === `${trust.factoryAppSlug}[bot]` &&
    Array.isArray(evidence.pr.mergeParents) &&
    evidence.pr.mergeParents.length === 2 &&
    evidence.pr.mergeParents[1] === evidence.pr.headSha &&
    evidence.branch ===
      `codex/issue-${evidence.issue.number}-${evidence.factoryRun}-${evidence.factoryAttempt}` &&
    evidence.factoryAttestation.issue === evidence.issue.number &&
    String(evidence.factoryAttestation.run) === String(evidence.factoryRun) &&
    String(evidence.factoryAttestation.attempt) === String(evidence.factoryAttempt) &&
    evidence.factoryAttestation.dispatchToken === reservation.token &&
    evidence.factoryAttestation.head === evidence.pr.headSha &&
    evidence.factoryWorkflowSha === trust.factoryWorkflowSha &&
    evidence.validateCheck.conclusion === 'success' &&
    evidence.validateCheck.appId === trust.validationAppId &&
    evidence.validateCheck.workflowPath === '.github/workflows/pr-validation.yml' &&
    evidence.validateCheck.workflowSha === trust.validationWorkflowSha
  );
}

export function schedulerAttestation(fields, beforeBytes, afterBytes) {
  const stateBefore = sha256(beforeBytes),
    stateAfter = sha256(afterBytes);
  const value = {
    schemaVersion: 1,
    repository: fields.repository,
    run: String(fields.run),
    attempt: String(fields.attempt),
    workflow: fields.workflow,
    base: fields.base,
    head: fields.head,
    statePath: STATE_PATH,
    stateBefore,
    stateAfter,
    manifestDigest: fields.manifestDigest,
    transitionDigest: sha256(`${stateBefore}\n${stateAfter}\n${fields.manifestDigest}\n`),
  };
  validateSchedulerAttestation(value);
  return value;
}

export function validateSchedulerAttestation(value) {
  invariant(
    value?.schemaVersion === 1 && value.statePath === STATE_PATH,
    'invalid scheduler attestation schema/path',
  );
  invariant(
    ['workflow', 'base', 'head'].every((key) => GIT_SHA.test(value[key])),
    'attestation requires full Git SHAs',
  );
  invariant(
    ['stateBefore', 'stateAfter', 'manifestDigest', 'transitionDigest'].every((key) =>
      SHA256.test(value[key]),
    ),
    'attestation requires SHA-256 digests',
  );
  invariant(
    value.transitionDigest ===
      sha256(`${value.stateBefore}\n${value.stateAfter}\n${value.manifestDigest}\n`),
    'transition digest mismatch',
  );
  return value;
}

export function assertLivePreflights(proof) {
  const required = [
    'defaultBranchProtected',
    'sourcePinnedRequiredCheck',
    'codeOwnerReviews',
    'codeownersCoverage',
    'schedulerApp',
    'factoryApp',
    'identityVariables',
    'privateKeySecrets',
  ];
  for (const field of required)
    invariant(proof?.[field] === true, `live preflight failed: ${field}`);
  invariant(
    proof.noBypass === true && proof.schedulerAdminWrite !== true,
    'live preflight failed: App bypass/admin',
  );
}
