import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import { CONTRACT_VERSION, OPENAPI_VERSION, models } from '../dist/models.js';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = join(packageRoot, '..', '..');
const generatedRoot = join(packageRoot, 'generated');
const check = process.argv.includes('--check');
const prettierOptions = {
  singleQuote: true,
  printWidth: 100,
  trailingComma: 'all',
  endOfLine: 'lf',
};
const json = (value) => format(JSON.stringify(value), { ...prettierOptions, parser: 'json' });
const artifacts = new Map();

for (const [name, model] of Object.entries(models)) {
  artifacts.set(
    `schemas/${name}.schema.json`,
    await json({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `https://agent.db/contracts/${CONTRACT_VERSION}/${name}.schema.json`,
      title: name,
      ...model.schema,
    }),
  );
  artifacts.set(`fixtures/${name}.json`, await json(model.fixture));
}

const response = (schema, description = 'Successful response') => ({
  description,
  content: { 'application/json': { schema } },
});
const methodNotAllowed = {
  description: 'Method not allowed',
  headers: { Allow: { required: true, schema: { type: 'string', const: 'GET, HEAD' } } },
  content: { 'application/json': { schema: { $ref: '#/components/schemas/MethodNotAllowed' } } },
};
const operations = (schema, extra = {}) => ({
  get: {
    responses: {
      200: response(schema),
      405: { $ref: '#/components/responses/MethodNotAllowed' },
      ...extra,
    },
  },
  head: {
    responses: {
      200: response(schema),
      405: { $ref: '#/components/responses/MethodNotAllowed' },
      ...extra,
    },
  },
});
const openapi = {
  openapi: '3.1.0',
  info: { title: 'agent.db probe API', version: OPENAPI_VERSION },
  paths: {
    '/health': operations({ $ref: '#/components/schemas/Health' }),
    '/ready': operations(
      { $ref: '#/components/schemas/Ready' },
      { 503: response({ $ref: '#/components/schemas/Unavailable' }, 'Unavailable') },
    ),
    '/version': operations({ $ref: '#/components/schemas/Version' }),
  },
  components: {
    schemas: {
      ...Object.fromEntries(Object.entries(models).map(([name, model]) => [name, model.schema])),
      Health: {
        type: 'object',
        required: ['status', 'service'],
        properties: { status: { const: 'alive' }, service: { enum: ['api', 'coordinator'] } },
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
      NotFound: {
        type: 'object',
        required: ['status'],
        properties: { status: { const: 'not_found' } },
        additionalProperties: true,
      },
      MethodNotAllowed: {
        type: 'object',
        required: ['status'],
        properties: { status: { const: 'method_not_allowed' } },
        additionalProperties: true,
      },
      Version: { type: 'object', additionalProperties: true },
    },
    responses: {
      NotFound: response({ $ref: '#/components/schemas/NotFound' }, 'Unknown path'),
      MethodNotAllowed: methodNotAllowed,
    },
  },
};
artifacts.set('openapi.json', await json(openapi));

const checksums = Object.fromEntries(
  [...artifacts].map(([path, contents]) => [
    `packages/contracts/generated/${path}`,
    createHash('sha256').update(contents).digest('hex'),
  ]),
);
const manifest = {
  core: { schema: 'core', migrations: ['000001__core_hardening', '000002__core_bootstrap_tables'] },
  api: { package: '@agentdb/api', version: '0.0.0' },
  contracts: { package: '@agentdb/contracts', version: CONTRACT_VERSION },
  openapi: { version: OPENAPI_VERSION },
  artifacts: checksums,
  postgres: { major: 17 },
  pgboss: { package: '12.27.0', schema: 37 },
};
const runtimeSource = await format(
  `export const RELEASE_MANIFEST = ${JSON.stringify(manifest)} as const;`,
  { ...prettierOptions, parser: 'typescript' },
);
const outputs = new Map([...artifacts].map(([path, value]) => [join(generatedRoot, path), value]));
outputs.set(join(repoRoot, 'docs/release-manifest.json'), await json(manifest));
outputs.set(join(repoRoot, 'packages/platform-runtime/src/release-manifest.ts'), runtimeSource);

let drift = false;
for (const [path, contents] of outputs) {
  if (check) {
    const current = await readFile(path, 'utf8').catch(() => undefined);
    if (current !== contents) {
      process.stderr.write(`contract drift: ${path}\n`);
      drift = true;
    }
  } else {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }
}
if (drift) process.exitCode = 1;
else
  process.stdout.write(
    check ? 'contract artifacts are current\n' : 'contract artifacts generated\n',
  );
