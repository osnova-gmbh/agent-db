import { assertExactKeys } from './event-parse-primitives.js';
import { asRecord, requireInteger, requireNonNegativeInteger, requireString } from './parse.js';

export const SPECIALIZATION_KEY = /^[a-z][a-z0-9._-]{1,95}$/;
export const DOMAIN_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function domainText(record: Record<string, unknown>, key: string, maximum: number): string {
  const value = requireString(record, key);
  if (value !== record[key] || value.length > maximum) throw new Error('validation_failed');
  return value;
}
export function domainUuid(record: Record<string, unknown>, key: string): string {
  const value = domainText(record, key, 36);
  if (!DOMAIN_UUID.test(value)) throw new Error('validation_failed');
  return value;
}
export function parsePutAgentSpecializationRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'installationId',
    'specializationKey',
    'moduleKey',
    'expectedVersion',
    'extensionFields',
  ]);
  const specializationKey = domainText(record, 'specializationKey', 96);
  const moduleKey = domainText(record, 'moduleKey', 96);
  if (!SPECIALIZATION_KEY.test(specializationKey) || !SPECIALIZATION_KEY.test(moduleKey))
    throw new Error('validation_failed');
  if (!Array.isArray(record['extensionFields']) || record['extensionFields'].length > 32)
    throw new Error('validation_failed');
  const names = new Set<string>();
  const extensionFields = record['extensionFields'].map((item: unknown) => {
    const field = asRecord(item);
    assertExactKeys(field, ['name', 'type', 'maxLength']);
    const name = domainText(field, 'name', 64);
    const type = domainText(field, 'type', 16);
    if (
      !/^[a-z][a-z0-9_]{0,63}$/.test(name) ||
      names.has(name) ||
      !['string', 'integer', 'boolean'].includes(type)
    )
      throw new Error('validation_failed');
    names.add(name);
    if (type === 'string') {
      const maxLength = requireInteger(field, 'maxLength');
      if (maxLength > 512) throw new Error('validation_failed');
      return { name, type, maxLength };
    }
    if (field['maxLength'] !== undefined) throw new Error('validation_failed');
    return { name, type };
  });
  return {
    installationId: domainUuid(record, 'installationId'),
    specializationKey,
    moduleKey,
    expectedVersion: requireNonNegativeInteger(record, 'expectedVersion'),
    extensionFields,
  };
}
export function parseLookupAgentSpecializationRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['installationId']);
  return { installationId: domainUuid(record, 'installationId') };
}
