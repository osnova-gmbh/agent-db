import { createHash, randomUUID } from 'node:crypto';
import { PATHS } from './config.mjs';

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
  'validateCheck',
];
const allowedTransitions = new Map([
  ['pending', new Set(['pending', 'ready', 'blocked', 'dispatched'])],
  ['ready', new Set(['ready', 'pending', 'blocked', 'dispatched'])],
  ['dispatched', new Set(['dispatched', 'in_progress', 'completed', 'failed'])],
  ['in_progress', new Set(['in_progress', 'completed', 'failed'])],
  ['completed', new Set(['completed'])],
  ['failed', new Set(['failed', 'pending'])],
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
    dispatchEnabled: false,
    liveEnablement: null,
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
  invariant(typeof state.dispatchEnabled === 'boolean', 'dispatchEnabled must be boolean');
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

export function validateTransition(before, after, manifest, options = {}) {
  validateState(before, manifest);
  validateState(after, manifest);
  invariant(before.updateCommit === after.baseCommit, 'stale compare-and-swap base');
  const enablingLiveDispatch = !before.dispatchEnabled && after.dispatchEnabled;
  if (!enablingLiveDispatch) {
    const beforeControl = structuredClone(before),
      afterControl = structuredClone(after);
    for (const value of [beforeControl, afterControl]) {
      delete value.baseCommit;
      delete value.updateCommit;
      delete value.tasks;
    }
    invariant(
      JSON.stringify(beforeControl) === JSON.stringify(afterControl),
      'transition changed scheduler control state',
    );
  }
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
  if (enablingLiveDispatch) {
    invariant(
      options.eventName === 'workflow_dispatch' && options.authorizedHuman === true,
      'enablement requires an authorized manual run',
    );
    invariant(
      after.liveEnablement && validateLiveEnablement(after.liveEnablement),
      'incomplete live enablement',
    );
    const cleanBefore = structuredClone(before),
      cleanAfter = structuredClone(after);
    cleanBefore.dispatchEnabled = true;
    cleanBefore.liveEnablement = cleanAfter.liveEnablement;
    cleanBefore.baseCommit = cleanAfter.baseCommit;
    cleanBefore.updateCommit = cleanAfter.updateCommit;
    invariant(
      JSON.stringify(cleanBefore) === JSON.stringify(cleanAfter),
      'enablement changed unrelated state',
    );
  }
  return after;
}

export function validateLiveEnablement(value) {
  const required = [
    'evidencePath',
    'evidenceSha256',
    'dispatchLogSha256',
    'testedCommit',
    'manifestDigest',
    'stateDigest',
    'protectionDigest',
    'workflowSha',
    'authorizedBy',
    'schedulerRun',
    'schedulerAttempt',
  ];
  return (
    required.every((key) => value[key] !== undefined && value[key] !== '') &&
    [
      value.evidenceSha256,
      value.dispatchLogSha256,
      value.manifestDigest,
      value.stateDigest,
      value.protectionDigest,
    ].every((v) => SHA256.test(v)) &&
    GIT_SHA.test(value.testedCommit) &&
    GIT_SHA.test(value.workflowSha)
  );
}

export function normalizeEnablementEvidence(raw) {
  if (!raw?.capture) return raw;
  return {
    verdict: raw.verdict,
    evidencePath: raw.evidencePath,
    testedCommit: raw.capture.testedDefaultBranchCommit,
    schedulerRun: raw.capture.schedulerRun?.id,
    schedulerAttempt: raw.capture.schedulerRun?.attempt,
    manifestDigest: raw.manifest?.sourceDigest,
    stateDigest: raw.state?.blobSha256,
    protectionDigest: raw.protectionPreflight?.digest,
    workflowSha: raw.trustedWorkflows?.schedulerWorkflowSha ?? raw.trustedWorkflows?.workflowSha,
    dispatchLogSha256: raw.dispatchLog?.sha256,
    frontier: raw.frontier,
    noSideEffects: raw.noSideEffects,
  };
}

export function proposeLiveEnablement(before, evidence, dispatchLogBytes, context) {
  const normalized = normalizeEnablementEvidence(evidence);
  validateEnablementEvidence(normalized, dispatchLogBytes, context);
  invariant(before.dispatchEnabled === false, 'live dispatch is already enabled');
  invariant(before.liveEnablement === null, 'live enablement already recorded');
  const after = structuredClone(before);
  after.dispatchEnabled = true;
  after.liveEnablement = {
    evidencePath: context.evidencePath,
    evidenceSha256: context.evidenceSha256,
    dispatchLogSha256: sha256(dispatchLogBytes),
    testedCommit: normalized.testedCommit,
    manifestDigest: normalized.manifestDigest,
    stateDigest: normalized.stateDigest,
    protectionDigest: normalized.protectionDigest,
    workflowSha: normalized.workflowSha,
    authorizedBy: context.authorizedBy,
    schedulerRun: normalized.schedulerRun,
    schedulerAttempt: normalized.schedulerAttempt,
  };
  after.baseCommit = before.updateCommit;
  after.updateCommit = context.updateCommit ?? before.updateCommit;
  validateTransition(before, after, context.manifest, {
    eventName: 'workflow_dispatch',
    authorizedHuman: true,
  });
  return after;
}

export function validateEnablementEvidence(evidence, dispatchLogBytes, context) {
  invariant(evidence?.verdict === 'PASS — DRY RUN ONLY', '001O evidence did not pass');
  invariant(evidence.evidencePath === context.evidencePath, '001O evidence path mismatch');
  invariant(evidence.testedCommit === context.testedCommit, '001O tested commit is stale');
  invariant(
    evidence.schedulerRun === context.schedulerRun &&
      evidence.schedulerAttempt === context.schedulerAttempt,
    '001O Scheduler identity mismatch',
  );
  invariant(
    evidence.manifestDigest === context.manifestDigest &&
      evidence.stateDigest === context.stateDigest &&
      evidence.protectionDigest === context.protectionDigest &&
      evidence.workflowSha === context.workflowSha,
    '001O authority/state/protection identity changed',
  );
  invariant(
    evidence.dispatchLogSha256 === sha256(dispatchLogBytes),
    '001O dispatch log checksum mismatch',
  );
  invariant(
    Array.isArray(evidence.frontier) &&
      JSON.stringify(evidence.frontier) === JSON.stringify(context.frontier),
    '001O frontier mismatch',
  );
  invariant(evidence.noSideEffects === true, '001O evidence does not prove zero side effects');
  invariant(
    context.testedCommitIsAncestor === true && context.noConcurrentSprintWork === true,
    '001O evidence is stale or Sprint work is active',
  );
  return true;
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
  invariant(context?.dispatchEnabled === true, 'live dispatch is disabled');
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
    if (!ACTIVE_STATUSES.has(record.status)) continue;
    const evidence = evidenceByTask[id];
    if (!evidence) continue;
    if (evidence.terminalFailure === true || (evidence.pr?.closed && !evidence.pr?.merged)) {
      transitions.push({ id, from: record.status, to: 'failed' });
      record.status = 'failed';
      continue;
    }
    if (completeEvidence(record, evidence, trust)) {
      transitions.push({ id, from: record.status, to: 'completed' });
      record.status = 'completed';
      record.completionEvidence = evidence;
      continue;
    }
    if (record.status !== 'in_progress' && evidence.pr?.open) {
      transitions.push({ id, from: record.status, to: 'in_progress' });
      record.status = 'in_progress';
    }
  }
  return { state: next, transitions };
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
    evidence.branch ===
      `codex/issue-${evidence.issue.number}-${evidence.factoryRun}-${evidence.factoryAttempt}` &&
    evidence.factoryAttestation.issue === evidence.issue.number &&
    String(evidence.factoryAttestation.run) === String(evidence.factoryRun) &&
    String(evidence.factoryAttestation.attempt) === String(evidence.factoryAttempt) &&
    evidence.factoryAttestation.head === evidence.pr.headSha &&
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
