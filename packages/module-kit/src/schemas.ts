/** Versioned interchange schemas. Cross-reference resolution and the bounded
 * assertion dialect are additionally enforced by parseModuleManifest. */
const key = { type: 'string', pattern: '^[a-z][a-z0-9._-]{1,95}$', minLength: 2, maxLength: 96 };
const version = {
  type: 'string',
  pattern: '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$',
  maxLength: 32,
};
const reference = (name: string) => ({ $ref: `#/$defs/${name}` });
const array = (items: unknown, maxItems: number) => ({ type: 'array', items, maxItems });
const closed = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const keys = (limit: number) => ({ ...array(key, limit), uniqueItems: true });
const assertion = closed(
  {
    type: {
      oneOf: [
        { enum: ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'] },
        {
          type: 'array',
          minItems: 2,
          maxItems: 2,
          uniqueItems: true,
          items: { enum: ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'] },
          contains: { const: 'null' },
        },
      ],
    },
    properties: {
      type: 'object',
      maxProperties: 128,
      propertyNames: { pattern: '^[a-zA-Z][a-zA-Z0-9_]{0,95}$' },
      additionalProperties: reference('assertion'),
    },
    required: array({ type: 'string', maxLength: 96 }, 128),
    additionalProperties: { const: false },
    items: reference('assertion'),
    enum: array({ type: ['string', 'number', 'boolean', 'null'] }, 128),
    minLength: { type: 'integer', minimum: 0 },
    maxLength: { type: 'integer', minimum: 0, maximum: 65536 },
    minimum: { type: 'number' },
    maximum: { type: 'number' },
    minItems: { type: 'integer', minimum: 0 },
    maxItems: { type: 'integer', minimum: 0, maximum: 1000 },
    description: { type: 'string', maxLength: 2048 },
  },
  ['type'],
);
const exp = closed(
  {
    key,
    kind: { enum: ['query', 'command', 'validator', 'evaluator', 'evidence'] },
    version,
    contractId: key,
    inputSchema: reference('assertion'),
    outputSchema: reference('assertion'),
    functionName: { type: 'string', pattern: '^[a-z][a-z0-9_]{1,62}$' },
    callerKinds: {
      ...array({ enum: ['tenant_client', 'fenced_worker'] }, 2),
      minItems: 1,
      uniqueItems: true,
    },
    capability: key,
    policyScope: { enum: ['tenant_module', 'installation'] },
    requiredPolicies: keys(32),
    evidence: keys(32),
    internal: { type: 'boolean' },
  },
  [
    'key',
    'kind',
    'version',
    'contractId',
    'inputSchema',
    'outputSchema',
    'functionName',
    'callerKinds',
    'capability',
    'policyScope',
    'requiredPolicies',
  ],
);
const resource = closed(
  {
    key,
    objectType: { type: 'string', pattern: '^[a-z][a-z0-9_]{1,63}$' },
    objectTypeVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
    list: key,
    get: key,
    create: key,
    actions: { type: 'object', maxProperties: 32, propertyNames: key, additionalProperties: key },
    fields: {
      type: 'object',
      maxProperties: 128,
      propertyNames: { type: 'string', pattern: '^[a-zA-Z][a-zA-Z0-9_]{0,95}$' },
      additionalProperties: reference('assertion'),
    },
    filters: {
      ...array({ type: 'string', pattern: '^[a-zA-Z][a-zA-Z0-9_]{0,95}$' }, 32),
      uniqueItems: true,
    },
    sorts: {
      ...array({ type: 'string', pattern: '^[a-zA-Z][a-zA-Z0-9_]{0,95}$' }, 32),
      uniqueItems: true,
    },
    maxPageSize: { type: 'integer', minimum: 1, maximum: 100 },
  },
  [
    'key',
    'objectType',
    'objectTypeVersion',
    'list',
    'get',
    'actions',
    'fields',
    'filters',
    'sorts',
    'maxPageSize',
  ],
);
const evidence = closed({
  key,
  version,
  validator: key,
  materialQuery: key,
  maxBytes: { type: 'integer', minimum: 1, maximum: 1048576 },
  maxItems: { type: 'integer', minimum: 1, maximum: 16 },
});
const file = closed({
  path: { type: 'string', maxLength: 240, pattern: '^[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_.-]+)+$' },
  sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
});
const semanticReference = closed({ formatVersion: { const: 1 }, ...file.properties });
const semanticContract = closed(
  {
    formatVersion: { const: 1 },
    source: closed({ modelKey: key, modelVersion: version, sha256: file.properties.sha256 }),
    constraints: array(
      closed({
        id: key,
        kind: {
          enum: [
            'enum',
            'nullability',
            'required',
            'bound',
            'arithmetic',
            'date',
            'pattern',
            'cross_field',
          ],
        },
        sourcePointer: { type: 'string', maxLength: 512, pattern: '^/' },
      }),
      128,
    ),
    structural: array(
      closed({
        constraintId: key,
        exportKey: key,
        schema: { enum: ['input', 'output'] },
        assertionPointer: { type: 'string', maxLength: 512, pattern: '^/' },
        expected: {},
      }),
      128,
    ),
    omissions: array(
      closed({
        constraintId: key,
        reason: { enum: ['runtime_rule', 'validation_query'] },
        enforcementExportKey: key,
        ruleId: key,
      }),
      128,
    ),
    validationQuery: closed({ exportKey: key }),
  },
  ['formatVersion', 'source', 'constraints', 'structural', 'omissions'],
);
const policy = closed({
  key,
  version,
  evaluator: key,
  parametersSchema: reference('assertion'),
  factsSchema: reference('assertion'),
  defaults: { type: 'object' },
  enforcementPoints: { ...keys(32), minItems: 1 },
  mandatory: { type: 'boolean' },
});
const hooks = closed(
  {
    settings: closed({ schemaKey: key, key, validate: key, mailbox: key }, [
      'schemaKey',
      'key',
      'validate',
    ]),
    legacyPolicies: array(
      closed({
        evaluatorKey: key,
        evaluatorVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
        enforcementPoint: key,
        evaluate: key,
      }),
      64,
    ),
    governance: closed(
      {
        validate: key,
        factsSchemaKey: key,
        action: closed({
          provider: key,
          operations: { ...keys(16), minItems: 1 },
          enforcementPoint: key,
          prerequisitePoints: keys(16),
        }),
      },
      ['validate', 'factsSchemaKey'],
    ),
    specialization: closed({ legacyKey: key }),
  },
  [],
);
const platformRange = closed({
  minSchema: { type: 'integer', minimum: 168, maximum: 999999 },
  maxSchema: { type: 'integer', minimum: 168, maximum: 999999 },
});
const platformContract = closed({
  contract: closed({
    major: { type: 'integer', minimum: 1, maximum: 999 },
    minor: { type: 'integer', minimum: 0, maximum: 999 },
  }),
});
const manifestFor = (formatVersion: 1 | 2) =>
  closed(
    {
      formatVersion: { const: formatVersion },
      moduleKey: key,
      version,
      platform: formatVersion === 1 ? platformRange : platformContract,
      upgradeFrom: array(version, 32),
      retention: { const: 'preserve' },
      migrations: array(
        closed({
          ...file.properties,
          id: { type: 'string', pattern: '^[0-9]{6}(?:__[a-z][a-z0-9_]{1,95})?$' },
        }),
        128,
      ),
      files: array(reference('file'), 128),
      semanticContract: reference('semanticReference'),
      exports: array(reference('export'), 128),
      resources: array(reference('resource'), 64),
      settings: closed(
        { schema: reference('assertion'), defaults: { type: 'object' }, validator: key },
        ['schema', 'defaults'],
      ),
      policies: array(reference('policy'), 64),
      evidence: array(reference('evidence'), 32),
      eventTypes: array(
        closed({
          key,
          version: { const: 1 },
          displayName: { type: 'string', minLength: 1, maxLength: 128 },
          payloadSchema: reference('assertion'),
        }),
        64,
      ),
      hooks: reference('hooks'),
    },
    [
      'formatVersion',
      'moduleKey',
      'version',
      'platform',
      'upgradeFrom',
      'retention',
      'migrations',
      'files',
      'exports',
      'resources',
      'policies',
      'evidence',
    ],
  );
const schemasFor = (formatVersion: 1 | 2) => {
  const definitions = {
    assertion,
    export: exp,
    resource,
    evidence,
    file,
    semanticReference,
    semanticContract,
    policy,
    hooks,
    manifest: manifestFor(formatVersion),
  };
  return Object.freeze(
    Object.fromEntries(
      ['manifest', 'export', 'resource', 'evidence', 'semanticContract'].map((name) => [
        name,
        {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: `urn:agentdb:database-module:v${formatVersion}:${name}`,
          description:
            formatVersion === 1
              ? 'Format1. Runtime additionally checks references, ordering, assertion applicability, contradictory bounds, and maximum schema depth12.'
              : 'Format2. platform.contract names the module platform contract version; installation requires the same published major, a published minor at least the declared one, and SQL that names only listed core objects. Runtime additionally checks references, ordering, assertion applicability, contradictory bounds, and maximum schema depth12.',
          $ref: `#/$defs/${name}`,
          $defs: definitions,
        },
      ]),
    ),
  );
};
export const MODULE_CONTRACT_SCHEMAS = schemasFor(1);
export const MODULE_CONTRACT_SCHEMAS_V2 = schemasFor(2);
/** Interchange schemas for a manifest format version. */
export function moduleContractSchemas(formatVersion: 1 | 2) {
  return formatVersion === 1 ? MODULE_CONTRACT_SCHEMAS : MODULE_CONTRACT_SCHEMAS_V2;
}
