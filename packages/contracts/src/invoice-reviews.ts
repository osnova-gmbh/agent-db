import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';
import { parseObserveOperationalAttentionRequest } from './operational-attention.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function text(p: Record<string, unknown>, k: string, max: number): string {
  const v = p[k];
  if (typeof v !== 'string' || v.length < 1 || v.length > max || v.trim() !== v)
    throw new Error('validation_failed');
  return v;
}
function uuid(p: Record<string, unknown>, k: string): string {
  const v = text(p, k, 36);
  if (!UUID.test(v)) throw new Error('validation_failed');
  return v;
}
function route(p: Record<string, unknown>, extras: string[]): Record<string, unknown> {
  const value = { ...p };
  for (const key of extras) delete value[key];
  const parsed = parseObserveOperationalAttentionRequest(value);
  if (Object.keys(parsed).length !== 5) throw new Error('validation_failed');
  return parsed;
}
export function parsePrepareInvoiceReviewRequest(value: unknown): Record<string, unknown> {
  const p = asRecord(value);
  return { ...route(p, ['eventId']), eventId: uuid(p, 'eventId') };
}
export function parseQueryInvoiceReviewsRequest(value: unknown): Record<string, unknown> {
  const p = asRecord(value);
  const parsed = route(p, ['processingId', 'checkpointKey', 'pendingIntake']);
  if (
    [
      p['processingId'] !== undefined,
      p['checkpointKey'] !== undefined,
      p['pendingIntake'] !== undefined,
    ].filter(Boolean).length !== 1
  )
    throw new Error('validation_failed');
  if (p['pendingIntake'] !== undefined) {
    if (p['pendingIntake'] !== true) throw new Error('validation_failed');
    return { ...parsed, pendingIntake: true };
  }
  return p['processingId'] === undefined
    ? { ...parsed, checkpointKey: text(p, 'checkpointKey', 256) }
    : { ...parsed, processingId: uuid(p, 'processingId') };
}
export function parseLocalInvoiceReviewDecision(value: unknown): Record<string, unknown> {
  const p = asRecord(value);
  assertExactKeys(p, ['expectedVersion', 'targetSha256', 'decision', 'corrections']);
  const expectedVersion = p['expectedVersion'];
  const targetSha256 = text(p, 'targetSha256', 64);
  const decision = p['decision'];
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 1 ||
    expectedVersion > 2147483647 ||
    !/^[0-9a-f]{64}$/.test(targetSha256) ||
    (decision !== 'correct' && decision !== 'resume')
  ) {
    throw new Error('validation_failed');
  }
  if (decision === 'correct') {
    return {
      expectedVersion,
      targetSha256,
      decision,
      corrections: parseReviewedInvoice(p['corrections']),
    };
  }
  if ('corrections' in p) throw new Error('validation_failed');
  return { expectedVersion, targetSha256, decision };
}

