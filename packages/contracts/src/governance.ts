import { asRecord } from './parse.js';
import { assertExactKeys } from './event-parse-primitives.js';
import type { JsonSchema } from './schema/types.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA = /^[0-9a-f]{64}$/;
export function validateGovernanceValue(value: unknown, schema: JsonSchema, depth = 0): void {
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (
    depth > 12 ||
    !types.some(
      (t) =>
        t === kind || (t === 'integer' && typeof value === 'number' && Number.isSafeInteger(value)),
    )
  )
    throw new Error('validation_failed');
  if (schema.enum && !schema.enum.includes(value as string)) throw new Error('validation_failed');
  if (value === null) return;
  if (kind === 'object') {
    const record = asRecord(value);
    if ((schema.required ?? []).some((key) => record[key] === undefined))
      throw new Error('validation_failed');
    for (const [key, child] of Object.entries(record)) {
      const childSchema = schema.properties?.[key];
      if (!childSchema) throw new Error('validation_failed');
      validateGovernanceValue(child, childSchema, depth + 1);
    }
  } else if (Array.isArray(value)) {
    if (
      value.length > (schema.maxItems ?? 100) ||
      (schema.uniqueItems && new Set(value.map((x) => JSON.stringify(x))).size !== value.length)
    )
      throw new Error('validation_failed');
    if (!schema.items) throw new Error('validation_failed');
    for (const item of value) validateGovernanceValue(item, schema.items, depth + 1);
  } else if (typeof value === 'string') {
    if (
      value.length < (schema.minLength ?? 0) ||
      value.length > (schema.maxLength ?? 8192) ||
      (schema.pattern && !new RegExp(schema.pattern).test(value))
    )
      throw new Error('validation_failed');
  } else if (typeof value === 'number') {
    if (
      !Number.isFinite(value) ||
      value < (schema.minimum ?? -Infinity) ||
      value > (schema.maximum ?? Infinity)
    )
      throw new Error('validation_failed');
  }
}
function id(r: Record<string, unknown>, key: string): string {
  const v = r[key];
  if (typeof v !== 'string' || !UUID.test(v)) throw new Error('validation_failed');
  return v;
}
function text(r: Record<string, unknown>, key: string, max = 128): string {
  const v = r[key];
  if (typeof v !== 'string' || !v || v.length > max) throw new Error('validation_failed');
  return v;
}
function integer(r: Record<string, unknown>, key: string, min = 1): number {
  const v = r[key];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > 2147483647)
    throw new Error('validation_failed');
  return v;
}
function sha(r: Record<string, unknown>, key: string): string {
  const v = text(r, key, 64);
  if (!SHA.test(v)) throw new Error('validation_failed');
  return v;
}
function point(r: Record<string, unknown>): string {
  return registeredKey(r, 'enforcementPoint');
}
function registeredKey(r: Record<string, unknown>, key: string): string {
  const value = text(r, key, 96);
  if (!/^[a-z][a-z0-9._-]{1,95}$/.test(value)) throw new Error('validation_failed');
  return value;
}
function boundedJson(value: unknown): Record<string, unknown> {
  const record = asRecord(value);
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > 65536)
    throw new Error('validation_failed');
  return record;
}
export function parsePutAgentSettingsRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, ['installationId', 'settingsKey', 'schemaKey', 'expectedVersion', 'values']);
  const key = registeredKey(r, 'settingsKey');
  const schemaKey = registeredKey(r, 'schemaKey');
  return {
    installationId: id(r, 'installationId'),
    settingsKey: key,
    schemaKey,
    expectedVersion: integer(r, 'expectedVersion', 0),
    values: boundedJson(r['values']),
  };
}
export function parseLookupAgentSettingsRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, ['installationId', 'settingsKey']);
  return { installationId: id(r, 'installationId'), settingsKey: text(r, 'settingsKey') };
}
export function parseCreateGovernanceSnapshotRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, ['installationId', 'settingsKey', 'expectedSettingsVersion']);
  return {
    ...parseLookupAgentSettingsRequest({
      installationId: r['installationId'],
      settingsKey: r['settingsKey'],
    }),
    expectedSettingsVersion: integer(r, 'expectedSettingsVersion'),
  };
}
export function parsePublishPolicyRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, [
    'installationId',
    'policyKey',
    'evaluatorKey',
    'evaluatorVersion',
    'enforcementPoint',
    'parameters',
  ]);
  const key = registeredKey(r, 'evaluatorKey');
  const params = boundedJson(r['parameters']);
  return {
    installationId: id(r, 'installationId'),
    policyKey: registeredKey(r, 'policyKey'),
    evaluatorKey: key,
    evaluatorVersion: integer(r, 'evaluatorVersion'),
    enforcementPoint: point(r),
    parameters: params,
  };
}
export function parseBindPolicyRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, [
    'installationId',
    'policyVersionId',
    'expectedVersion',
    'required',
    'active',
  ]);
  if (typeof r['required'] !== 'boolean' || typeof r['active'] !== 'boolean')
    throw new Error('validation_failed');
  return {
    installationId: id(r, 'installationId'),
    policyVersionId: id(r, 'policyVersionId'),
    expectedVersion: integer(r, 'expectedVersion', 0),
    required: r['required'],
    active: r['active'],
  };
}
export function parseEvaluateGovernanceRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, [
    'generation',
    'enforcementPoint',
    'inputArtifactId',
    'inputSha256',
    'evidenceArtifactId',
    'evidenceSha256',
    'facts',
  ]);
  return {
    generation: integer(r, 'generation'),
    enforcementPoint: point(r),
    inputArtifactId: id(r, 'inputArtifactId'),
    inputSha256: sha(r, 'inputSha256'),
    evidenceArtifactId: id(r, 'evidenceArtifactId'),
    evidenceSha256: sha(r, 'evidenceSha256'),
    facts: boundedJson(r['facts']),
  };
}
export function parseGovernanceCoverageRequest(value: unknown) {
  const r = asRecord(value);
  assertExactKeys(r, ['generation', 'enforcementPoint', 'inputSha256']);
  return {
    generation: integer(r, 'generation'),
    enforcementPoint: point(r),
    inputSha256: sha(r, 'inputSha256'),
  };
}
