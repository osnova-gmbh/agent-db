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
  await readFile(new URL('.factory-scripts/sprint-dag/fixtures/minimal-valid.json', root)),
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

const isolated = () => structuredClone(fixture);
const isolatedAuthority = {
  canonicalSpecification: { version: 'fixture', sha256: 'fixture-checksum' },
};

test('isolated fixtures reject stage inversion, empty required leaves, and reversed membership', () => {
  const inverted = isolated();
  inverted.tasks['A-001'].stage = 1;
  inverted.edges.push({ from: 'A-002', to: 'A-001', type: 'dependency' });
  inverted.tasks['A-001'].dependencies.push('A-002');
  const inversion = validateManifest(inverted, isolatedAuthority);
  assert.ok(codes(inversion).has('STAGE_INVERSION'));

  const emptyLeaves = isolated();
  emptyLeaves.tasks['A-002'].requiredLeaves = [];
  emptyLeaves.gates['A-002'].requiredLeaves = [];
  emptyLeaves.edges = emptyLeaves.edges.filter((edge) => edge.type !== 'requiredLeaf');
  assert.ok(codes(validateManifest(emptyLeaves, isolatedAuthority)).has('REQUIRED_LEAVES_EMPTY'));

  const reversed = isolated();
  reversed.edges = reversed.edges.map((edge) =>
    edge.type === 'gateMembership' ? { from: edge.to, to: edge.from, type: edge.type } : edge,
  );
  assert.ok(
    codes(validateManifest(reversed, isolatedAuthority)).has('MATERIALIZED_EDGE_UNEXPECTED') ||
      codes(validateManifest(reversed, isolatedAuthority)).has('GATE_MEMBERSHIP_MISMATCH'),
  );
});

test('isolated fixtures reject a dispatchable gate and a non-null Phase 0 stage', () => {
  const dispatchableGate = isolated();
  dispatchableGate.tasks['A-002'].dispatchable = true;
  dispatchableGate.gates['A-002'].dispatchable = true;
  assert.ok(
    codes(validateManifest(dispatchableGate, isolatedAuthority)).has('DERIVED_NODE_DISPATCHABLE'),
  );

  const phaseZero = isolated();
  phaseZero.tasks['001A'] = {
    ...phaseZero.tasks['A-001'],
    id: '001A',
    phase: '0',
    stage: 0,
    profile: 'control-plane',
    controlPlane: true,
    dispatchable: false,
    source: 'fixtures/001a.md',
    gateMemberships: [],
    unlocks: [],
  };
  assert.ok(
    codes(validateManifest(phaseZero, isolatedAuthority)).has('PHASE_ZERO_CLASSIFICATION_INVALID'),
  );
});

test('isolated fixtures reject completion cycles, bad profiles, and duplicate migration slots', () => {
  const completion = isolated();
  completion.tasks['A-002'].requiredLeaves.push('A-002');
  completion.edges.push({ from: 'A-002', to: 'A-002', type: 'requiredLeaf' });
  const completionResult = validateManifest(completion, isolatedAuthority);
  assert.ok(
    codes(completionResult).has('COMPLETION_CYCLE') || codes(completionResult).has('SELF_EDGE'),
  );

  const profile = isolated();
  profile.tasks['A-001'].profile = 'missing-profile';
  assert.ok(codes(validateManifest(profile, isolatedAuthority)).has('PROFILE_INVALID'));

  const migration = isolated();
  migration.tasks['A-001'].migrationSlot = 'core/000001';
  migration.tasks['A-001'].resources = ['migration-sequence:core', 'migration-slot:core/000001'];
  const sibling = structuredClone(migration.tasks['A-001']);
  sibling.id = 'A-003';
  sibling.source = 'fixtures/a-003.md';
  sibling.gateMemberships = [];
  sibling.unlocks = [];
  migration.tasks['A-003'] = sibling;
  assert.ok(codes(validateManifest(migration, isolatedAuthority)).has('MIGRATION_SLOT_DUPLICATE'));
});

test('isolated fixtures reject mixed cycles, cross-plane edges, and invalid required leaves', () => {
  const mixed = isolated();
  mixed.tasks['A-001'].dependencies.push('A-002');
  mixed.edges.push({ from: 'A-002', to: 'A-001', type: 'dependency' });
  const mixedResult = validateManifest(mixed, isolatedAuthority);
  assert.ok(codes(mixedResult).has('MIXED_CYCLE'));
  const mixedCycle = mixedResult.diagnostics.find((item) => item.code === 'MIXED_CYCLE');
  assert.ok(mixedCycle?.path?.length);

  const cross = isolated();
  cross.tasks['001A'] = {
    ...cross.tasks['A-001'],
    id: '001A',
    phase: '0',
    stage: null,
    profile: 'control-plane',
    controlPlane: true,
    dispatchable: false,
    source: 'fixtures/001a.md',
    dependencies: [],
    gateMemberships: [],
    unlocks: ['A-001'],
  };
  cross.tasks['A-001'].dependencies.push('001A');
  cross.edges.push({ from: '001A', to: 'A-001', type: 'dependency' });
  assert.ok(codes(validateManifest(cross, isolatedAuthority)).has('CROSS_PLANE_EDGE'));

  const dangling = isolated();
  dangling.tasks['A-001'].dependencies.push('MISSING');
  assert.ok(codes(validateManifest(dangling, isolatedAuthority)).has('DANGLING_REFERENCE'));

  const leaf = isolated();
  leaf.tasks['A-001'].dispatchable = false;
  assert.ok(codes(validateManifest(leaf, isolatedAuthority)).has('REQUIRED_LEAF_INVALID'));

  const membership = isolated();
  membership.gates['A-002'].members = [];
  assert.ok(codes(validateManifest(membership, isolatedAuthority)).has('GATE_MEMBERSHIP_MISMATCH'));
});

test('isolated classification fixtures reject control-plane A-G and dispatchable Phase 0', () => {
  const controlPlaneAg = isolated();
  controlPlaneAg.tasks['A-001'].controlPlane = true;
  assert.ok(
    codes(validateManifest(controlPlaneAg, isolatedAuthority)).has(
      'IMPLEMENTATION_CONTROL_PLANE_INVALID',
    ),
  );

  const dispatchableZero = isolated();
  dispatchableZero.tasks['001A'] = {
    ...dispatchableZero.tasks['A-001'],
    id: '001A',
    phase: '0',
    stage: null,
    profile: 'control-plane',
    controlPlane: true,
    dispatchable: true,
    source: 'fixtures/001a.md',
    gateMemberships: [],
    unlocks: [],
  };
  assert.ok(
    codes(validateManifest(dispatchableZero, isolatedAuthority)).has(
      'PHASE_ZERO_CLASSIFICATION_INVALID',
    ) ||
      codes(validateManifest(dispatchableZero, isolatedAuthority)).has('DISPATCHABILITY_INVALID'),
  );
});

test('isolated informational parents stay off the scheduling graph', () => {
  const value = isolated();
  value.tasks['A-001'].parent = 'A-002';
  value.tasks['A-001'].parentScheduling = 'informational';
  const result = validateManifest(value, isolatedAuthority);
  assert.equal(
    result.diagnostics.some((item) => item.code === 'MATERIALIZED_EDGE_MISSING'),
    false,
    JSON.stringify(result.diagnostics, null, 2),
  );
});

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