export function parseReviewedInvoice(value: unknown): Record<string, string> {
  const p = asRecord(value);
  assertExactKeys(p, [
    'supplier',
    'invoiceNumber',
    'invoiceDate',
    'dueDate',
    'grossAmount',
    'netAmount',
    'taxAmount',
    'currency',
  ]);
  const result: Record<string, string> = {
    supplier: text(p, 'supplier', 256),
    invoiceNumber: text(p, 'invoiceNumber', 128),
    currency: text(p, 'currency', 3),
  };
  if (!/^[A-Z]{3}$/.test(result['currency']!)) throw new Error('validation_failed');
  for (const k of ['invoiceDate', 'dueDate']) {
    if (k === 'dueDate' && p[k] === undefined) continue;
    const v = text(p, k, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
      v < '1900-01-01' ||
      v > '2200-12-31' ||
      !Number.isFinite(Date.parse(v)) ||
      new Date(v).toISOString().slice(0, 10) !== v
    )
      throw new Error('validation_failed');
    result[k] = v;
  }
  const units: Record<string, bigint> = {};
  for (const k of ['grossAmount', 'netAmount', 'taxAmount']) {
    if (k !== 'grossAmount' && p[k] === undefined) continue;
    const v = text(p, k, 19);
    if (!/^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$/.test(v)) throw new Error('validation_failed');
    const [whole, fraction = ''] = v.split('.');
    const n = BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, '0'));
    if (k === 'grossAmount' && n <= 0n) throw new Error('validation_failed');
    units[k] = n;
    result[k] = v;
  }
  for (const k of ['netAmount', 'taxAmount'])
    if (units[k] !== undefined && units[k]! > units['grossAmount']!)
      throw new Error('validation_failed');
  if (units['netAmount'] !== undefined && units['taxAmount'] !== undefined) {
    const d = units['grossAmount']! - units['netAmount']! - units['taxAmount']!;
    if (d > 100n || d < -100n) throw new Error('validation_failed');
  }
  return result;
}
export function parseInvoiceReviewInvoke(
  value: unknown,
  validateInvoice = true,
): Record<string, unknown> {
  const p = asRecord(value);
  assertExactKeys(p, [
    'schema',
    'receipt_id',
    'occurred_at',
    'activity_id',
    'entra_tenant_id',
    'actor_object_id',
    'actor_mri',
    'bot_app_id',
    'team_id',
    'channel_id',
    'conversation_id',
    'message_id',
    'request_id',
    'nonce',
    'expected_version',
    'verb',
    'corrections',
    'attachment_id',
  ]);
  if (
    p['schema'] !== 'teams.review.invoke.v1' ||
    !/^[0-9a-f]{64}$/.test(text(p, 'receipt_id', 64)) ||
    !/^[A-Za-z0-9_-]{43}$/.test(text(p, 'nonce', 43))
  )
    throw new Error('validation_failed');
  for (const k of ['entra_tenant_id', 'actor_object_id', 'bot_app_id', 'team_id', 'request_id'])
    uuid(p, k);
  for (const [k, max] of [
    ['activity_id', 512],
    ['actor_mri', 512],
    ['channel_id', 512],
    ['conversation_id', 768],
    ['message_id', 128],
  ] as const)
    text(p, k, max);
  if (!/^[0-9]{1,128}$/.test(String(p['message_id']))) throw new Error('validation_failed');
  const stamp = text(p, 'occurred_at', 40);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(stamp) ||
    !Number.isFinite(Date.parse(stamp)) ||
    new Date(stamp).toISOString().slice(0, 19) !== stamp.slice(0, 19)
  )
    throw new Error('validation_failed');
  if (
    !Number.isInteger(p['expected_version']) ||
    Number(p['expected_version']) < 1 ||
    Number(p['expected_version']) > 2147483647 ||
    !['approve', 'correct', 'resume'].includes(text(p, 'verb', 7))
  )
    throw new Error('validation_failed');
  if (p['verb'] === 'correct') {
    const corrections = asRecord(p['corrections']);
    assertExactKeys(corrections, [
      'supplier',
      'invoiceNumber',
      'invoiceDate',
      'dueDate',
      'grossAmount',
      'netAmount',
      'taxAmount',
      'currency',
    ]);
    if (Object.values(corrections).some((v) => typeof v !== 'string' || v.length > 256))
      throw new Error('validation_failed');
    p['corrections'] = validateInvoice ? parseReviewedInvoice(corrections) : corrections;
  } else if (p['corrections'] !== undefined) throw new Error('validation_failed');
  if (p['attachment_id'] !== undefined) {
    if (p['verb'] !== 'approve') throw new Error('validation_failed');
    text(p, 'attachment_id', 512);
  }
  return p;
}

export function parseInvoiceReviewQueueRoute(value: unknown): Record<string, unknown> {
  return route(asRecord(value), []);
}
export function parseInvoiceReviewDeliveryRequest(value: unknown): Record<string, unknown> {
  const p = asRecord(value);
  assertExactKeys(p, ['jobId', 'deliveryGeneration']);
  const generation = p['deliveryGeneration'];
  if (
    typeof generation !== 'number' ||
    !Number.isInteger(generation) ||
    generation < 0 ||
    generation > 2147483647
  )
    throw new Error('validation_failed');
  return { jobId: uuid(p, 'jobId'), deliveryGeneration: generation };
}

export function parseInvoiceReviewRedriveRequest(value: unknown): Record<string, unknown> {
  const p = asRecord(value);
  assertExactKeys(p, ['jobId', 'deliveryGeneration', 'reasonCode']);
  const reason = text(p, 'reasonCode', 128);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(reason)) throw new Error('validation_failed');
  return {
    ...parseInvoiceReviewDeliveryRequest({
      jobId: p['jobId'],
      deliveryGeneration: p['deliveryGeneration'],
    }),
    reasonCode: reason,
  };
}
