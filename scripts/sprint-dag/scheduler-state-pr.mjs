import {
  sha256,
  STATE_PATH,
  validateSchedulerAttestation,
  validateTransition,
} from './scheduler.mjs';

export function classifySchedulerPr(pr, schedulerBot) {
  const match = pr.headRef?.match(/^sprint-001\/state-([1-9][0-9]*)-([1-9][0-9]*)$/);
  if (!match) return { scheduler: false };
  if (pr.headRepository !== pr.repository || pr.author !== schedulerBot)
    throw new Error('Scheduler state PR repository/actor mismatch');
  return { scheduler: true, run: match[1], attempt: match[2] };
}

export function validateStatePr(input) {
  const identity = classifySchedulerPr(input.pr, input.schedulerBot);
  if (!identity.scheduler) throw new Error('not a Scheduler state PR');
  if (input.changes?.length !== 1) throw new Error('Scheduler PR must contain exactly one change');
  const change = input.changes[0];
  if (
    change.path !== STATE_PATH ||
    change.type !== 'regular' ||
    change.status !== 'modified' ||
    change.modeChanged
  )
    throw new Error('Scheduler PR diff is not an exact state-only regular-file modification');
  const a = validateSchedulerAttestation(input.attestation);
  if (
    a.repository !== input.pr.repository ||
    a.run !== identity.run ||
    a.attempt !== identity.attempt ||
    a.base !== input.pr.baseSha ||
    a.head !== input.pr.headSha ||
    a.workflow !== input.sourceRun.workflowSha ||
    a.stateBefore !== sha256(input.beforeBytes) ||
    a.stateAfter !== sha256(input.afterBytes)
  )
    throw new Error('Scheduler attestation identity mismatch');
  if (
    input.sourceRun.path !== '.github/workflows/sprint-001-scheduler.yml' ||
    String(input.sourceRun.attempt) !== identity.attempt ||
    input.sourceRun.headBranch !== input.pr.defaultBranch
  )
    throw new Error('untrusted Scheduler source run');
  validateTransition(input.beforeState, input.afterState, input.manifest, input.transitionOptions);
  return true;
}
