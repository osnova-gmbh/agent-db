import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import {
  CONTRACT_VERSION,
  OPENAPI_VERSION,
  contractModels,
  smallestValidFixtures,
} from './models.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const json = (value: unknown): Promise<string> =>
  format(JSON.stringify(value), { parser: 'json', printWidth: 100 });

const schemas = await json({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: `https://agentdb.dev/contracts/${CONTRACT_VERSION}/schemas.json`,
  $defs: contractModels,
});
const fixtures = await json(smallestValidFixtures);

const response = (schema: unknown, example: unknown) => ({
  description: 'JSON response',
  content: { 'application/json': { schema, example } },
});
const methodNotAllowed = {
  description: 'Method not allowed',
  headers: { Allow: { schema: { type: 'string', const: 'GET, HEAD' } } },
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/MethodNotAllowed' },
      example: { status: 'method_not_allowed' },
    },
  },
};
const operation = (responses: Record<string, unknown>) => ({
  responses: { ...responses, '405': methodNotAllowed },
});
const openapiModels = JSON.parse(
  JSON.stringify(contractModels).replaceAll('#/$defs/', '#/components/schemas/'),
) as typeof contractModels;
const openapi = await json({
  openapi: '3.1.0',
  info: { title: 'AgentDB probe API', version: OPENAPI_VERSION },
  paths: {
    '/health': {
      get: operation({
        '200': response(
          { $ref: '#/components/schemas/Health' },
          { status: 'alive', service: 'api' },
        ),
      }),
      head: operation({
        '200': response(
          { $ref: '#/components/schemas/Health' },
          { status: 'alive', service: 'api' },
        ),
      }),
    },
    '/ready': {
      get: operation({
        '200': response({ $ref: '#/components/schemas/Ready' }, { status: 'ready' }),
        '503': response({ $ref: '#/components/schemas/Unavailable' }, { status: 'unavailable' }),
      }),
      head: operation({
        '200': response({ $ref: '#/components/schemas/Ready' }, { status: 'ready' }),
        '503': response({ $ref: '#/components/schemas/Unavailable' }, { status: 'unavailable' }),
      }),
    },
    '/version': {
      get: operation({
        '200': response({ $ref: '#/components/schemas/ReleaseManifest' }, undefined),
      }),
      head: operation({
        '200': response({ $ref: '#/components/schemas/ReleaseManifest' }, undefined),
      }),
    },
  },
  components: {
    schemas: {
      ...openapiModels,
      Health: {
        type: 'object',
        required: ['status', 'service'],
        properties: { status: { const: 'alive' }, service: { type: 'string' } },
        additionalProperties: true,
      },
      Ready: {
        type: 'object',
        required: ['status'],
        properties: { status: { const: 'ready' } },
        additionalProperties: true,
      },
      Unavailable: {
        type: 'object',
        required: ['status'],
        properties: { status: { const: 'unavailable' } },
        additionalProperties: true,
      },
      MethodNotAllowed: {
        type: 'object',
        required: ['status'],
        properties: { status: { const: 'method_not_allowed' } },
        additionalProperties: true,
      },
      ReleaseManifest: {
        type: 'object',
        required: ['core', 'api', 'postgres', 'pgboss', 'contracts'],
        additionalProperties: true,
      },
    },
    responses: { MethodNotAllowed: methodNotAllowed },
  },
});

const artifacts = {
  'packages/contracts/generated/schemas.json': schemas,
  'packages/contracts/generated/openapi.json': openapi,
  'packages/contracts/fixtures/smallest-valid.json': fixtures,
};
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const checksums = Object.fromEntries(
  Object.entries(artifacts).map(([path, text]) => [path, sha256(text)]),
);
const contractManifest = {
  version: CONTRACT_VERSION,
  openapiVersion: OPENAPI_VERSION,
  artifacts: checksums,
};

async function main(): Promise<void> {
  const check = process.argv.includes('--check');
  const mismatches: string[] = [];
  for (const [path, content] of Object.entries(artifacts)) {
    const absolute = join(repoRoot, path);
    if (check) {
      if ((await readFile(absolute, 'utf8').catch(() => '')) !== content) mismatches.push(path);
    } else {
      await mkdir(dirname(absolute), { recursive: true });
      await writeFile(absolute, content);
    }
  }
  const docsPath = join(repoRoot, 'docs/release-manifest.json');
  const manifest = JSON.parse(await readFile(docsPath, 'utf8')) as Record<string, unknown>;
  if (check) {
    if (JSON.stringify(manifest.contracts) !== JSON.stringify(contractManifest))
      mismatches.push('docs/release-manifest.json');
  } else {
    manifest.contracts = contractManifest;
    await writeFile(docsPath, await json(manifest));
  }
  if (mismatches.length) throw new Error(`generated contract drift: ${mismatches.join(', ')}`);
  console.log(check ? 'generated contracts are current' : 'generated contracts updated');
}

await main();
