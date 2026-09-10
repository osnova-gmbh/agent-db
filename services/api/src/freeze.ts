export const FROZEN_DISPATCH_PATHS = ['/v1/queries', '/v1/worker/claims'] as const;
const FROZEN_INTAKE_DISPATCH_PATH = /^\/v1\/case-intakes\/[0-9a-f-]{36}\/(?:triage|resolve)$/;

export function isFrozenDispatchPath(path: string): boolean {
  return (
    (FROZEN_DISPATCH_PATHS as readonly string[]).includes(path) ||
    FROZEN_INTAKE_DISPATCH_PATH.test(path)
  );
}
