import { asRecord, assertExactKeys, SHA256, UUID } from './event-parse-primitives.js';

export interface ModelSpendCap {
  currency: string;
  maxCost: string;
}

export interface ReserveModelSpendRequest {
  generation: number;
  callId: string;
  requestId: string;
  requestSha256: string;
  modelKey: string;
  priceVersion: string;
  currency: string;
  maxInputTokens: number;
  maxOutputTokens: number;
}

export interface SettleModelSpendRequest {
  generation: number;
  actualInputTokens: number;
  actualOutputTokens: number;
  evidenceSha256: string;
}

export interface MarkModelSpendUncertainRequest {
  generation: number;
  reasonSha256: string;
}

export interface ReconcileModelSpendRequest {
  attemptId: string;
  generation: number;
  expectedReasonSha256: string;
  outcome: 'charged' | 'not_charged';
  actualInputTokens: number;
  actualOutputTokens: number;
  evidenceArtifactId: string;
  evidenceSha256: string;
}

function text(record: Record<string, unknown>, key: string, pattern: RegExp): string {
  const value = record[key];
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('validation_failed');
  return value;
}

function tokens(record: Record<string, unknown>, key: string, minimum = 0): number {
  const value = record[key];
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < minimum ||
    value > 1_000_000_000
  )
    throw new Error('validation_failed');
  return value;
}

function generation(record: Record<string, unknown>): number {
  const value = record['generation'];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2_147_483_647)
    throw new Error('validation_failed');
  return value;
}

const CURRENCY = /^[A-Z]{3}$/;
const MODEL_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/;
const PRICE_VERSION = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const REQUEST_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const MONEY = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/;

export function parseModelSpendCap(value: unknown): ModelSpendCap {
  const record = asRecord(value);
  assertExactKeys(record, ['currency', 'maxCost']);
  return { currency: text(record, 'currency', CURRENCY), maxCost: text(record, 'maxCost', MONEY) };
}

export function parseReserveModelSpendRequest(value: unknown): ReserveModelSpendRequest {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'callId',
    'requestId',
    'requestSha256',
    'modelKey',
    'priceVersion',
    'currency',
    'maxInputTokens',
    'maxOutputTokens',
  ]);
  return {
    generation: generation(record),
    callId: text(record, 'callId', UUID),
    requestId: text(record, 'requestId', REQUEST_ID),
    requestSha256: text(record, 'requestSha256', SHA256),
    modelKey: text(record, 'modelKey', MODEL_KEY),
    priceVersion: text(record, 'priceVersion', PRICE_VERSION),
    currency: text(record, 'currency', CURRENCY),
    maxInputTokens: tokens(record, 'maxInputTokens'),
    maxOutputTokens: tokens(record, 'maxOutputTokens'),
  };
}

export function parseSettleModelSpendRequest(value: unknown): SettleModelSpendRequest {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'actualInputTokens',
    'actualOutputTokens',
    'evidenceSha256',
  ]);
  return {
    generation: generation(record),
    actualInputTokens: tokens(record, 'actualInputTokens'),
    actualOutputTokens: tokens(record, 'actualOutputTokens'),
    evidenceSha256: text(record, 'evidenceSha256', SHA256),
  };
}

export function parseMarkModelSpendUncertainRequest(
  value: unknown,
): MarkModelSpendUncertainRequest {
  const record = asRecord(value);
  assertExactKeys(record, ['generation', 'reasonSha256']);
  return { generation: generation(record), reasonSha256: text(record, 'reasonSha256', SHA256) };
}

export function parseReconcileModelSpendRequest(value: unknown): ReconcileModelSpendRequest {
  const record = asRecord(value);
  assertExactKeys(record, [
    'attemptId',
    'generation',
    'expectedReasonSha256',
    'outcome',
    'actualInputTokens',
    'actualOutputTokens',
    'evidenceArtifactId',
    'evidenceSha256',
  ]);
  const outcome = record['outcome'];
  if (outcome !== 'charged' && outcome !== 'not_charged') throw new Error('validation_failed');
  const actualInputTokens = tokens(record, 'actualInputTokens');
  const actualOutputTokens = tokens(record, 'actualOutputTokens');
  if (outcome === 'not_charged' && (actualInputTokens !== 0 || actualOutputTokens !== 0))
    throw new Error('validation_failed');
  return {
    attemptId: text(record, 'attemptId', UUID),
    generation: generation(record),
    expectedReasonSha256: text(record, 'expectedReasonSha256', SHA256),
    outcome,
    actualInputTokens,
    actualOutputTokens,
    evidenceArtifactId: text(record, 'evidenceArtifactId', UUID),
    evidenceSha256: text(record, 'evidenceSha256', SHA256),
  };
}

/** Convert an existing SDK float by its exact IEEE-754 value, then quantize.
 * Caller caps round down; a legacy monetary bound rounds up. Neither direction
 * uses binary floating point arithmetic to make a financial decision.
 */
export function decimalMoneyFromFloat(value: number, direction: 'down' | 'up'): string {
  if (!Number.isFinite(value) || value < 0 || value >= 1_000_000_000_000)
    throw new Error('validation_failed');
  const bytes = new DataView(new ArrayBuffer(8));
  bytes.setFloat64(0, value, false);
  const bits = bytes.getBigUint64(0, false);
  const exponentBits = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & ((1n << 52n) - 1n);
  const mantissa = exponentBits === 0 ? fraction : (1n << 52n) | fraction;
  const exponent = (exponentBits === 0 ? -1022 : exponentBits - 1023) - 52;
  const numerator = mantissa * 1_000_000_000_000n * (exponent >= 0 ? 1n << BigInt(exponent) : 1n);
  const denominator = exponent < 0 ? 1n << BigInt(-exponent) : 1n;
  const quotient = numerator / denominator;
  const scaled = direction === 'up' && numerator % denominator !== 0n ? quotient + 1n : quotient;
  const whole = scaled / 1_000_000_000_000n;
  const fractional = (scaled % 1_000_000_000_000n).toString().padStart(12, '0').replace(/0+$/, '');
  if (whole >= 1_000_000_000_000n) throw new Error('validation_failed');
  return fractional ? `${whole}.${fractional}` : whole.toString();
}
