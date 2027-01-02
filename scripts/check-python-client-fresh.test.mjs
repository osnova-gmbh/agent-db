import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkPythonClientFresh } from './check-python-client-fresh.mjs';

function fixture(
  t,
  { staleHash = false, changeModel = (text) => text, changeSpec = () => {} } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'client-fresh-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const doc = JSON.parse(read('docs/openapi.json'));
  changeSpec(doc.components.schemas);
  const spec = JSON.stringify(doc);
  write('docs/openapi.json', spec);
  const sha = staleHash ? 'b'.repeat(64) : createHash('sha256').update(spec).digest('hex');
  const candidate = JSON.stringify({ openApiSha256: sha });
  write('clients/python-canonical/AGENTDB_CLIENT_CANDIDATE.json', candidate);
  write('clients/python-canonical/agentdb_client/candidate.json', candidate);
  for (const model of ['version_response', 'claim_release_compatibility']) {
    const path = `clients/python-canonical/agentdb_client/models/${model}.py`;
    write(path, changeModel(read(path)));
  }
  return checkPythonClientFresh(root);
}

test('a regenerated client passes', (t) => {
  assert.deepEqual(fixture(t), []);
});

test('both stale OpenAPI hashes fail', (t) => {
  const problems = fixture(t, { staleHash: true });
  assert.equal(problems.length, 2);
  for (const problem of problems) assert.match(problem, /openApiSha256/);
});

test('a current migration name in an error message cannot mask a disabled check', (t) => {
  const problems = fixture(t, {
    changeModel: (text) => text.replace(/if value not in set\(\['\d{14}__[^']+'\]\):/, 'if False:'),
  });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /VersionResponse.schema /);
  assert.match(problems[1], /ClaimReleaseCompatibility.schemaSurface /);
});

test('checks each release field independently even with fresh candidate hashes', (t) => {
  const problems = fixture(t, {
    changeSpec(schemas) {
      schemas.VersionResponse.properties.sdk.const = '1/9.9.9';
      schemas.ClaimReleaseCompatibility.properties.claimPayloadVersion.const++;
      delete schemas.ClaimReleaseCompatibility.properties.queueSurface.const;
    },
  });
  assert.equal(problems.length, 3);
  assert.match(problems[0], /VersionResponse.sdk /);
  assert.match(problems[1], /ClaimReleaseCompatibility.queueSurface /);
  assert.match(problems[2], /ClaimReleaseCompatibility.claimPayloadVersion /);
});
