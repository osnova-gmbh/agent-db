import { canonicalJson, parseModuleManifest } from './manifest.js';
import {
  MODULE_SHA256,
  ModuleContractError,
  type AssertionSchema,
  type ModuleManifest,
} from './contracts.js';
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
function pythonClient(m: ModuleManifest, digest: string): string {
  const declarations: string[] = [];
  function pyType(s: AssertionSchema, name: string): string {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    return types
      .map((t) => {
        if (t === 'null') return 'None';
        if (t === 'string') return 'str';
        if (t === 'boolean') return 'bool';
        if (t === 'integer') return 'int';
        if (t === 'number') return 'float';
        if (t === 'array') return `list[${pyType(s.items!, `${name}_Item`)}]`;
        const fields = Object.entries(s.properties ?? {}).map(([key, child]) => {
          const value = pyType(child, `${name}_${Buffer.from(key).toString('hex')}`);
          return `${JSON.stringify(key)}: ${s.required?.includes(key) ? value : `NotRequired[${value}]`}`;
        });
        declarations.push(`${name} = TypedDict(${JSON.stringify(name)}, {${fields.join(', ')}})\n`);
        return name;
      })
      .join(' | ');
  }
  const methods = m.exports
    .filter((e) => !e.internal && ['command', 'query'].includes(e.kind))
    .map((e) => {
      const suffix = Buffer.from(e.key).toString('hex');
      const input = pyType(e.inputSchema, `Input_${suffix}`);
      const output = pyType(e.outputSchema, `Output_${suffix}`);
      return `async def ${e.key.replace(/[.-]/g, '_')}_${suffix}(transport: ModuleTransport, payload: ${input}) -> ${output}:\n    return cast(${output}, await transport.invoke({"moduleKey": MODULE_KEY, "moduleVersion": MODULE_VERSION, "artifactSha256": ARTIFACT_SHA256, "exportKey": ${JSON.stringify(e.key)}, "kind": ${JSON.stringify(e.kind)}, "exportVersion": ${JSON.stringify(e.version)}, "contractId": ${JSON.stringify(e.contractId)}, "input": payload}))\n`;
    });
  return `# Generated immutable package contract.\nfrom typing import Any, NotRequired, Protocol, TypedDict, cast\nMODULE_KEY=${JSON.stringify(m.moduleKey)}\nMODULE_VERSION=${JSON.stringify(m.version)}\nARTIFACT_SHA256=${JSON.stringify(digest)}\nclass ModuleTransport(Protocol):\n    async def invoke(self, request: dict[str, Any]) -> dict[str, Any]: ...\n\n${declarations.join('\n')}\n${methods.join('\n')}`;
}
function type(schema: AssertionSchema, language: 'typescript' | 'python'): string {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  return types
    .map((t) => {
      if (t === 'null') return language === 'python' ? 'None' : 'null';
      if (t === 'string') return language === 'python' ? 'str' : 'string';
      if (t === 'boolean') return language === 'python' ? 'bool' : 'boolean';
      if (t === 'integer' || t === 'number')
        return language === 'python' ? (t === 'integer' ? 'int' : 'float') : 'number';
      if (t === 'array')
        return language === 'python'
          ? `list[${type(schema.items!, language)}]`
          : `Array<${type(schema.items!, language)}>`;
      if (language === 'python') return 'dict[str, Any]';
      return `{${Object.entries(schema.properties ?? {})
        .map(
          ([key, s]) =>
            `${JSON.stringify(key)}${schema.required?.includes(key) ? '' : '?'}:${type(s, language)}`,
        )
        .join(';')}}`;
    })
    .join(' | ');
}
/** Package contracts are immutable data; installing another package leaves platform transport unchanged. */
export function generateModuleContractBundle(
  value: ModuleManifest,
  artifactSha256: string,
): ModuleContractBundle {
  const m = parseModuleManifest(value);
  if (!MODULE_SHA256.test(artifactSha256))
    throw new ModuleContractError('contract artifact digest');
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
      ['list', r.list, 'get', `/v1/data/${r.key}`],
      ['get', r.get, 'get', `/v1/data/${r.key}/{objectId}`],
      ...(r.create ? [['create', r.create, 'post', `/v1/data/${r.key}`]] : []),
      ...Object.entries(r.actions).map(([key, ref]) => [
        key,
        ref,
        'post',
        `/v1/data/${r.key}/{objectId}/actions/${key}`,
      ]),
    ];
    for (const [operation, ref, method, path] of operations) {
      const e = exports.find((e) => e.key === ref)!;
      if (!e) throw new ModuleContractError('resource public export');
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
        operationId: `resource_${r.key}_${operation}`,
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
          ...(operation === 'list'
            ? [
                {
                  in: 'query',
                  name: 'limit',
                  schema: { type: 'integer', minimum: 1, maximum: r.maxPageSize },
                },
                { in: 'query', name: 'after', schema: { type: 'string', maxLength: 256 } },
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
          [operation === 'create' ? '201' : '200']: {
            description: 'Registered result',
            content: {
              'application/json': {
                schema: { $ref: `#/components/schemas/${schemaName(e.key, 'Output')}` },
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
  const typescript = `// Generated immutable package contract.\nexport const pins=${canonicalJson(pins)} as const;\nexport interface ModuleInputs{${exports.map((e) => `${JSON.stringify(e.key)}:${type(e.inputSchema, 'typescript')}`).join(';')}}\nexport interface ModuleOutputs{${exports.map((e) => `${JSON.stringify(e.key)}:${type(e.outputSchema, 'typescript')}`).join(';')}}\nexport interface ModuleTransport{invoke<T>(request:Record<string,unknown>):Promise<T>}\nexport function invoke<K extends keyof ModuleInputs>(transport:ModuleTransport,key:K,input:ModuleInputs[K]):Promise<ModuleOutputs[K]>{return transport.invoke({...pins[key],input});}\n`;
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
