import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { format } from 'prettier';
import { contractJsonSchema } from './dist/schemas.js';

const packageRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(packageRoot, '..', '..');
const committedRoot = join(packageRoot, 'generated');
const versions = { jsonSchema: '1.0.0', openapi: '1.0.0', fixtures: '1.0.0' };
const fixtures = {
  RequestIdentity: [
    {
      tenantId: 'tenant-1',
      principalId: 'principal-1',
      requestId: 'request-1',
      correlationId: 'correlation-1',
    },
    {
      tenantId: 'tenant-1',
      principalId: 'principal-1',
      requestId: 'request-2',
      correlationId: 'correlation-1',
      attemptId: 'attempt-1',
      attemptToken: 'opaque-token',
    },
  ],
  AgentDbError: [{ code: 'not_found', message: 'Not found', correlationId: 'correlation-1' }],
  EventEnvelope: [
    { eventId: 'event-1', occurredAt: '2026-01-01T00:00:00Z', payload: { any: ['JSON', 1, true] } },
  ],
  ArtifactDescriptor: [
    {
      handle: 'artifact-1',
      sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      size: 0,
      mediaType: 'application/octet-stream',
      classification: 'internal',
    },
  ],
};

const validator = new Ajv({ schemaId: 'auto' });
for (const [name, values] of Object.entries(fixtures)) {
  const validate = validator.compile(contractJsonSchema.$defs[name]);
  for (const value of values) {
    if (!validate(value))
      throw new Error(
        `invalid generated ${name} fixture: ${validator.errorsText(validate.errors)}`,
      );
  }
}

const openapi = {
  openapi: '3.1.0',
  info: { title: 'AgentDb API contracts', version: versions.openapi },
  paths: {},
  components: {
    schemas: Object.fromEntries(
      Object.keys(contractJsonSchema.$defs).map((name) => [
        name,
        { $ref: `./json-schema.json#/$defs/${name}` },
      ]),
    ),
  },
};

const canonical = (value) => format(JSON.stringify(value), { parser: 'json', printWidth: 100 });
const bytes = {
  'json-schema.json': await canonical(contractJsonSchema),
  'openapi.json': await canonical(openapi),
  'compatibility-fixtures.json': await canonical(fixtures),
};
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const checksums = Object.fromEntries(
  Object.entries(bytes).map(([name, value]) => [name, sha256(value)]),
);
bytes['checksums.json'] = await canonical({ versions, sha256: checksums });

export async function generate(outputRoot = committedRoot) {
  await mkdir(outputRoot, { recursive: true });
  await Promise.all(
    Object.entries(bytes).map(([name, value]) => writeFile(join(outputRoot, name), value)),
  );
  return { ...bytes };
}

async function updateManifest() {
  const path = join(repoRoot, 'docs', 'release-manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.contracts = {
    jsonSchema: { version: versions.jsonSchema, sha256: checksums['json-schema.json'] },
    openapi: { version: versions.openapi, sha256: checksums['openapi.json'] },
    fixtures: { version: versions.fixtures, sha256: checksums['compatibility-fixtures.json'] },
  };
  await writeFile(path, await canonical(manifest));
}

export async function check() {
  const temporary = await mkdtemp(join(tmpdir(), 'agentdb-contracts-'));
  try {
    await generate(temporary);
    const drift = [];
    for (const name of Object.keys(bytes)) {
      const [expected, actual] = await Promise.all([
        readFile(join(temporary, name), 'utf8'),
        readFile(join(committedRoot, name), 'utf8').catch(() => ''),
      ]);
      if (expected !== actual) drift.push(name);
    }
    const manifest = JSON.parse(
      await readFile(join(repoRoot, 'docs', 'release-manifest.json'), 'utf8'),
    );
    for (const [key, filename] of [
      ['jsonSchema', 'json-schema.json'],
      ['openapi', 'openapi.json'],
      ['fixtures', 'compatibility-fixtures.json'],
    ]) {
      if (
        manifest.contracts?.[key]?.version !== versions[key] ||
        manifest.contracts?.[key]?.sha256 !== checksums[filename]
      )
        drift.push(`release-manifest:${key}`);
    }
    if (drift.length) throw new Error(`generated contract drift: ${drift.join(', ')}`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) await check();
  else {
    await generate();
    await updateManifest();
  }
}
