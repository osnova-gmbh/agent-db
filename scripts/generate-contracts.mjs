import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function parseCatalog(root) {
  const operations = JSON.parse(
    readFileSync(join(root, 'packages/contracts/src/http-operations.json'), 'utf8'),
  );
  const source = readFileSync(join(root, 'packages/contracts/src/catalog.ts'), 'utf8');
  const read = (name) => {
    const found = source.match(new RegExp(`export const ${name} = '([^']+)'`));
    if (!found) throw new Error(`missing ${name}`);
    return found[1];
  };
  return {
    operations,
    product: read('PRODUCT_VERSION'),
    api: read('API_VERSION'),
    sdk: read('SDK_SURFACE'),
    schema: read('SCHEMA_SURFACE'),
    queue: read('QUEUE_SURFACE'),
  };
}

function schemaRef(name) {
  return { $ref: `#/components/schemas/${name}` };
}

function objectSchema(properties) {
  return { type: 'object', additionalProperties: true, properties };
}

function buildOpenApi(catalog) {
  const schemas = {
    AgentDbError: objectSchema({
      code: { type: 'string' },
      message: { type: 'string' },
      correlationId: { type: 'string' },
      retryable: { type: 'boolean' },
      details: { type: 'object', additionalProperties: true },
    }),
    HealthResponse: objectSchema({ status: { type: 'string' }, service: { type: 'string' } }),
    ReadyResponse: objectSchema({
      status: { type: 'string' },
      dispatchFrozen: { type: 'boolean' },
    }),
    VersionResponse: objectSchema({
      product: { type: 'string' },
      schema: { type: 'string' },
      api: { type: 'string' },
      queue: { type: 'string' },
      openapi: { type: 'string' },
      sdk: { type: 'string' },
    }),
  };
  for (const operation of catalog.operations) {
    if (operation.request && !schemas[operation.request]) {
      schemas[operation.request] = objectSchema({});
    }
    if (!schemas[operation.response]) schemas[operation.response] = objectSchema({});
  }
  const paths = {};
  for (const operation of catalog.operations) {
    const pathItem = paths[operation.path] ?? (paths[operation.path] = {});
    const method = operation.method.toLowerCase();
    pathItem[method] = {
      operationId: operation.operationId,
      tags: [operation.auth],
      responses: {
        [String(operation.status)]: {
          description: operation.response,
          content: { 'application/json': { schema: schemaRef(operation.response) } },
        },
        default: {
          description: 'Error',
          content: { 'application/json': { schema: schemaRef('AgentDbError') } },
        },
      },
    };
    if (operation.request) {
      pathItem[method].requestBody = {
        required: true,
        content: { 'application/json': { schema: schemaRef(operation.request) } },
      };
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'AgentDb API',
      version: catalog.api,
      description: 'Generated from @agentdb/contracts HTTP operation catalog.',
    },
    jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    paths,
    components: { schemas },
  };
}

function buildSdk(catalog) {
  const methods = catalog.operations
    .filter((operation) => operation.auth !== 'public')
    .map((operation) => {
      const args = ['headers: Record<string, string>'];
      if (operation.path.includes('{')) args.unshift('pathIds: Record<string, string>');
      if (operation.request) args.unshift(`input: unknown`);
      const pathExpr = operation.path.includes('{')
        ? `replacePath('${operation.path}', pathIds)`
        : `'${operation.path}'`;
      const body = operation.request ? 'input' : '{}';
      return `  async ${operation.operationId}(${args.join(', ')}): Promise<unknown> {
    return this.request('${operation.method}', ${pathExpr}, ${body}, headers);
  }`;
    })
    .join('\n');
  return `import type { RequestIdentity } from '@agentdb/contracts';

export const SDK_SURFACE = '${catalog.sdk}' as const;
export const SDK_PACKAGE_VERSION = '${catalog.sdk.split('/')[1] ?? catalog.sdk}' as const;

function replacePath(template: string, pathIds: Record<string, string>): string {
  return template.replace(/\\{([a-zA-Z]+)\\}/g, (_, key: string) => {
    const value = pathIds[key];
    if (!value) throw new Error('validation_failed');
    return value;
  });
}

export class AgentDbClient {
  constructor(private readonly options: { baseUrl: string }) {}

  async request(
    method: string,
    path: string,
    input: unknown,
    headers: Record<string, string>,
  ): Promise<unknown> {
    try {
      const init: RequestInit = {
        method,
        headers: { 'content-type': 'application/json', ...headers },
      };
      if (method !== 'GET') init.body = JSON.stringify(input ?? {});
      const response = await fetch(\`\${this.options.baseUrl}\${path}\`, init);
      return await response.json();
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'request failed');
    }
  }

  async requestByIdentity(
    identity: RequestIdentity,
    operation: string,
    input: unknown,
  ): Promise<unknown> {
    return this.request('POST', \`/operations/\${operation}\`, input, {
      'x-agentdb-request-id': identity.requestId,
      'x-agentdb-correlation-id': identity.correlationId,
    });
  }

${methods}
}

export type { RequestIdentity };
`;
}

export function generateContractArtifacts(root = repoRoot, outputRoot = root) {
  const catalog = parseCatalog(root);
  if (catalog.operations.length < 40) {
    throw new Error(`catalog parsed ${catalog.operations.length} operations`);
  }
  const openapi = buildOpenApi(catalog);
  const encoded = `${JSON.stringify(openapi, null, 2)}\n`;
  const digest = createHash('sha256').update(encoded, 'utf8').digest('hex');
  const openapiPath = join(outputRoot, 'docs/openapi.json');
  const sdkPath = join(outputRoot, 'packages/sdk/src/generated.ts');
  mkdirSync(dirname(openapiPath), { recursive: true });
  mkdirSync(dirname(sdkPath), { recursive: true });
  const operationsPath = join(outputRoot, 'packages/contracts/src/catalog-operations.ts');
  mkdirSync(dirname(operationsPath), { recursive: true });
  const operationsSource = `import type { HttpOperation } from './catalog.js';\n\nexport const HTTP_OPERATIONS: readonly HttpOperation[] = [\n${catalog.operations.map((operation) => `  ${JSON.stringify(operation)},`).join('\n')}\n];\n`;
  writeFileSync(operationsPath, operationsSource);
  writeFileSync(openapiPath, encoded);
  writeFileSync(sdkPath, buildSdk(catalog));
  return {
    digest,
    catalog,
    openapiPath,
    sdkPath,
    encoded,
    sdk: buildSdk(catalog),
    operationsSource,
  };
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const result = generateContractArtifacts();
  process.stdout.write(`generated openapi digest ${result.digest}\n`);
}
