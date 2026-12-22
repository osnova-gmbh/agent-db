import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkPythonClientFresh } from './check-python-client-fresh.mjs';

function fixture({ specSurface, clientSurface, recordedSha }) {
  const root = mkdtempSync(join(tmpdir(), 'client-fresh-'));
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const spec = JSON.stringify({ schemaSurface: { enum: [specSurface] } });
  write('docs/openapi.json', spec);
  const sha = recordedSha ?? createHash('sha256').update(spec).digest('hex');
  const candidate = JSON.stringify({ openApiSha256: sha });
  write('clients/python-canonical/AGENTDB_CLIENT_CANDIDATE.json', candidate);
  write('clients/python-canonical/agentdb_client/candidate.json', candidate);
  const model = `if value not in set(['${clientSurface}']):\n`;
  write('clients/python-canonical/agentdb_client/models/version_response.py', model);
  write('clients/python-canonical/agentdb_client/models/claim_release_compatibility.py', model);
  return root;
}

const NEW = '20261223000900__queue_and_dispatch_plumbing';
const OLD = '20261223000700__mailbox_queue_delivery';

test('a regenerated client passes', () => {
  const root = fixture({ specSurface: NEW, clientSurface: NEW });
  try {
    assert.deepEqual(checkPythonClientFresh(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a stale OpenAPI hash fails', () => {
  const root = fixture({ specSurface: NEW, clientSurface: NEW, recordedSha: 'b'.repeat(64) });
  try {
    const problems = checkPythonClientFresh(root);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /openApiSha256/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a stale schema surface enum fails', () => {
  const root = fixture({ specSurface: NEW, clientSurface: OLD });
  try {
    const problems = checkPythonClientFresh(root);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /schema surfaces/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
