import type { SignalCompatibilityMode, SignalTypeCompatibility } from './signal-type-types.js';

export function assertSignalTypeCompatibility(
  typeVersion: number,
  compatibility: SignalTypeCompatibility,
): void {
  const { mode, replacesTypeVersion } = compatibility;
  const hasPredecessor = replacesTypeVersion != null && typeof replacesTypeVersion === 'number';

  if (mode === 'initial') {
    if (typeVersion !== 1 || hasPredecessor) throw new Error('validation_failed');
    return;
  }

  if (mode !== 'additive' && mode !== 'breaking') throw new Error('validation_failed');
  if (typeVersion <= 1) throw new Error('validation_failed');
  if (!hasPredecessor || replacesTypeVersion < 1 || replacesTypeVersion >= typeVersion) {
    throw new Error('validation_failed');
  }
}

export const COMPATIBILITY_MODES = new Set<SignalCompatibilityMode>([
  'initial',
  'additive',
  'breaking',
]);
