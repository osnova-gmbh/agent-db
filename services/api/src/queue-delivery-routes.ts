import type { ApiQueueDeliveryPort, ApiRequestUnitOfWorkPort } from '@agentdb/application';
import {
  parseAcceptQueryRequest,
  parseAdmitProcessingIntakeRequest,
  parseClaimWorkRequest,
  parseCancelRunRequest,
  parseCompleteAttemptRequest,
  parseParkAttemptRequest,
  parseSettleProcessingAttemptRequest,
  parseWorkerAttemptRequest,
  parseFailAttemptRequest,
  type RequestIdentity,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

type Response = { status: number; body: unknown };

export async function dispatchQueueDeliveryHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  idempotencyKey: string | undefined,
  body: unknown,
  port: ApiQueueDeliveryPort | undefined,
  receipts?: Pick<ApiRequestUnitOfWorkPort, 'readCompletionReceipt' | 'readParkReceipt'>,
): Promise<Response | undefined> {
  if (method !== 'POST') return undefined;
  const admission = path === '/v1/queries' || path === '/v1/processing-items/admit';
  const claim = path === '/v1/worker/claims';
  const cancellation = /^\/v1\/runs\/([0-9a-f-]{36})\/cancel$/.exec(path);
  const attempt =
    /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\/(heartbeat|park|complete|fail|processing-outcome)$/.exec(
      path,
    );
  if (!admission && !claim && !attempt && !cancellation) return undefined;
  if (!port) throw new HttpCommandError('invalid_transition', 'queue delivery unavailable', 503);
  if (!idempotencyKey) throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
  if (path === '/v1/queries') {
    const parsed = parseAcceptQueryRequest(body);
    return {
      status: 202,
      body: await port.admit(
        identity,
        'queries.accept',
        {
          installationId: parsed.installationId,
          caseId: parsed.caseId,
          taskId: parsed.taskId,
          inputSha256: parsed.input?.sha256,
          inputText: parsed.input?.text,
          inputAttachments: parsed.inputAttachments,
          ...(parsed.modelSpend ? { modelSpend: parsed.modelSpend } : {}),
        },
        idempotencyKey,
      ),
    };
  }
  if (path === '/v1/processing-items/admit') {
    return {
      status: 202,
      body: await port.admit(
        identity,
        'processing.admit',
        parseAdmitProcessingIntakeRequest(body),
        idempotencyKey,
      ),
    };
  }
  if (claim) {
    const { poolId } = parseClaimWorkRequest(body);
    const result = await port.claim(identity, poolId, idempotencyKey);
    return { status: result === undefined ? 204 : 201, body: result ?? null };
  }
  if (cancellation) {
    const parsed = parseCancelRunRequest(body);
    return {
      status: 200,
      body: await port.cancelRun(
        identity,
        cancellation[1]!,
        parsed.expectedVersion,
        idempotencyKey,
      ),
    };
  }
  const attemptId = attempt![1]!;
  const verb = attempt![2]!;
  if (verb === 'complete') {
    const input = parseCompleteAttemptRequest(body);
    try {
      return {
        status: 200,
        body: await port.mutate(identity, 'complete', attemptId, { ...input }, idempotencyKey),
      };
    } catch (error) {
      // Only a failed live-attempt check can fall back to a committed receipt.
      // Worker authentication already ran and the queue transaction has rolled back.
      if (
        error instanceof Error &&
        'code' in error &&
        (error.code === 'authentication_required' || error.code === 'stale_attempt')
      ) {
        const receipt = await receipts?.readCompletionReceipt?.(
          identity,
          attemptId,
          input,
          idempotencyKey,
        );
        if (receipt !== undefined) return { status: 200, body: receipt };
      }
      throw error;
    }
  }
  if (verb === 'park') {
    const input = parseParkAttemptRequest(body);
    try {
      return {
        status: 200,
        body: await port.mutate(identity, 'park', attemptId, { ...input }, idempotencyKey),
      };
    } catch (error) {
      // A park consumes the live attempt. Only its own committed receipt answers a
      // repeated request; a different body under the key fails idempotency_conflict.
      if (
        error instanceof Error &&
        'code' in error &&
        (error.code === 'authentication_required' || error.code === 'stale_attempt')
      ) {
        const receipt = await receipts?.readParkReceipt?.(
          identity,
          attemptId,
          input,
          idempotencyKey,
        );
        if (receipt !== undefined) return { status: 200, body: receipt };
      }
      throw error;
    }
  }
  const input =
    verb === 'processing-outcome'
      ? parseSettleProcessingAttemptRequest(body)
      : verb === 'fail'
        ? parseFailAttemptRequest(body)
        : parseWorkerAttemptRequest(body);
  const action =
    verb === 'processing-outcome' ? 'processing.outcome' : (verb as 'heartbeat' | 'fail');
  return {
    status: 200,
    body: await port.mutate(identity, action, attemptId, { ...input }, idempotencyKey),
  };
}
