import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const runner = readFileSync(new URL('./run-isolated-validation.sh', import.meta.url), 'utf8');
const dependencyPreparation = readFileSync(
  new URL('./prepare-candidate-dependencies.sh', import.meta.url),
  'utf8',
);

test('validation phases use fresh immutable source snapshots', () => {
  assert.match(runner, /validation-source\.tar/);
  assert.match(
    runner,
    /"corepack pnpm run lint"[\s\S]+"corepack pnpm run build && corepack pnpm exec node scripts\/verify-pristine\.mjs --gate test"[\s\S]+"corepack pnpm exec node --test \.factory-scripts\/\*\.test\.mjs"[\s\S]+"corepack pnpm run check:scope"[\s\S]+"corepack pnpm run check:roles"[\s\S]+"corepack pnpm run check:normative"[\s\S]+"corepack pnpm run check:antisuppression"/,
  );
  assert.match(
    runner,
    /"corepack pnpm run build && corepack pnpm exec node scripts\/verify-pristine\.mjs --gate test"/,
  );
  assert.match(runner, /bash -lc "\$VALIDATION_COMMAND"/);
  assert.match(runner, /VALIDATION_REPORT_HELPER/);
  assert.match(runner, /VALIDATION_REPORT_PATH/);
  assert.match(runner, /VALIDATION_BASE_SHA/);
  assert.match(runner, /VALIDATION_PATCH_PATH/);
  assert.match(runner, /GITHUB_RUN_ID/);
  assert.match(runner, /"\$VALIDATION_REPORT_HELPER" init/);
  assert.match(runner, /"\$VALIDATION_REPORT_HELPER" record/);
  assert.match(runner, /validation-\$\{index\}\.stdout/);
  assert.match(runner, /validation-\$\{index\}\.stderr/);
  assert.match(runner, /tail -c 8192/);
  assert.match(runner, /exit 64/);
  assert.match(runner, /deterministic confirmation|confirmation_exit/);
  assert.doesNotMatch(runner, /cat "\$stdout_path"|cat "\$stderr_path"/);
  assert.match(runner, /--network none/);
  assert.match(runner, /\/repo:rw,exec,nosuid,nodev/);
  assert.match(runner, /--volume "\$archive:\/input\/source\.tar:ro"/);
  assert.match(runner, /COREPACK_CACHE:\/corepack:ro/);
  assert.match(runner, /COREPACK_HOME=\/corepack/);
  assert.match(runner, /PNPM_STORE:\/pnpm-store:ro/);
  assert.match(runner, /pnpm install[\s\S]+--offline/);
  assert.match(runner, /--ignore-pnpmfile/);
  assert.doesNotMatch(runner, /node_modules:\/repo\/node_modules:ro/);
  assert.doesNotMatch(runner, /GITHUB_WORKSPACE:\/repo/);
});

test('candidate dependencies are fetched and audited without host credentials', () => {
  assert.match(dependencyPreparation, /GITHUB_WORKSPACE:\/source:ro/);
  assert.match(dependencyPreparation, /--ignore-pnpmfile/);
  assert.match(dependencyPreparation, /--ignore-scripts/);
  assert.match(dependencyPreparation, /pnpm fetch/);
  assert.match(dependencyPreparation, /pnpm audit/);
  assert.match(
    dependencyPreparation,
    /pnpm config get auditConfig[\s\S]+--location project[\s\S]+--config\.ignore-pnpmfile=true/,
  );
  assert.match(dependencyPreparation, /workspace auditConfig is not allowed/);
  assert.match(dependencyPreparation, /registry=https:\/\/registry\.npmjs\.org\//);
  assert.match(dependencyPreparation, /NPM_CONFIG_USERCONFIG=\/tmp\/empty-npmrc/);
  assert.doesNotMatch(dependencyPreparation, /github\.token|GH_TOKEN|GITHUB_TOKEN/);
});
