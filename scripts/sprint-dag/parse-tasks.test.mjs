import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileManifest, run } from './parse-tasks.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const output = new URL(
  '../../docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json',
  import.meta.url,
);
const compiler = fileURLToPath(new URL('./parse-tasks.mjs', import.meta.url));
const hash = (value) => createHash('sha256').update(value).digest('hex');

test('production inputs compile deterministically with authoritative edge directions', async () => {
  const first = await compileManifest({ root });
  const second = await compileManifest({ root });
  assert.deepEqual(second, first);
  assert.equal(first.manifestVersion, 1);
  assert.match(first.sourceDigest, /^[a-f0-9]{64}$/);
  assert.equal(first.summary.taskCount, Object.keys(first.tasks).length);
  assert.equal(first.summary.edgeCount, first.edges.length);
  assert.equal(
    first.summary.dependencyEdgeCount,
    Object.values(first.tasks).reduce((count, task) => count + task.dependencies.length, 0),
  );
  for (const edge of first.edges) assert.deepEqual(Object.keys(edge), ['from', 'to', 'type']);
  for (const task of Object.values(first.tasks)) {
    const effective = first.edges.filter((edge) => edge.from === task.id).map((edge) => edge.to);
    assert.deepEqual(
      task.unlocks,
      [...new Set(effective)].sort((a, b) => a.localeCompare(b, 'en')),
    );
    if (task.phase === '0')
      assert.deepEqual(
        [task.stage, task.profile, task.controlPlane, task.dispatchable],
        [null, 'control-plane', true, false],
      );
  }
  const membership = first.edges.find((edge) => edge.type === 'gateMembership');
  assert.ok(membership);
  assert.ok(first.tasks[membership.from].gateMemberships.includes(membership.to));
  assert.equal(
    first.edges.some(
      (edge) =>
        edge.from === membership.to &&
        edge.to === membership.from &&
        edge.type === 'gateMembership',
    ),
    false,
  );
});

test('committed output matches and check mode does not touch it', async () => {
  const before = await readFile(output);
  const beforeStat = await stat(output);
  const result = spawnSync(process.execPath, [compiler, '--check'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(hash(await readFile(output)), hash(before));
  assert.equal((await stat(output)).mtimeMs, beforeStat.mtimeMs);
});

test('stale check fails without replacing or touching the output', async () => {
  const temporary = new URL(`../../.tmp-stale-manifest-${process.pid}.json`, import.meta.url);
  await writeFile(temporary, '{}\n');
  const beforeStat = await stat(temporary);
  const result = spawnSync(
    process.execPath,
    [compiler, '--check', '--output', temporary.pathname],
    { cwd: root, encoding: 'utf8' },
  );
  assert.notEqual(result.status, 0);
  assert.equal(await readFile(temporary, 'utf8'), '{}\n');
  assert.equal((await stat(temporary)).mtimeMs, beforeStat.mtimeMs);
  await import('node:fs/promises').then(({ rm }) => rm(temporary));
});

const fixtureRoot = fileURLToPath(new URL('./fixtures/compiler', import.meta.url));
const compileFixture = () =>
  compileManifest({
    root: fixtureRoot,
    tasks: 'tasks',
    authority: 'authority.json',
    policy: 'policy.json',
    map: 'map.json',
    profiles: 'profiles.json',
    output: 'out.json',
  });

test('isolated fixtures take Stage/profile from the final map, not 001T seed', async () => {
  const manifest = await compileFixture();
  assert.equal(manifest.tasks['A-001'].stage, 0);
  assert.equal(manifest.tasks['A-001'].profile, 'baseline');
  assert.equal(manifest.tasks['A-001'].optional, false);
  assert.equal(manifest.tasks['001A'].stage, null);
  assert.equal(manifest.tasks['001A'].profile, 'control-plane');
  assert.equal(manifest.tasks['001A'].controlPlane, true);
  assert.equal(manifest.tasks['001A'].dispatchable, false);
  assert.equal(manifest.tasks['A-010'].dispatchable, false);
  assert.deepEqual(
    manifest.stages.map((stage) => stage.gateId),
    ['A-010', 'A-011', 'A-012', 'A-013', 'A-014', 'A-015', 'A-016', 'A-017'],
  );
});

test('isolated fixtures derive unlocks and ignore authored false unlocks', async () => {
  const manifest = await compileFixture();
  const membership = { from: 'A-001', to: 'A-010', type: 'gateMembership' };
  const requiredLeaf = { from: 'A-001', to: 'A-010', type: 'requiredLeaf' };
  assert.deepEqual(manifest.edges, [membership, requiredLeaf]);
  assert.deepEqual(manifest.tasks['A-001'].unlocks, ['A-010']);
  assert.equal(
    manifest.edges.some((edge) => edge.from === 'A-001' && edge.to === 'A-999'),
    false,
  );
  assert.equal(
    manifest.edges.some((edge) => edge.from === 'A-010' && edge.to === 'A-001'),
    false,
  );
  assert.equal(manifest.summary.dependencyEdgeCount, 0);
  assert.equal(manifest.summary.taskCount, Object.keys(manifest.tasks).length);
});

test('duplicate IDs and missing fields fail without replacing the output', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sprint-compiler-'));
  const output = join(dir, 'out.json');
  const argv = [
    '--root',
    dir,
    '--tasks',
    'tasks',
    '--authority',
    'authority.json',
    '--policy',
    'policy.json',
    '--map',
    'map.json',
    '--profiles',
    'profiles.json',
    '--output',
    'out.json',
  ];
  await cp(fixtureRoot, dir, { recursive: true });
  await writeFile(output, '{"keep":true}\n');
  const original = await readFile(join(dir, 'tasks', 'a-001-ready-leaf.md'), 'utf8');
  await writeFile(join(dir, 'tasks', 'a-001-duplicate.md'), original);
  await assert.rejects(() => run(argv), /duplicate ID/);
  assert.equal(await readFile(output, 'utf8'), '{"keep":true}\n');
  await rm(join(dir, 'tasks', 'a-001-duplicate.md'));
  await writeFile(
    join(dir, 'tasks', 'a-001-ready-leaf.md'),
    original.replace('dispatchable: true\n', ''),
  );
  await assert.rejects(() => run(argv), /dispatchable/);
  assert.equal(await readFile(output, 'utf8'), '{"keep":true}\n');
  await rm(dir, { recursive: true, force: true });
});
