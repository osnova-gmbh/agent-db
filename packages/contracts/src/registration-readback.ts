import { asRecord } from './parse.js';

export const REGISTRATION_RESOURCE_NAMES = [
  'publisher',
  'definition',
  'version',
  'installation',
  'pool',
  'worker',
  'deployment',
] as const;
export type RegistrationResourceName = (typeof REGISTRATION_RESOURCE_NAMES)[number];
export interface RegistrationReadbackRequest {
  tenantId: string;
  principalId: string;
  resources: Partial<Record<RegistrationResourceName, string>>;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function parseRegistrationReadbackRequest(value: unknown): RegistrationReadbackRequest {
  const record = asRecord(value);
  if (Object.keys(record).some((key) => !['tenantId', 'principalId', 'resources'].includes(key)))
    throw new Error('validation_failed');
  const tenantId = record['tenantId'];
  const principalId = record['principalId'];
  if (
    typeof tenantId !== 'string' ||
    !UUID.test(tenantId) ||
    typeof principalId !== 'string' ||
    !UUID.test(principalId)
  )
    throw new Error('validation_failed');
  const resources = asRecord(record['resources']);
  for (const [name, id] of Object.entries(resources)) {
    if (
      !REGISTRATION_RESOURCE_NAMES.some((allowed) => allowed === name) ||
      typeof id !== 'string' ||
      !UUID.test(id)
    )
      throw new Error('validation_failed');
  }
  return {
    tenantId,
    principalId,
    resources: resources as RegistrationReadbackRequest['resources'],
  };
}
