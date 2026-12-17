export const FROZEN_DISPATCH_PATHS = [
  '/v1/queries',
  '/v1/worker/claims',
  '/v1/processing-items/admit',
  '/v1/mailbox-sources',
  '/v1/action-reviews/claims',
  '/v1/invoice-reviews/decide',
  '/v1/invoice-reviews/prepare',
  '/v1/invoice-reviews/invocations',
  '/v1/invoice-reviews/claims',
  '/v1/actions',
] as const;
const FROZEN_INTAKE_DISPATCH_PATH = /^\/v1\/case-intakes\/[0-9a-f-]{36}\/(?:triage|resolve)$/;
const FROZEN_QUEUE_PATH = /^\/v1\/(?:mailbox-sources|action-reviews)\//;
const FROZEN_ACTION_PATH = /^\/v1\/actions\/[0-9a-f-]{36}\//;
const FROZEN_INVOICE_REVIEW_PATH = /^\/v1\/processing-items\/[0-9a-f-]{36}\/invoice-review$/;
const FROZEN_INVOICE_DELIVERY_PATH = /^\/v1\/invoice-reviews\/invocations\//;

export function isFrozenDispatchPath(path: string): boolean {
  return (
    (FROZEN_DISPATCH_PATHS as readonly string[]).includes(path) ||
    FROZEN_INTAKE_DISPATCH_PATH.test(path) ||
    FROZEN_QUEUE_PATH.test(path) ||
    FROZEN_ACTION_PATH.test(path) ||
    FROZEN_INVOICE_REVIEW_PATH.test(path) ||
    FROZEN_INVOICE_DELIVERY_PATH.test(path)
  );
}
