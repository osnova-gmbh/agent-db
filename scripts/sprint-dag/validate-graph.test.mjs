import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { validateManifest } from './validate-graph.mjs';

const root = new URL('../..', import.meta.url);
const manifest = JSON.parse(
  await readFile(
    new URL('docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json', root),
  ),
);
const authority = JSON.parse(await readFile(new URL('docs/normative-manifest.json', root)));
const fixture = JSON.parse(
  await readFile(new URL('scripts/sprint-dag/fixtures/minimal-valid.json', root)),
);
const copy = () => structuredClone(manifest);
const codes = (result) => new Set(result.diagnostics.map((item) => item.code));

test('isolated minimal manifest is valid', () => {
  const result = validateManifest(fixture, {
    canonicalSpecification: { version: 'fixture', sha256: 'fixture-checksum' },
  });
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics, null, 2));
});

test('canonical diagnostics are deterministic and metrics are derived', () => {
  const first = validateManifest(copy(), authority, {
    expectedSourceDigest: manifest.sourceDigest,
  });
  const second = validateManifest(copy(), authority, {
    expectedSourceDigest: manifest.sourceDigest,
  });
  assert.deepEqual(second, first);
  assert.equal(first.metrics.taskCount, Object.keys(manifest.tasks).length);
  assert.equal(first.metrics.edgeCount, manifest.edges.length);
});

const cases = [
  [
    'authority version',
    (value) => (value.canonicalAuthorityVersion = 'draft'),
    'AUTHORITY_VERSION_MISMATCH',
  ],
  ['source digest', (value) => (value.sourceDigest = '0'.repeat(64)), 'SOURCE_DIGEST_MISMATCH'],
  [
    'dangling edge',
    (value) => value.edges.push({ from: 'MISSING', to: '001A', type: 'dependency' }),
    'DANGLING_EDGE',
  ],
  [
    'duplicate edge',
    (value) => value.edges.push(structuredClone(value.edges[0])),
    'DUPLICATE_EDGE',
  ],
  [
    'reversed edge',
    (value) =>
      value.edges.push({ ...value.edges[0], from: value.edges[0].to, to: value.edges[0].from }),
    'MATERIALIZED_EDGE_UNEXPECTED',
  ],
  [
    'resource alias',
    (value) => value.tasks['001A'].resources.push('scheduler:state'),
    'RESOURCE_KEY_INVALID',
  ],
  [
    'classification',
    (value) => (value.tasks['001A'].stage = 0),
    'PHASE_ZERO_CLASSIFICATION_INVALID',
  ],
  [
    'unknown mode',
    (value) => (value.tasks['001A'].executionMode = 'manual'),
    'EXECUTION_MODE_INVALID',
  ],
];

for (const [name, mutate, code] of cases) {
  test(`rejects ${name}`, () => {
    const value = copy();
    mutate(value);
    assert.ok(
      codes(
        validateManifest(value, authority, { expectedSourceDigest: manifest.sourceDigest }),
      ).has(code),
    );
  });
}

test('cycle diagnostics include a concrete typed path and input is not mutated', () => {
  const value = copy();
  value.tasks['001A'].dependencies.push('001X');
  value.edges.push({ from: '001X', to: '001A', type: 'dependency' });
  const before = JSON.stringify(value);
  const result = validateManifest(value, authority, {
    expectedSourceDigest: manifest.sourceDigest,
  });
  const cycle = result.diagnostics.find((item) => item.code === 'DEPENDENCY_CYCLE');
  assert.ok(cycle?.path.length);
  assert.ok(cycle.path.every((edge) => edge.from && edge.to && edge.type));
  assert.equal(JSON.stringify(value), before);
});
