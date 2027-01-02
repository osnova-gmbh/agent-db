#!/usr/bin/env node
// Fails when the generated canonical Python client no longer matches docs/openapi.json.
// A schema-surface change edits docs/openapi.json; the client's candidate records and
// its generated release-surface enums must be regenerated in the same change
// (node scripts/generate-python-client.mjs), or every claim and version check of the
// published client fails against the server.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Match the pinned generator's field validators, never comments or error messages.
const models = [
  [
    'VersionResponse',
    'version_response',
    {
      product: 'product',
      schema: 'var_schema',
      api: 'api',
      queue: 'queue',
      sdk: 'sdk',
    },
  ],
  [
    'ClaimReleaseCompatibility',
    'claim_release_compatibility',
    {
      productVersion: 'product_version',
      apiVersion: 'api_version',
      schemaSurface: 'schema_surface',
      queueSurface: 'queue_surface',
      sdkSurface: 'sdk_surface',
      claimPayloadVersion: 'claim_payload_version',
    },
  ],
];

export function checkPythonClientFresh(root) {
  const read = (path) => readFileSync(join(root, path));
  const problems = [];
  const spec = read('docs/openapi.json');
  const specSha = createHash('sha256').update(spec).digest('hex');
  for (const path of [
    'clients/python-canonical/AGENTDB_CLIENT_CANDIDATE.json',
    'clients/python-canonical/agentdb_client/candidate.json',
  ]) {
    const recorded = JSON.parse(read(path).toString('utf8')).openApiSha256;
    if (recorded !== specSha) {
      problems.push(`${path}: openApiSha256 ${recorded} != sha256(docs/openapi.json) ${specSha}`);
    }
  }
  const schemas = JSON.parse(spec.toString('utf8')).components.schemas;
  for (const [schema, model, fields] of models) {
    const path = `clients/python-canonical/agentdb_client/models/${model}.py`;
    const source = read(path).toString('utf8').replaceAll('\r\n', '\n');
    for (const [property, field] of Object.entries(fields)) {
      const expected = schemas[schema]?.properties?.[property]?.const;
      const literal = typeof expected === 'string' ? `'${expected}'` : expected;
      const validator = `    @field_validator('${field}')
    def ${field}_validate_enum(cls, value):
        """Validates the enum"""
        if value not in set([${literal}]):
            raise ValueError(`;
      if (expected === undefined || !source.includes(validator)) {
        problems.push(
          `${path}: validator does not match ${schema}.${property} in docs/openapi.json`,
        );
      }
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
  const problems = checkPythonClientFresh(root);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error('Regenerate the client: node scripts/generate-python-client.mjs');
    process.exit(1);
  }
  console.log('canonical Python client matches docs/openapi.json');
}
