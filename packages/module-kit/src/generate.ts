import { canonicalJson, parseModuleManifest } from './manifest.js';
import { typescriptType } from './client-types.js';
import { pythonClient } from './python-client.js';
import {
  MODULE_SHA256,
  ModuleContractError,
  type ModuleManifest,
  type SemanticContract,
} from './contracts.js';
import { parseSemanticContract } from './semantic.js';
export interface ModuleContractBundle {
  formatVersion: 1;
  moduleKey: string;
  version: string;
  artifactSha256: string;
  catalog: unknown;
  openapi: unknown;
  typescript: string;
  python: string;
}
/** Package contracts are immutable data; installing another package leaves platform transport unchanged. */
export function generateModuleContractBundle(
  value: ModuleManifest,
  artifactSha256: string,
  semanticContract?: SemanticContract,
): ModuleContractBundle {
  const m = parseModuleManifest(value);
  if (!MODULE_SHA256.test(artifactSha256))
    throw new ModuleContractError('contract artifact digest');
  if (Boolean(m.semanticContract) !== Boolean(semanticContract))
    throw new ModuleContractError('semantic contract artifact required');
  if (semanticContract) parseSemanticContract(semanticContract, m);
  const exports = m.exports.filter((e) => !e.internal && ['query', 'command'].includes(e.kind));
  const components: Record<string, unknown> = {};
  const paths: Record<string, unknown> = {};
  const pins = Object.fromEntries(
    exports.map((e) => [
      e.key,
      {
        moduleKey: m.moduleKey,
        moduleVersion: m.version,
        artifactSha256,
        exportKey: e.key,
        kind: e.kind,
        exportVersion: e.version,
        contractId: e.contractId,
      },
    ]),
  );
  const schemaName = (key: string, kind: string) =>
    `${key.replaceAll('.', '_').replaceAll('-', '_')}_${Buffer.from(key).toString('hex')}_${kind}`;
  for (const e of exports) {
    const input = schemaName(e.key, 'Input');
    const output = schemaName(e.key, 'Output');
    components[input] = e.inputSchema;
    components[output] = e.outputSchema;
    if (e.callerKinds.includes('tenant_client') && e.kind === 'query')
      paths[`/v1/tenants/{tenantId}/modules/${m.moduleKey}/queries/${e.key}`] = {
        post: {
          operationId: `query_${input}`,
          parameters: [
            {
              in: 'path',
              name: 'tenantId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { input: { $ref: `#/components/schemas/${input}` } },
                  required: ['input'],
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Registered result',
              content: {
                'application/json': { schema: { $ref: `#/components/schemas/${output}` } },
              },
            },
          },
          'x-agentdb-export': pins[e.key],
        },
      };
    if (e.callerKinds.includes('fenced_worker'))
      paths[
        `/v1/worker/attempts/{attemptId}/modules/${m.moduleKey}/${e.kind === 'command' ? 'commands' : 'queries'}/${e.key}`
      ] = {
        post: {
          operationId: `worker_${input}`,
          parameters: [
            {
              in: 'path',
              name: 'attemptId',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
            {
              in: 'header',
              name: 'X-AgentDb-Attempt-Token',
              required: true,
              schema: { type: 'string', minLength: 1, maxLength: 4096 },
            },
            ...(e.kind === 'command'
              ? [
                  {
                    in: 'header',
                    name: 'Idempotency-Key',
                    required: true,
                    schema: { type: 'string', minLength: 1, maxLength: 256 },
                  },
                ]
              : []),
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    generation: { type: 'integer', minimum: 1, maximum: 2147483647 },
                    executionId: { type: 'string', format: 'uuid' },
                    moduleVersion: { type: 'string', const: m.version },
                    artifactSha256: { type: 'string', const: artifactSha256 },
                    exportVersion: { type: 'string', const: e.version },
                    contractId: { type: 'string', const: e.contractId },
                    input: { $ref: `#/components/schemas/${input}` },
                    ...(e.kind === 'command'
                      ? { workerRequestId: { type: 'string', minLength: 1, maxLength: 256 } }
                      : {}),
                  },
                  required: [
                    'generation',
                    'executionId',
                    'moduleVersion',
                    'artifactSha256',
                    'exportVersion',
                    'contractId',
                    'input',
                    ...(e.kind === 'command' ? ['workerRequestId'] : []),
                  ],
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Registered result',
              content: {
                'application/json': { schema: { $ref: `#/components/schemas/${output}` } },
              },
            },
            '403': { description: 'Committed policy or evidence denial' },
          },
          'x-agentdb-export': pins[e.key],
        },
      };
  }
  for (const r of m.resources) {
    const operations = [
      ['list', r.list, 'get', `/v1/data/${r.key}`, 'list'],
      ['get', r.get, 'get', `/v1/data/${r.key}/{objectId}`, 'get'],
      ...(r.create ? [['create', r.create, 'post', `/v1/data/${r.key}`, 'create']] : []),
      ...Object.entries(r.actions).map(([key, ref]) => [
        key,
        ref,
        'post',
        `/v1/data/${r.key}/{objectId}/actions/${key}`,
        'action',
      ]),
    ];
    for (const [operation, ref, method, path, kind] of operations) {
      const e = exports.find((e) => e.key === ref)!;
      if (!e) throw new ModuleContractError('resource public export');
      const responseSchema =
        kind === 'list'
          ? {
              ...e.outputSchema,
              properties: {
                ...e.outputSchema.properties,
                items: {
                  ...e.outputSchema.properties!['items'],
                  items: { ...e.outputSchema.properties!['items']!.items, required: [] },
                },
              },
            }
          : { $ref: `#/components/schemas/${schemaName(e.key, 'Output')}` };
      const body = path!.includes('{objectId}')
        ? {
            ...e.inputSchema,
            properties: Object.fromEntries(
              Object.entries(e.inputSchema.properties ?? {}).filter(([key]) => key !== 'objectId'),
            ),
            required: e.inputSchema.required?.filter((key) => key !== 'objectId'),
          }
        : e.inputSchema;
      const item = (paths[path!] ??= {}) as Record<string, unknown>;
      item[method!] = {
        operationId: `resource_${Buffer.from(r.key).toString('hex')}_${kind}_${Buffer.from(operation!).toString('hex')}`,
        parameters: [
          ...(path!.includes('{objectId}')
            ? [
                {
                  in: 'path',
                  name: 'objectId',
                  required: true,
                  schema: { type: 'string', format: 'uuid' },
                },
              ]
            : []),
          ...(method === 'post'
            ? [
                {
                  in: 'header',
                  name: 'Idempotency-Key',
                  required: true,
                  schema: { type: 'string', minLength: 1, maxLength: 256 },
                },
              ]
            : []),
          ...(kind === 'list'
            ? [
                {
                  in: 'query',
                  name: 'limit',
                  schema: { type: 'integer', minimum: 1, maximum: r.maxPageSize },
                },
                { in: 'query', name: 'after', schema: e.inputSchema.properties!['after'] },
                ...['select', 'filters', 'sort'].map((name) => ({
                  in: 'query',
                  name,
                  schema: { type: 'string', maxLength: 8192 },
                  description:
                    'JSON encoded registered fields; bounded by the resource declaration.',
                })),
              ]
            : []),
        ],
        ...(method === 'post'
          ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } }
          : {}),
        responses: {
          [kind === 'create' ? '201' : '200']: {
            description: 'Registered result',
            content: {
              'application/json': {
                schema: responseSchema,
              },
            },
          },
          '403': { description: 'Policy denied; durable receipt committed' },
        },
        'x-agentdb-export': pins[e.key],
        'x-agentdb-resource': r,
      };
    }
  }
  const typescript = `// Generated immutable package contract.\nexport const pins=${canonicalJson(pins)} as const;\nexport interface ModuleInputs{${exports.map((e) => `${JSON.stringify(e.key)}:${typescriptType(e.inputSchema)}`).join(';')}}\nexport interface ModuleOutputs{${exports.map((e) => `${JSON.stringify(e.key)}:${typescriptType(e.outputSchema)}`).join(';')}}\nexport interface ModuleTransport{invoke<T>(request:Record<string,unknown>):Promise<T>}\nexport function invoke<K extends keyof ModuleInputs>(transport:ModuleTransport,key:K,input:ModuleInputs[K]):Promise<ModuleOutputs[K]>{return transport.invoke({...pins[key],input});}\n`;
  const python = pythonClient(m, artifactSha256);
  return {
    formatVersion: 1,
    moduleKey: m.moduleKey,
    version: m.version,
    artifactSha256,
    catalog: {
      exports: exports.map((e) => ({ ...e, functionName: undefined })),
      resources: m.resources,
      eventTypes: m.eventTypes ?? [],
      ...(semanticContract ? { semanticContract } : {}),
    },
    openapi: {
      openapi: '3.1.0',
      info: { title: m.moduleKey, version: m.version },
      paths,
      components: { schemas: components },
    },
    typescript,
    python,
  };
}
