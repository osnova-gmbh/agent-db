export const FROZEN_DISPATCH_PATHS = ['/v1/queries', '/v1/worker/claims'] as const;

export function isFrozenDispatchPath(path: string): boolean {
  return (FROZEN_DISPATCH_PATHS as readonly string[]).includes(path);
}
