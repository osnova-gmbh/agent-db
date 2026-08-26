import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { compileManifest } from './parse-tasks.mjs';

const root = new URL('../..', import.meta.url).pathname;
const output = new URL(
  '../../docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json',
  import.meta.url,
);
const compiler = new URL('./parse-tasks.mjs', import.meta.url).pathname;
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
