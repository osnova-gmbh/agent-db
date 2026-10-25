import { AGENTDB_ID } from './primitives.js';
import { responseObject, strictRequest, type ContractSchemaRegistry } from './types.js';

export const COHORT_LIFECYCLE_SCHEMAS: ContractSchemaRegistry = {
  CohortTransitionRequest: strictRequest({ tenantId: AGENTDB_ID, deploymentId: AGENTDB_ID }, [
    'tenantId',
    'deploymentId',
  ]),
  CohortTransitionResource: responseObject(
    {
      installationId: AGENTDB_ID,
      deploymentId: AGENTDB_ID,
      status: { type: 'string', enum: ['retained', 'disabled'] },
    },
    ['installationId', 'deploymentId', 'status'],
  ),
};
