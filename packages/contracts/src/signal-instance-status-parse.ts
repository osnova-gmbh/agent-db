import type { NormalizedSignalInstanceInput, SignalStatus } from './signal-instance-types.js';

export function assertSignalStatusCoupling(input: NormalizedSignalInstanceInput): void {
  const resolution = input.resolutionEventId ?? null;
  const supersededBy = input.supersededBySignalId ?? null;
  const status = input.status;
  if (status === 'active') {
    if (resolution != null || supersededBy != null) throw new Error('validation_failed');
    return;
  }
  if (status === 'resolved') {
    if (resolution == null || supersededBy != null) throw new Error('validation_failed');
    return;
  }
  if (status === 'superseded') {
    if (supersededBy == null || resolution != null) throw new Error('validation_failed');
    return;
  }
  throw new Error('validation_failed');
}

export const SIGNAL_STATUSES = new Set<SignalStatus>(['active', 'resolved', 'superseded']);
