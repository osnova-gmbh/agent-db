import { asRecord, requireString } from './parse.js';

export interface CohortTransitionRequest {
  tenantId: string;
  deploymentId: string;
}

export interface CohortTransitionResource {
  installationId: string;
  deploymentId: string;
  status: 'retained' | 'disabled';
}

export function parseCohortTransitionRequest(value: unknown): CohortTransitionRequest {
  const record = asRecord(value);
  if (Object.keys(record).some((key) => key !== 'tenantId' && key !== 'deploymentId')) {
    throw new Error('validation_failed');
  }
  const tenantId = requireString(record, 'tenantId');
  const deploymentId = requireString(record, 'deploymentId');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (!uuid.test(tenantId) || !uuid.test(deploymentId)) throw new Error('validation_failed');
  return { tenantId, deploymentId };
}
