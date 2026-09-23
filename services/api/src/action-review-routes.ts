import type { ApiActionReviewPort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

const REVIEW_DECISION_PATH =
  /^\/v1\/action-reviews\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/decision$/i;

type Response = { status: number; body: unknown };

export async function dispatchActionReviewHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  idempotencyKey: string | undefined,
  body: unknown,
  port: ApiActionReviewPort | undefined,
): Promise<Response | undefined> {
  if (method !== 'POST') return undefined;
  const claim = path === '/v1/action-reviews/claims';
  const decision = REVIEW_DECISION_PATH.exec(path);
  if (!claim && !decision) return undefined;
  if (!port) throw new HttpCommandError('invalid_transition', 'action review unavailable', 503);
  if (!idempotencyKey) throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpCommandError('validation_failed', 'review request');
  }
  const request = body as Record<string, unknown>;
  if (claim) {
    if (Object.keys(request).length !== 0) {
      throw new HttpCommandError('validation_failed', 'review claim has no selector');
    }
    const claimed = await port.claim(identity, idempotencyKey);
    return { status: claimed === undefined ? 204 : 201, body: claimed ?? null };
  }
  const generation = request['deliveryGeneration'];
  const choice = request['decision'];
  if (
    Object.keys(request).length !== 2 ||
    typeof generation !== 'number' ||
    !Number.isInteger(generation) ||
    generation < 0 ||
    (choice !== 'approve' && choice !== 'reject' && choice !== 'ignore')
  ) {
    throw new HttpCommandError('validation_failed', 'review decision');
  }
  return {
    status: 200,
    body: await port.decide(identity, decision![1]!, generation, choice, idempotencyKey),
  };
}
