import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertNoWorkflowPatch,
  isWorkflowPath,
  workflowPathsInPatch,
} from './reject-workflow-patch.mjs';

test('workflow path matcher is prefix-exact', () => {
  assert.equal(isWorkflowPath('.github/workflows/ci.yml'), true);
  assert.equal(isWorkflowPath('.github/workflows'), true);
  assert.equal(isWorkflowPath('docs/.github/workflows/ci.yml'), false);
  assert.equal(isWorkflowPath('.github/codex/prompts/implement.md'), false);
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
