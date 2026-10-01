import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertNoWorkflowPatch,
  isWorkflowPath,
  isFactoryControlPath,
  workflowPathsInPatch,
} from './reject-workflow-patch.mjs';

test('workflow path matcher is prefix-exact', () => {
  assert.equal(isWorkflowPath('.github/workflows/ci.yml'), true);
  assert.equal(isWorkflowPath('.github/workflows'), true);
  assert.equal(isWorkflowPath('docs/.github/workflows/ci.yml'), false);
  assert.equal(isWorkflowPath('.github/codex/prompts/implement.md'), false);
});

test('candidate policy rejects evaluator, scenario and factory controller replacement', () => {
  for (const path of [
    '.github/codex/prompts/evaluate.md',
    '.github/codex/prompts/scenario.md',
    '.github/codex/schemas/evaluation.schema.json',
    '.github/codex/schemas/scenario.schema.json',
    '.factory-scripts/package-candidate.mjs',
    '.factory-scripts/reject-workflow-patch.mjs',
  ]) {
    assert.equal(isFactoryControlPath(path), true);
    const patch = `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n`;
    assert.throws(() => assertNoWorkflowPatch(patch), /factory controls/);
    const quoted = path.replaceAll('/', '\\057');
    assert.throws(
      () => assertNoWorkflowPatch(`diff --git "a/${quoted}" "b/${quoted}"\n`),
      /factory controls/,
    );
  }
  assert.equal(isFactoryControlPath('docs/.github/codex/prompts/scenario.md'), false);
  assert.equal(isFactoryControlPath('.factory-scripts-example/readme.md'), false);
  assert.deepEqual(
    assertNoWorkflowPatch('diff --git a/packages/example.ts b/packages/example.ts\n'),
    [],
  );
});

test('patch parser reports added and modified workflow files', () => {
  const patch = [
    'diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml',
    '--- a/.github/workflows/ci.yml',
    '+++ b/.github/workflows/ci.yml',
    '@@ -1 +1 @@',
    '-name: ci',
    '+name: changed',
    'diff --git a/README.md b/README.md',
    '--- a/README.md',
    '+++ b/README.md',
    '@@ -1 +1 @@',
    '-old',
    '+new',
  ].join('\n');
  assert.deepEqual(workflowPathsInPatch(patch), ['.github/workflows/ci.yml']);
});

test('patch parser rejects Git C-quoted workflow paths', () => {
  const patch = [
    'diff --git "a/.github/workflows/ci name.yml" "b/.github/workflows/ci name.yml"',
    '--- "a/.github/workflows/ci name.yml"',
    '+++ "b/.github/workflows/ci name.yml"',
    'diff --git "a/.github/workflows/\\344\\270\\255.yml" "b/.github/workflows/\\344\\270\\255.yml"',
  ].join('\n');
  const paths = workflowPathsInPatch(patch);
  assert.equal(paths.length, 2);
  assert.ok(paths.every((path) => path.startsWith('.github/workflows/')));
  assert.throws(() => assertNoWorkflowPatch(patch), /workflow files/);
});

test('patch parser decodes octal-escaped workflow separators and prefixes', () => {
  for (const encoded of [
    '.github\\057workflows/pwn.yml',
    '\\056github/workflows/pwn.yml',
    '.github/workflows\\057pwn.yml',
  ]) {
    const patch = [
      `diff --git "a/${encoded}" "b/${encoded}"`,
      `--- "a/${encoded}"`,
      `+++ "b/${encoded}"`,
    ].join('\n');
    assert.deepEqual(workflowPathsInPatch(patch), ['.github/workflows/pwn.yml']);
    assert.throws(() => assertNoWorkflowPatch(patch), /workflow files/);
  }
});

test('assertNoWorkflowPatch allows product-only patches and rejects workflow edits', () => {
  const product = [
    'diff --git a/packages/db-core/src/index.ts b/packages/db-core/src/index.ts',
    '--- a/packages/db-core/src/index.ts',
    '+++ b/packages/db-core/src/index.ts',
    '@@ -1 +1 @@',
    '-export {}',
    '+export const ok = 1;',
  ].join('\n');
  assert.deepEqual(assertNoWorkflowPatch(product), []);
  assert.throws(
    () =>
      assertNoWorkflowPatch(
        [
          'diff --git a/.github/workflows/codex-factory.yml b/.github/workflows/codex-factory.yml',
          '+++ b/.github/workflows/codex-factory.yml',
        ].join('\n'),
      ),
    /Factory candidates must not change GitHub workflow files/,
  );
});
