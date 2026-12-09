import { responseObject, strictRequest, ref, type ContractSchemaRegistry } from './types.js';
import { PUBLICATION_SCHEMAS } from './publication-schemas.js';

const uuid = { type: 'string', format: 'uuid' };
const names = [
  'publisher',
  'definition',
  'version',
  'installation',
  'pool',
  'worker',
  'deployment',
];
const resourceTypes = [
  'RegistrationPublisher',
  'RegistrationDefinition',
  'RegistrationVersion',
  'RegistrationInstallation',
  'RegistrationPool',
  'RegistrationWorker',
  'RegistrationDeployment',
];
export const REGISTRATION_READBACK_SCHEMAS: ContractSchemaRegistry = {
  RegistrationReadbackRequest: strictRequest(
    {
      tenantId: uuid,
      principalId: uuid,
      resources: strictRequest(Object.fromEntries(names.map((name) => [name, uuid])), []),
    },
    ['tenantId', 'principalId', 'resources'],
  ),
  RegistrationAuthority: responseObject(
    {
      tenantId: uuid,
      principalId: uuid,
      membershipId: uuid,
      tenantLifecycle: { type: 'string', enum: ['active'] },
      principalKind: { type: 'string', enum: ['agent'] },
      principalStatus: { type: 'string', enum: ['active'] },
    },
    [
      'tenantId',
      'principalId',
      'membershipId',
      'tenantLifecycle',
      'principalKind',
      'principalStatus',
    ],
  ),
  RegistrationPublisher: responseObject(
    {
      ...PUBLICATION_SCHEMAS['PublisherResource']?.properties,
      status: { type: 'string', enum: ['active', 'retired'] },
    },
    PUBLICATION_SCHEMAS['PublisherResource']?.required,
  ),
  RegistrationDefinition: responseObject(
    {
      ...PUBLICATION_SCHEMAS['DefinitionResource']?.properties,
      status: { type: 'string', enum: ['active', 'retired'] },
    },
    PUBLICATION_SCHEMAS['DefinitionResource']?.required,
  ),
  RegistrationVersion: responseObject(
    {
      ...PUBLICATION_SCHEMAS['VersionResource']?.properties,
      status: { type: 'string', enum: ['published', 'deprecated', 'retired'] },
    },
    PUBLICATION_SCHEMAS['VersionResource']?.required,
  ),
  RegistrationPool: responseObject(
    {
      ...PUBLICATION_SCHEMAS['PoolResource']?.properties,
      status: { type: 'string', enum: ['active', 'disabled'] },
    },
    PUBLICATION_SCHEMAS['PoolResource']?.required,
  ),
  RegistrationWorker: responseObject(
    {
      ...PUBLICATION_SCHEMAS['PoolWorkerResource']?.properties,
      status: { type: 'string', enum: ['active', 'disabled'] },
    },
    PUBLICATION_SCHEMAS['PoolWorkerResource']?.required,
  ),
  RegistrationInstallation: responseObject(
    {
      ...PUBLICATION_SCHEMAS['InstallationResource']?.properties,
      status: { type: 'string', enum: ['active', 'disabled'] },
      tenantId: uuid,
      agentPrincipalId: uuid,
    },
    [
      'installationId',
      'definitionId',
      'versionId',
      'status',
      'version',
      'tenantId',
      'agentPrincipalId',
    ],
  ),
  RegistrationDeployment: responseObject(
    {
      ...PUBLICATION_SCHEMAS['DeploymentResource']?.properties,
      status: { type: 'string', enum: ['active', 'disabled'] },
      tenantId: uuid,
    },
    ['deploymentId', 'installationId', 'poolId', 'status', 'version', 'tenantId'],
  ),
  RegistrationReadback: responseObject(
    {
      authority: ref('RegistrationAuthority'),
      resources: responseObject(
        Object.fromEntries(names.map((name, i) => [name, ref(resourceTypes[i]!)])),
      ),
    },
    ['authority', 'resources'],
  ),
};
