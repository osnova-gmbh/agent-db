import type { ApiInvoiceReviewQueuePort, RequestIdentity } from '@agentdb/application';
import {
  parseInvoiceReviewQueueRoute,
  parseInvoiceReviewDeliveryRequest,
  parseInvoiceReviewRedriveRequest,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';
import {
  verifyInvoiceReviewAttestation,
  type ReviewAttestationKey,
} from './invoice-review-attestation.js';
const DELIVERY =
  /^\/v1\/invoice-reviews\/invocations\/([0-9a-f-]{36})\/(complete|retry|heartbeat|redrive)$/;
export async function dispatchInvoiceReviewQueueHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  idempotencyKey: string | undefined,
  body: unknown,
  port: ApiInvoiceReviewQueuePort | undefined,
  keys: readonly ReviewAttestationKey[],
): Promise<{ status: number; body: unknown } | undefined> {
  if (method !== 'POST') return undefined;
  const submit = path === '/v1/invoice-reviews/invocations',
    claim = path === '/v1/invoice-reviews/claims',
    health = path === '/v1/invoice-reviews/queue-health',
    delivery = DELIVERY.exec(path);
  if (!submit && !claim && !health && !delivery) return undefined;
  if (!port) throw new HttpCommandError('invalid_transition', 'review queue unavailable', 503);
  if (!idempotencyKey) throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
  if (submit) {
    const verified = verifyInvoiceReviewAttestation(body, keys),
      invoke = verified['invoke'] as Record<string, unknown>;
    if (idempotencyKey !== invoke['receipt_id'])
      throw new HttpCommandError('validation_failed', 'review receipt idempotency key');
    return { status: 202, body: await port.submit(identity, verified, idempotencyKey) };
  }
  if (claim || health) {
    const route = parseInvoiceReviewQueueRoute(body);
    const result = health
      ? await port.health(identity, route)
      : await port.claim(identity, route, idempotencyKey);
    return { status: result === undefined ? 204 : 200, body: result ?? null };
  }
  if (delivery![2] === 'redrive')
    return {
      status: 202,
      body: await port.redrive(
        identity,
        delivery![1]!,
        parseInvoiceReviewRedriveRequest(body),
        idempotencyKey,
      ),
    };
  return {
    status: 200,
    body: await port.mutate(
      identity,
      delivery![1]!,
      delivery![2]! as 'complete' | 'retry' | 'heartbeat',
      parseInvoiceReviewDeliveryRequest(body),
      idempotencyKey,
    ),
  };
}
