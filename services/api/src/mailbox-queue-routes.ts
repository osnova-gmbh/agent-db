import type { ApiMailboxQueuePort } from '@agentdb/application';
import type { RequestIdentity } from '@agentdb/contracts';
import { parseAdmitProcessingIntakeRequest } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CLAIM_SCAN = new RegExp(`^/v1/mailbox-sources/(${UUID})/scan-claims$`, 'i');
const COMPLETE_SCAN = new RegExp(`^/v1/mailbox-sources/(${UUID})/scan-completions$`, 'i');
const CLAIM_ATTACHMENT = new RegExp(`^/v1/mailbox-sources/(${UUID})/attachment-claims$`, 'i');
const HEARTBEAT_SCAN = new RegExp(`^/v1/mailbox-sources/(${UUID})/scans/(${UUID})/heartbeat$`, 'i');
const HEARTBEAT_ATTACHMENT = new RegExp(
  `^/v1/mailbox-sources/(${UUID})/attachments/(${UUID})/heartbeat$`,
  'i',
);
const COMPLETE_ATTACHMENT = new RegExp(
  `^/v1/mailbox-sources/(${UUID})/attachments/(${UUID})/complete$`,
  'i',
);
const ADMIT_ATTACHMENT = new RegExp(
  `^/v1/mailbox-sources/(${UUID})/attachments/(${UUID})/admit$`,
  'i',
);
const UUID_VALUE = new RegExp(`^${UUID}$`, 'i');
const SHA = /^[0-9a-f]{64}$/;

type Response = { status: number; body: unknown };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpCommandError('validation_failed', 'mailbox request');
  }
  return value as Record<string, unknown>;
}

function exact(request: Record<string, unknown>, names: readonly string[]): void {
  if (Object.keys(request).length !== names.length || names.some((name) => !(name in request))) {
    throw new HttpCommandError('validation_failed', 'mailbox request fields');
  }
}

function bounded(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export async function dispatchMailboxQueueHttp(
  method: string,
  path: string,
  identity: RequestIdentity,
  idempotencyKey: string | undefined,
  body: unknown,
  port: ApiMailboxQueuePort | undefined,
): Promise<Response | undefined> {
  if (method !== 'POST') return undefined;
  const register = path === '/v1/mailbox-sources';
  const scanClaim = CLAIM_SCAN.exec(path);
  const scanComplete = COMPLETE_SCAN.exec(path);
  const attachmentClaim = CLAIM_ATTACHMENT.exec(path);
  const scanHeartbeat = HEARTBEAT_SCAN.exec(path);
  const attachmentHeartbeat = HEARTBEAT_ATTACHMENT.exec(path);
  const attachmentComplete = COMPLETE_ATTACHMENT.exec(path);
  const attachmentAdmit = ADMIT_ATTACHMENT.exec(path);
  if (
    !register &&
    !scanClaim &&
    !scanComplete &&
    !attachmentClaim &&
    !scanHeartbeat &&
    !attachmentHeartbeat &&
    !attachmentComplete &&
    !attachmentAdmit
  ) {
    return undefined;
  }
  if (!port) throw new HttpCommandError('invalid_transition', 'mailbox queue unavailable', 503);
  if (!idempotencyKey) throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
  const request = object(body);
  if (register) {
    exact(request, ['source', 'namespace', 'checkpointKey', 'scannerPrincipalId']);
    if (
      typeof request['source'] !== 'string' ||
      !/^gmail:[0-9a-f]{64}$/.test(request['source']) ||
      !bounded(request['namespace'], 128) ||
      !bounded(request['checkpointKey'], 256) ||
      typeof request['scannerPrincipalId'] !== 'string' ||
      !UUID_VALUE.test(request['scannerPrincipalId'])
    ) {
      throw new HttpCommandError('validation_failed', 'mailbox source');
    }
    return {
      status: 201,
      body: await port.register(
        identity,
        {
          source: request['source'],
          namespace: request['namespace'],
          checkpointKey: request['checkpointKey'],
          scannerPrincipalId: request['scannerPrincipalId'],
        },
        idempotencyKey,
      ),
    };
  }
  if (scanClaim || attachmentClaim) {
    exact(request, []);
    const sourceId = (scanClaim ?? attachmentClaim)![1]!;
    const claimed = await port.claim(
      identity,
      sourceId,
      scanClaim ? 'scan' : 'attachment',
      idempotencyKey,
    );
    return { status: claimed === undefined ? 204 : 201, body: claimed ?? null };
  }
  if (scanHeartbeat || attachmentHeartbeat) {
    exact(request, ['deliveryGeneration']);
    if (!count(request['deliveryGeneration'])) {
      throw new HttpCommandError('validation_failed', 'mailbox heartbeat');
    }
    const parts = (scanHeartbeat ?? attachmentHeartbeat)!;
    return {
      status: 200,
      body: await port.heartbeat(
        identity,
        parts[1]!,
        scanHeartbeat ? 'scan' : 'attachment',
        parts[2]!,
        request['deliveryGeneration'],
      ),
    };
  }
  if (scanComplete) {
    exact(request, ['jobId', 'deliveryGeneration', 'expectedVersion', 'state', 'attachments']);
    const state = request['state'];
    const attachments = request['attachments'];
    if (
      typeof request['jobId'] !== 'string' ||
      !UUID_VALUE.test(request['jobId']) ||
      !count(request['deliveryGeneration']) ||
      !count(request['expectedVersion']) ||
      !state ||
      typeof state !== 'object' ||
      Array.isArray(state) ||
      !Array.isArray(attachments) ||
      attachments.length > 500
    ) {
      throw new HttpCommandError('validation_failed', 'scan completion');
    }
    for (const value of attachments) {
      const target = object(value);
      exact(target, ['eventId', 'messageId', 'attachmentRef']);
      if (
        typeof target['eventId'] !== 'string' ||
        !SHA.test(target['eventId']) ||
        !bounded(target['messageId'], 512) ||
        !bounded(target['attachmentRef'], 512)
      ) {
        throw new HttpCommandError('validation_failed', 'attachment target');
      }
    }
    return {
      status: 200,
      body: await port.completeScan(
        identity,
        scanComplete[1]!,
        {
          jobId: request['jobId'],
          deliveryGeneration: request['deliveryGeneration'],
          expectedVersion: request['expectedVersion'],
          state: state as Record<string, unknown>,
          attachments: attachments as {
            eventId: string;
            messageId: string;
            attachmentRef: string;
          }[],
        },
        idempotencyKey,
      ),
    };
  }
  if (attachmentAdmit) {
    exact(request, ['deliveryGeneration', 'admission']);
    if (!count(request['deliveryGeneration'])) {
      throw new HttpCommandError('validation_failed', 'attachment admission');
    }
    return {
      status: 202,
      body: await port.admitAttachment(
        identity,
        attachmentAdmit[1]!,
        attachmentAdmit[2]!,
        request['deliveryGeneration'],
        parseAdmitProcessingIntakeRequest(request['admission']),
        idempotencyKey,
      ),
    };
  }
  exact(request, ['deliveryGeneration']);
  if (!count(request['deliveryGeneration'])) {
    throw new HttpCommandError('validation_failed', 'attachment completion');
  }
  return {
    status: 200,
    body: await port.completeAttachment(
      identity,
      attachmentComplete![1]!,
      attachmentComplete![2]!,
      request['deliveryGeneration'],
      idempotencyKey,
    ),
  };
}
