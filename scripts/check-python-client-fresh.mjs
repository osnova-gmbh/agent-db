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

const SURFACE = /\b\d{14}__[a-z][a-z0-9_]*\b/g;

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
  const specSurfaces = [...new Set(spec.toString('utf8').match(SURFACE) ?? [])].sort();
  for (const path of [
    'clients/python-canonical/agentdb_client/models/version_response.py',
    'clients/python-canonical/agentdb_client/models/claim_release_compatibility.py',
  ]) {
    const surfaces = [...new Set(read(path).toString('utf8').match(SURFACE) ?? [])].sort();
    if (surfaces.join(',') !== specSurfaces.join(',')) {
      problems.push(
        `${path}: schema surfaces [${surfaces}] != docs/openapi.json [${specSurfaces}]`,
      );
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
