import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

function workflowJobs(source) {
  const lines = source.split(/\r?\n/);
  const jobs = new Map();
  let current = null;
  for (const line of lines) {
    const job = line.match(/^  ([A-Za-z0-9_]+):$/)?.[1];
    if (job) {
      current = { permissions: {}, source: '' };
      jobs.set(job, current);
      continue;
    }
    if (!current) continue;
    current.source += `${line}\n`;
    if (!current.inPermissions && line === '    permissions:') {
      current.inPermissions = true;
      continue;
    }
    if (current.inPermissions) {
      const permission = line.match(/^      ([A-Za-z-]+): (read|write|none)$/);
      if (permission) current.permissions[permission[1]] = permission[2];
      else if (!/^      /.test(line)) current.inPermissions = false;
    }
  }
  return jobs;
}

function assertTrustedModelControls(source, job, prompt, schema) {
  const section = workflowJobs(source).get(job).source;
  const promptCopy = `cp .github/codex/prompts/${prompt}.md "$RUNNER_TEMP/${prompt}-prompt.md"`;
  const schemaCopy = `cp .github/codex/schemas/${schema}.schema.json "$RUNNER_TEMP/${schema}.schema.json"`;
  const apply = section.indexOf('git apply --index --binary');
  assert.ok(apply > 0);
  assert.ok(section.indexOf(promptCopy) >= 0 && section.indexOf(promptCopy) < apply);
  assert.ok(section.indexOf(schemaCopy) >= 0 && section.indexOf(schemaCopy) < apply);
  assert.ok(section.includes('prompt-file: ${{ runner.temp }}/' + prompt + '-prompt.md'));
  assert.ok(section.includes('output-schema-file: ${{ runner.temp }}/' + schema + '.schema.json'));
}
test('factory keeps the complete issue-to-scenario lifecycle', () => {
  const workflow = read('.github/workflows/codex-factory.yml');

  for (const stage of [
    'context',
    'triage',
    'spec',
    'generate',
    'validate_0',
    'repair_1',
    'validate_1',
    'repair_2',
    'validate_2',
    'select',
    'evaluate',
    'scenario',
    'scenario_test',
    'publish',
    'terminal',
  ]) {
    assert.match(workflow, new RegExp(`^  ${stage}:$`, 'm'));
  }
  assert.match(workflow, /needs: \[context, select, evaluate, scenario, scenario_test\]/);
  assert.match(
    workflow,
    /evaluate:\s+name: Evaluate selected candidate with Codex\s+needs: \[context, spec, select\]/,
  );
  assert.match(
    workflow,
    /validate_0:\s+name: Validate generation 0 without write credentials\s+needs: \[generate\]/,
  );
});

test('factory keeps event-specific branch and trusted-actor intake guards', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const contextStart = workflow.indexOf('  context:');
  const contextEnd = workflow.indexOf('    runs-on:', contextStart);
  const guard = workflow.slice(contextStart, contextEnd);

  assert.match(guard, /github\.event_name == 'workflow_dispatch'[\s\S]+?github\.ref == format\(/);
  assert.match(guard, /github\.event_name == 'issues'[\s\S]+?github\.ref == format\(/);
  assert.match(
    guard,
    /github\.event_name == 'issue_comment'[\s\S]+?github\.workflow_ref == format\(/,
  );
  assert.match(guard, /github\.event\.action == 'opened'/);
  assert.match(guard, /github\.event\.issue\.author_association == 'MEMBER'/);
  assert.match(
    guard,
    /github\.event_name == 'issue_comment'[\s\S]+?github\.event\.comment\.author_association == 'MEMBER'/,
  );
  assert.match(guard, /github\.event\.comment\.user\.login != 'github-actions\[bot\]'/);
  assert.match(guard, /github\.event\.comment\.user\.login != 'factory-workflows\[bot\]'/);
  assert.match(guard, /factory:needs-info/);
  assert.match(guard, /factory:approve/);
  assert.match(guard, /factory:wait/);
  assert.match(workflow, /Verify triggering actor has write access/);
  assert.match(workflow, /admin\|maintain\|write/);
});

test('every Codex stage allows the trusted Factory and Scheduler App bots', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const codexStages = workflow.match(/uses: openai\/codex-action@[^\n]+/g) ?? [];
  const botAllowlists =
    workflow.match(
      /allow-bot-users: '\$\{\{ vars\.FACTORY_APP_SLUG \}\},\$\{\{ vars\.SCHEDULER_APP_SLUG \}\}'/g,
    ) ?? [];

  assert.equal(codexStages.length, 7);
  assert.equal(botAllowlists.length, codexStages.length);
});

test('a bounded specification stage sits between triage and implementation', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const prompt = read('.github/codex/prompts/spec.md');
  const triagePrompt = read('.github/codex/prompts/triage.md');

  // The spec stage is Codex-driven with a strict, re-validated output contract.
  assert.match(workflow, /spec:\s+name: Specify feature with Codex\s+needs: \[context, triage\]/);
  assert.match(workflow, /prompt-file: \.github\/codex\/prompts\/spec\.md/);
  assert.match(workflow, /output-schema-file: \.github\/codex\/schemas\/spec\.schema\.json/);
  assert.match(workflow, /validate-spec\.mjs" --validate \.factory\/spec\.json/);

  // Implementation only runs when the spec stage decides to proceed.
  assert.match(
    workflow,
    /generate:\s+name: Build implementation with Codex\s+needs: \[context, spec\]/,
  );
  assert.match(
    workflow,
    /generate:[\s\S]+?needs\.spec\.outputs\.proceed == 'true'[\s\S]+?runs-on:/,
  );

  // The spec is read-only, grounded, and downstream stages consume it.
  assert.match(workflow, /Specify with Codex[\s\S]+?permission-profile: ['"]:read-only['"]/);
  assert.match(prompt, /README\.md/);
  assert.match(prompt, /references/);
  assert.match(prompt, /locked pair/);
  assert.match(prompt, /\.github\/workflows\//);
  assert.match(prompt, /do not ask the same question again/);
  assert.match(prompt, /implementation gap is\s+not evidence/);
  assert.match(prompt, /latestMaintainerClarification/);
  assert.match(triagePrompt, /Never repeat a question/);
  assert.match(triagePrompt, /implementation work, not a reason/);
  assert.match(triagePrompt, /latestMaintainerClarification/);
  assert.match(workflow, /latestMaintainerClarification/);
  assert.match(workflow, /select\(is_maintainer\)/);
  assert.ok(workflow.includes('sub("^/(approve|fix)'));
  for (const consumer of [
    '.github/codex/prompts/implement.md',
    '.github/codex/prompts/evaluate.md',
    '.github/codex/prompts/scenario.md',
  ]) {
    assert.match(read(consumer), /\.factory\/spec\.json/);
  }
});

test('the approval gate holds at spec and the conversation re-specs', () => {
  const workflow = read('.github/workflows/codex-factory.yml');

  // Bot comments never re-trigger the factory (no self-conversation loop).
  assert.match(workflow, /github\.event\.comment\.user\.login != 'github-actions\[bot\]'/);
  // An authenticated /approve command deterministically releases either
  // clarification or spec review without letting Codex reopen the same question.
  assert.match(workflow, /approve_requested/);
  assert.match(workflow, /"\/approve"\|"\/approve "\*\)/);
  assert.match(workflow, /needs\.context\.outputs\.approve_requested == 'true'/);
  assert.match(workflow, /needs\.context\.outputs\.approval == 'true'/);
  assert.match(workflow, /needs\.context\.outputs\.approval != 'true'/);
  assert.match(workflow, /Materialize approved clarification/);
  assert.match(workflow, /approved needs-info result requires a maintainer clarification/i);
  assert.match(workflow, /\.readiness = "specified"/);
  assert.match(workflow, /TRIGGER_COMMENT_BODY: \$\{\{ github\.event\.comment\.body \}\}/);
  assert.match(workflow, /--arg trigger_comment "\$TRIGGER_COMMENT_BODY"/);
  assert.match(workflow, /if trusted_trigger then\s+\$trigger_comment/);
  assert.match(workflow, /remove-label "factory:approve"/);
  for (const stage of [
    'generate',
    'validate_0',
    'repair_1',
    'validate_1',
    'repair_2',
    'validate_2',
    'select',
    'evaluate',
    'scenario',
    'scenario_test',
  ]) {
    assert.match(
      workflow,
      new RegExp(`${stage}:\\s+[\\s\\S]+?if: >-\\s+\\$\\{\\{\\s+!cancelled\\(\\)`),
    );
  }
  // A spec with unresolved questions parks the issue instead of building.
  assert.match(workflow, /add-label "factory:needs-info"/);
});

test('the /fix command is authenticated, issue-keyed, and same-reservation only', () => {
  const command = read('.github/workflows/factory-fix-command.yml');
  const factory = read('.github/workflows/codex-factory.yml');
  const jobs = workflowJobs(command);

  assert.match(command, /on:\s+issue_comment:\s+types: \[created\]/);
  assert.match(command, /startsWith\(github\.event\.comment\.body, '\/fix'\)/);
  assert.match(command, /needs: resolve/);
  assert.match(
    command,
    /group: factory-fix-\$\{\{ github\.repository \}\}-\$\{\{ needs\.resolve\.outputs\.issue_number \}\}/,
  );
  assert.equal(jobs.get('resolve').permissions.contents, 'read');
  assert.equal(jobs.get('resolve').permissions.issues, 'read');
  assert.equal(jobs.get('resolve').permissions['pull-requests'], 'read');
  assert.deepEqual(jobs.get('execute').permissions, {
    contents: 'read',
    issues: 'read',
    'pull-requests': 'read',
  });
  assert.match(command, /permission-actions: write/);
  assert.match(command, /permission-issues: write/);
  assert.match(command, /permission-pull-requests: write/);
  assert.match(command, /codex-attestation-\$\{\{ needs\.resolve\.outputs\.source_run \}\}/);
  assert.match(command, /factory-fix-command\.mjs execute/);

  for (const input of [
    'repair_pr_number',
    'repair_comment_id',
    'repair_marker_comment_id',
    'repair_dispatch_token_sha256',
    'repair_command_sha256',
  ]) {
    assert.match(factory, new RegExp(`^      ${input}:$`, 'm'));
  }
  assert.match(factory, /Repair inputs must be supplied together/);
  assert.match(factory, /Repair dispatch must come from the Factory App/);
  assert.match(factory, /factory-fix-command\.mjs capture/);
  assert.match(factory, /\.factory\/repair\.json/);
  assert.match(factory, /Download historical approved source specification/);
  assert.match(
    factory,
    /codex-spec-\$\{\{ steps\.repair_source\.outputs\.run \}\}-\$\{\{ steps\.repair_source\.outputs\.attempt \}\}/,
  );
  assert.match(factory, /Reuse approved source specification/);
  assert.match(factory, /needs\.context\.outputs\.repair_requested != 'true'/);
  assert.match(factory, /needs\.context\.outputs\.repair_requested == 'true'/);
});

test('implementation prompt requires a real product diff including manifests', () => {
  const prompt = read('.github/codex/prompts/implement.md');

  assert.match(prompt, /workspace dependency, lockfile/);
  assert.match(prompt, /Leave a real git diff/);
  assert.match(prompt, /Product tests belong with the product code they cover/);
  assert.match(prompt, /scripts\/gate-manifest\.json/);
  assert.match(prompt, /verification-gates\.meta\.test\.ts/);
  assert.ok(read('tests/workspace/verification-gates.meta.test.ts').includes('loadGateManifest'));
  assert.match(prompt, /locked pair/);
  assert.match(prompt, /contracts:check/);
});

test('workflow-file policy rejection is terminally attested without workflows permission', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const generate = workflow.slice(
    workflow.indexOf('  generate:'),
    workflow.indexOf('  validate_0:'),
  );
  const terminal = workflow.slice(workflow.indexOf('  terminal:'));

  assert.match(generate, /reject-workflow-patch\.mjs/);
  assert.match(
    generate,
    /node "\$RUNNER_TEMP\/reject-workflow-patch\.mjs" \.factory\/change\.patch/,
  );
  assert.match(generate, /workflow_rejected=true/);
  assert.match(generate, /permissions:\s+contents: read\s+issues: read/);
  assert.doesNotMatch(generate, /^\s+workflows:/m);
  assert.doesNotMatch(generate, /issues: write/);
  assert.match(terminal, /needs\.generate\.outputs\.workflow_rejected.*= "true"/);
  assert.match(terminal, /conclusion=policy-rejected/);
  assert.match(terminal, /failed_gate=workflow-patch/);
  assert.match(terminal, /--add-label "factory:wait"/);
});

test('factory formats changed files and validates formatting before publication', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const validator = read('.factory-scripts/run-isolated-validation.sh');
  const prompt = read('.github/codex/prompts/implement.md');
  const generate = workflow.slice(
    workflow.indexOf('  generate:'),
    workflow.indexOf('  validate_0:'),
  );
  const preserve = generate.indexOf('Preserve trusted formatter from the immutable base');
  const implement = generate.indexOf('Implement with Codex');
  const format = generate.indexOf('Format changed files with the trusted base formatter');
  const patch = generate.indexOf('Create bounded patch');

  assert.ok(preserve >= 0);
  assert.ok(preserve < implement);
  assert.ok(implement < format);
  assert.ok(format < patch);
  assert.match(generate, /pnpm\/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4/);
  assert.match(generate, /cp -LR node_modules\/prettier "\$RUNNER_TEMP\/prettier"/);
  assert.match(generate, /cp \.prettierrc\.json "\$RUNNER_TEMP\/prettierrc\.json"/);
  assert.match(generate, /cp \.prettierignore "\$RUNNER_TEMP\/prettierignore"/);
  assert.match(generate, /trusted_ignore="\$GITHUB_WORKSPACE\/\.factory-prettierignore"/);
  assert.match(generate, /Candidate created reserved formatter control/);
  assert.match(generate, /cp "\$RUNNER_TEMP\/prettierignore" "\$trusted_ignore"/);
  assert.match(generate, /trap 'rm -f "\$trusted_ignore"' EXIT/);
  assert.match(generate, /git add -N \.\s+mapfile -d '' changed_files/);
  assert.match(generate, /git diff HEAD --name-only -z --diff-filter=ACMRT/);
  assert.match(generate, /if \[ -L "\$changed_file" \]/);
  assert.match(generate, /"\$RUNNER_TEMP\/prettier\/bin\/prettier\.cjs"/);
  assert.match(generate, /--config "\$RUNNER_TEMP\/prettierrc\.json"/);
  assert.match(generate, /--ignore-path "\$trusted_ignore"/);
  assert.match(generate, /--no-editorconfig/);
  assert.match(validator, /corepack pnpm run format:check/);
  assert.match(validator, /corepack pnpm run check:scope/);
  assert.match(validator, /corepack pnpm run check:roles/);
  assert.match(validator, /corepack pnpm run check:normative/);
  assert.match(validator, /corepack pnpm run check:antisuppression/);
  assert.match(prompt, /trusted base formatter/);
});

test('factory self-repair is statically bounded to two replacement generations', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const repairPrompt = read('.github/codex/prompts/repair.md');
  const stages = [
    '  validate_0:',
    '  repair_1:',
    '  validate_1:',
    '  repair_2:',
    '  validate_2:',
    '  select:',
    '  evaluate:',
  ].map((name) => workflow.indexOf(name));

  assert.ok(stages.every((position) => position >= 0));
  assert.deepEqual(
    stages,
    [...stages].sort((a, b) => a - b),
  );
  assert.equal((workflow.match(/^  repair_[12]:$/gm) ?? []).length, 2);
  assert.doesNotMatch(workflow, /^  repair_[3-9][0-9]*:$/m);
  assert.match(workflow, /needs\.validate_0\.outputs\.repairable == 'true'/);
  assert.match(workflow, /needs\.validate_1\.outputs\.repairable == 'true'/);
  assert.match(workflow, /needs\.validate_0\.outputs\.passed != 'true'/);
  assert.match(workflow, /needs\.validate_1\.outputs\.passed != 'true'/);
  assert.match(workflow, /needs\.validate_0\.outputs\.passed == 'true'/);
  assert.doesNotMatch(workflow, /needs\.validate_[01]\.result == 'failure'[\s\S]{0,100}repairable/);
  assert.match(workflow, /--generation=1[\s\S]+--prior="\$prior"/);
  assert.match(workflow, /--generation=2[\s\S]+--prior="\$prior"/);
  assert.match(repairPrompt, /untrusted diagnostic data/);
  assert.match(repairPrompt, /Do not edit `\.github\/workflows\/\*\*`/);
  assert.match(repairPrompt, /do not assume a bare `pnpm` executable/);
});

test('controlled dogfood fixtures recover once or exhaust without affecting issue events', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const prompt = read('.github/codex/prompts/repair.md');

  assert.match(workflow, /repair_fixture:[\s\S]+options: \[none, recover-once, exhaust\]/);
  assert.match(
    workflow,
    /github\.event_name == 'workflow_dispatch' &&\s+inputs\.repair_fixture != 'none'/,
  );
  assert.equal(
    (workflow.match(/Reapply controlled exhaustion fixture to generation [12]/g) ?? []).length,
    2,
  );
  assert.equal((workflow.match(/\/\* trusted-factory-repair-dogfood \*\//g) ?? []).length, 3);
  assert.match(workflow, /\/\* exhaustion-generation-1 \*\//);
  assert.match(workflow, /\/\* exhaustion-generation-2 \*\//);
  assert.match(prompt, /factory-repair-dogfood-fixture\.ts/);
  assert.match(prompt, /must be deleted/);
});

test('only the selected validated candidate reaches advisory and publish stages', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const evaluate = workflow.slice(workflow.indexOf('  evaluate:'), workflow.indexOf('  scenario:'));
  const publish = workflow.slice(workflow.indexOf('  publish:'), workflow.indexOf('  terminal:'));

  assert.match(workflow, /Select highest validated contiguous generation/);
  assert.match(workflow, /name: codex-selected-\$\{\{ github\.run_id \}\}/);
  assert.match(evaluate, /needs: \[context, spec, select\]/);
  assert.match(evaluate, /codex-selected-/);
  assert.doesNotMatch(evaluate, /codex-candidate-/);
  assert.match(publish, /needs: \[context, select, evaluate, scenario, scenario_test\]/);
  assert.match(publish, /codex-selected-/);
  assert.doesNotMatch(publish, /codex-candidate-/);
});

test('repair and validation jobs cannot mint publisher credentials', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const bounded = workflow.slice(
    workflow.indexOf('  validate_0:'),
    workflow.indexOf('  evaluate:'),
  );
  const publish = workflow.slice(workflow.indexOf('  publish:'), workflow.indexOf('  terminal:'));
  const terminal = workflow.slice(workflow.indexOf('  terminal:'));

  assert.doesNotMatch(bounded, /create-github-app-token|permission-contents: write/);
  assert.doesNotMatch(bounded, /^\s+issues: write$/m);
  assert.doesNotMatch(bounded, /^\s+workflows:/m);
  assert.match(publish, /create-github-app-token/);
  assert.doesNotMatch(terminal, /create-github-app-token|git switch|gh pr create|git push/);
  assert.match(terminal, /needs\.select\.result != 'success'/);
  assert.match(terminal, /needs\.select\.result == 'cancelled'/);
  assert.match(terminal, /needs\.generate\.result == 'failure'/);
  assert.match(terminal, /needs\.triage\.result == 'cancelled'/);
  assert.match(terminal, /needs\.publish\.result == 'failure'/);
  assert.match(terminal, /conclusion=policy-rejected/);
  assert.match(terminal, /needs\.scenario_test\.result == 'cancelled'/);
  assert.match(terminal, /branch_prefix="codex\/issue-\$\{ISSUE_NUMBER\}-\$\{GITHUB_RUN_ID\}-"/);
  assert.match(terminal, /needs\.generate\.outputs\.base_sha \|\| github\.sha/);
  assert.match(terminal, /name: codex-terminal-/);
  assert.match(terminal, /Unable to download \$name after three attempts/);
  assert.match(terminal, /steps\.terminal_report\.outcome == 'success'/);
  assert.match(terminal, /steps\.terminal_artifact\.outcome == 'success'/);
  assert.match(terminal, /--add-label "factory:wait"/);
});

test('factory job permissions are parsed and validation jobs are read-only', () => {
  const jobs = workflowJobs(read('.github/workflows/codex-factory.yml'));
  for (const id of ['validate_0', 'repair_1', 'validate_1', 'repair_2', 'validate_2', 'select']) {
    assert.deepEqual(jobs.get(id)?.permissions, { contents: 'read' }, id);
  }
  assert.deepEqual(jobs.get('generate')?.permissions, { contents: 'read', issues: 'read' });
  assert.deepEqual(jobs.get('terminal')?.permissions, {
    actions: 'read',
    contents: 'read',
    issues: 'write',
    'pull-requests': 'read',
  });
  assert.deepEqual(
    [...jobs]
      .filter(([, job]) => job.source.includes('actions/create-github-app-token'))
      .map(([id]) => id),
    ['publish'],
  );
  assert.doesNotMatch(read('.github/workflows/codex-factory.yml'), /^\s+workflows:/m);
});

test('Codex evaluation has a prompt and a bounded structured output', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const prompt = read('.github/codex/prompts/evaluate.md');
  const schema = JSON.parse(read('.github/codex/schemas/evaluation.schema.json'));

  assertTrustedModelControls(workflow, 'evaluate', 'evaluate', 'evaluation');
  assert.match(prompt, /This evaluation is advisory/);
  assert.match(prompt, /locked pair/);
  assert.match(prompt, /contracts:check/);
  assert.deepEqual(schema.properties.verdict.enum, ['pass', 'needs-human']);
  assert.equal(schema.properties.findings.maxItems, 5);
  assert.ok(schema.properties.findings.items.required.includes('path'));
  assert.deepEqual(schema.properties.findings.items.properties.path.type, ['string', 'null']);
  assert.ok(schema.required.includes('repair_resolutions'));
  assert.equal(schema.properties.repair_resolutions.maxItems, 5);
  assert.match(prompt, /every source finding ID/);
  assert.match(prompt, /A `pass` verdict requires no fresh findings/);
  assert.match(workflow, /Validate evaluation and bind repair finding closure/);
  assert.match(workflow, /validate-repair-evaluation\.mjs/);
  assert.match(workflow, /name: codex-evaluation-\$\{\{ github\.run_id \}\}/);
  assert.match(
    workflow,
    /evaluation_attempt: \$\{\{ steps\.evaluation_identity\.outputs\.attempt \}\}/,
  );
  assert.match(workflow, /evaluationAttempt: \(\$evaluation_attempt \| tonumber\)/);
  assert.equal(schema.additionalProperties, false);
});

test('only a needs-human verdict opens a draft pull request', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const publish = workflow.slice(workflow.indexOf('  publish:'), workflow.indexOf('  terminal:'));

  assert.match(publish, /if \[ "\$verdict" = "needs-human" \]; then\s+pr_args\+=\(--draft\)/);
  assert.doesNotMatch(
    publish,
    /if [^\n]*\$SCENARIO_MODE[^\n]*not-applicable[^\n]*; then\s+pr_args\+=\(--draft\)/,
  );
});

test('passing candidates publish and auto-merge with the factory GitHub App', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const validation = read('.github/workflows/pr-validation.yml');
  const publish = workflow.slice(workflow.indexOf('  publish:'), workflow.indexOf('  terminal:'));

  assert.match(
    publish,
    /actions\/create-github-app-token@fee1f7d63c2ff003460e3d139729b119787bc349 # v2/,
  );
  assert.match(publish, /dispatchToken:/);
  assert.match(publish, /app-id: \$\{\{ vars\.FACTORY_APP_ID \}\}/);
  assert.match(publish, /private-key: \$\{\{ secrets\.FACTORY_APP_PRIVATE_KEY \}\}/);
  assert.match(publish, /permission-contents: write/);
  assert.match(publish, /permission-issues: write/);
  assert.match(publish, /permission-pull-requests: write/);
  assert.match(publish, /token: \$\{\{ steps\.app_token\.outputs\.token \}\}/);
  assert.match(publish, /GH_TOKEN: \$\{\{ steps\.app_token\.outputs\.token \}\}/);
  assert.doesNotMatch(publish, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(
    publish,
    /\$\{FACTORY_APP_BOT_ID\}\+\$\{FACTORY_APP_SLUG\}\[bot\]@users\.noreply\.github\.com/,
  );
  assert.match(
    publish,
    /if \[ "\$verdict" = "pass" \]; then\s+gh pr merge "\$pr_url" --repo "\$REPO" --auto --merge/,
  );
  assert.match(publish, /app-id: \$\{\{ vars\.SCHEDULER_APP_ID \}\}/);
  assert.match(publish, /private-key: \$\{\{ secrets\.SCHEDULER_APP_PRIVATE_KEY \}\}/);
  assert.match(
    publish,
    /if: steps\.pull_request\.outputs\.verdict == 'pass'[\s\S]+-f event=APPROVE/,
  );
  assert.match(validation, /FACTORY_APP_BOT: \$\{\{ vars\.FACTORY_APP_SLUG \}\}\[bot\]/);
  assert.match(validation, /\[ "\$PR_AUTHOR" != "\$FACTORY_APP_BOT" \]/);
  assert.match(validation, /github\.event\.pull_request\.user\.login == format\(/);
});

test('factory completion is merge-commit-only', () => {
  const protections = read('.factory-scripts/sprint-dag/check-dispatch-protections.mjs');
  const scheduler = read('.factory-scripts/sprint-dag/scheduler.mjs');
  const workflow = read('.github/workflows/codex-factory.yml');

  assert.match(protections, /allow_merge_commit === true/);
  assert.match(protections, /allow_squash_merge === false/);
  assert.match(protections, /allow_rebase_merge === false/);
  assert.match(scheduler, /mergeParents\.length === 2/);
  assert.match(scheduler, /mergeParents\[1\] === evidence\.pr\.headSha/);
  assert.match(workflow, /gh pr merge "\$pr_url" --repo "\$REPO" --auto --merge/);
  assert.doesNotMatch(workflow, /--squash|--rebase|--admin|--bypass/);
});

test('behavioral scenarios use a strict prompt, schema, runner, and evidence gate', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const prompt = read('.github/codex/prompts/scenario.md');
  const schema = JSON.parse(read('.github/codex/schemas/scenario.schema.json'));
  const runner = read('.factory-scripts/run-scenario.mjs');

  assertTrustedModelControls(workflow, 'scenario', 'scenario', 'scenario');
  assert.match(workflow, /Run behavioral scenario against built application/);
  assert.match(workflow, /codex-scenario-evidence-/);
  assert.match(workflow, /mcr\.microsoft\.com\/playwright@sha256:/);
  assert.match(workflow, /SCENARIO_MODE: \$\{\{ needs\.scenario\.outputs\.mode \}\}/);
  assert.match(prompt, /separate trusted runner/);
  assert.match(prompt, /Use `assert-attached` for intentionally hidden controls/);
  assert.deepEqual(schema.properties.mode.enum, ['browser', 'not-applicable']);
  assert.equal(schema.properties.steps.maxItems, 12);
  for (const branch of schema.properties.steps.items.anyOf) {
    for (const property of Object.values(branch.properties)) {
      assert.ok(property.type, 'strict output schema properties require a type');
    }
  }
  assert.ok(
    schema.properties.steps.items.anyOf.some((branch) =>
      branch.properties.operation.enum?.includes('assert-attached'),
    ),
  );
  assert.match(runner, /SCENARIO_BASE_URL/);
});

test('candidate code cannot read or replace the scenario oracle and runner', () => {
  const workflow = read('.github/workflows/codex-factory.yml');
  const runner = read('.factory-scripts/run-scenario.mjs');
  const build = workflow.indexOf(
    'Build and start bounded scenario application before revealing acceptance checks',
  );
  const scenarioDownload = workflow.indexOf('Download immutable behavioral scenario after build');

  assert.ok(build > 0);
  assert.ok(scenarioDownload > build);
  assert.match(
    workflow,
    /--volume "\$RUNNER_TEMP\/run-scenario\.mjs:\/runner\/run-scenario\.mjs:ro"/,
  );
  assert.match(workflow, /--user pwuser/);
  assert.match(workflow, /--shm-size 1gb/);
  assert.match(workflow, /--tmpfs \/repo:rw,exec,nosuid,nodev,size=2g,uid=1000,gid=1000/);
  assert.match(workflow, /--user 1000:1000/);
  assert.match(runner, /context\.route\(['"]\*\*\/\*['"]/);
  assert.match(runner, /context\.routeWebSocket/);
  assert.doesNotMatch(workflow, /--volume "\$GITHUB_WORKSPACE\/\.factory:\/repo\/\.factory:rw"/);
});

test('artifact transfers use Node 24 action generations', () => {
  const workflow = read('.github/workflows/codex-factory.yml');

  assert.doesNotMatch(workflow, /actions\/(?:upload|download)-artifact@[^\s]+ # v5/);
  assert.match(workflow, /actions\/upload-artifact@[^\s]+ # v6/);
  assert.match(workflow, /actions\/download-artifact@[^\s]+ # v7/);
});

test('artifact consumers retain the producer attempt across failed-job reruns', () => {
  const workflow = read('.github/workflows/codex-factory.yml');

  assert.match(workflow, /issue_attempt: \$\{\{ steps\.artifact_identity\.outputs\.attempt \}\}/);
  assert.match(
    workflow,
    /candidate_attempt: \$\{\{ steps\.artifact_identity\.outputs\.attempt \}\}/,
  );
  assert.match(workflow, /needs\.context\.outputs\.issue_attempt/);
  assert.match(workflow, /needs\.generate\.outputs\.candidate_attempt/);
  assert.match(workflow, /report_attempt: \$\{\{ steps\.artifact_identity\.outputs\.attempt \}\}/);
  assert.match(workflow, /needs\.validate_0\.outputs\.report_attempt/);
  assert.match(
    workflow,
    /evaluation_attempt: \$\{\{ steps\.evaluation_identity\.outputs\.attempt \}\}/,
  );
  assert.match(
    workflow,
    /EVALUATION_ATTEMPT: \$\{\{ needs\.evaluate\.outputs\.evaluation_attempt \}\}/,
  );
  assert.match(workflow, /\.evaluationAttempt \/\/ empty/);
  assert.doesNotMatch(
    workflow,
    /codex-(?:issue|candidate|evaluation)-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/,
  );
});

test('a publish-job rerun reuses an existing pull request from that run', () => {
  const workflow = read('.github/workflows/codex-factory.yml');

  assert.match(workflow, /Find an existing pull request from this run/);
  assert.match(workflow, /if: steps\.existing_pr\.outputs\.url == ''/);
  assert.match(workflow, /EXISTING_PR_URL: \$\{\{ steps\.existing_pr\.outputs\.url \}\}/);
  assert.match(workflow, /pr_url="\$EXISTING_PR_URL"/);
  assert.match(workflow, /expected_digest=.*patchSha256/);
  assert.match(workflow, /actual_digest=.*sha256sum/);
  assert.match(workflow, /git rev-parse "\$head_sha\^"/);
  assert.match(workflow, /stale_url=\$url/);
  assert.match(workflow, /gh pr close "\$STALE_PR_URL"/);
});

test('PR validation prepares dependencies after applying candidate code', () => {
  const workflow = read('.github/workflows/pr-validation.yml');
  const apply = workflow.indexOf('Fetch and apply immutable pull request merge result');
  const dependencies = workflow.indexOf('Prepare audited candidate dependencies');
  const validation = workflow.indexOf('Validate factory candidate without network');

  assert.ok(apply >= 0);
  assert.ok(apply < dependencies);
  assert.ok(dependencies < validation);
  assert.match(workflow, /github\.event\.pull_request\.head\.sha/);
  assert.match(workflow, /refs\/pull\/\$\{PR_NUMBER\}\/merge/);
  assert.match(workflow, /test "\$merge_base" = "\$BASE_SHA"/);
  assert.match(workflow, /test "\$merge_head" = "\$HEAD_SHA"/);
});

test('candidate dependencies are installed after applying candidate manifests', () => {
  const factory = read('.github/workflows/codex-factory.yml');
  const pullRequest = read('.github/workflows/pr-validation.yml');

  assert.match(
    factory,
    /Verify and apply generation 0 candidate[\s\S]+Prepare audited candidate dependencies[\s\S]+prepare-candidate-dependencies\.sh[\s\S]+Run isolated validation without network/,
  );
  assert.match(
    factory,
    /path: \.factory\/candidate[\s\S]+Apply and recheck candidate[\s\S]+Prepare audited candidate dependencies[\s\S]+Build and start bounded scenario application/,
  );
  assert.match(
    pullRequest,
    /Fetch and apply immutable pull request merge result[\s\S]+Prepare audited candidate dependencies[\s\S]+Validate factory candidate without network/,
  );
  for (const workflow of [factory, pullRequest]) {
    assert.match(workflow, /prepare-candidate-dependencies\.sh/);
  }
  assert.match(pullRequest, /scripts\/factory\/prepare-candidate-dependencies\.sh/);
  assert.match(pullRequest, /\.factory-scripts\/prepare-candidate-dependencies\.sh/);
});

test('CI runs feature branches once through the pull request event', () => {
  const workflow = read('.github/workflows/ci.yml');

  assert.match(workflow, /push:\s+branches: \[main\]\s+pull_request:/);
});

test('required PR validation cannot skip non-factory pull requests', () => {
  const factory = read('.github/workflows/codex-factory.yml');
  const workflow = read('.github/workflows/pr-validation.yml');

  assert.match(workflow, /name: validate\s+if: github\.event_name == 'pull_request'/);
  assert.match(workflow, /Validate non-factory candidate in an isolated container/);
  assert.match(factory, /name: codex-attestation-\$\{\{ github\.run_id \}\}/);
  assert.match(factory, /WORKFLOW_SHA: \$\{\{ github\.workflow_sha \}\}/);
  assert.match(workflow, /Download immutable factory attestation/);
  assert.match(workflow, /\.path == "\.github\/workflows\/codex-factory\.yml"/);
  assert.match(workflow, /\.head_branch == \$branch/);
  assert.match(workflow, /\.workflow == \$workflow/);
  assert.match(workflow, /actions\/runs\/\$RUN_ID\/attempts\/\$RUN_ATTEMPT/);
  assert.match(workflow, /test "\$run_workflow_blob" = "\$current_workflow_blob"/);
  assert.match(workflow, /PR_AUTHOR.*github\.event\.pull_request\.user\.login/);
  assert.match(workflow, /AUTHOR_ASSOCIATION.*github\.event\.pull_request\.author_association/);
  assert.match(workflow, /OWNER\|MEMBER\|COLLABORATOR/);
  assert.match(workflow, /Bot-authored pull requests require factory attestation/);
  for (const candidateWorkflow of [factory, workflow]) {
    assert.match(candidateWorkflow, /run-isolated-validation\.sh/);
    assert.match(candidateWorkflow, /VALIDATION_IMAGE: node:22\.22\.0-bookworm-slim@sha256:/);
  }
  assert.doesNotMatch(factory, /codex-factory-attestation run=/);
});

test('closing a factory PR advances or releases its issue state', () => {
  const workflow = read('.github/workflows/pr-validation.yml');
  const jobs = workflowJobs(workflow);
  const close = workflow.slice(workflow.indexOf('  update_issue_state:'));

  assert.equal(jobs.get('validate').permissions['pull-requests'], 'read');
  assert.match(workflow, /pull_request_target:\s+branches: \[main\]\s+types: \[closed\]/);
  assert.match(close, /^  update_issue_state:$/m);
  assert.match(close, /github\.event_name == 'pull_request_target'/);
  assert.match(close, /permissions:\s+actions: read\s+contents: read\s+issues: write/);
  assert.match(close, /test "\$run_workflow_blob" = "\$current_workflow_blob"/);
  assert.match(close, /\(\(\.dispatchToken \/\/ ""\) == \$dispatch_token\)/);
  assert.match(close, /--add-label "factory:done"/);
  assert.match(close, /--add-label "factory:wait"/);
  assert.match(close, /Check for an authorized repair replacement/);
  assert.match(close, /factory-fix-command\.mjs close-check/);
  assert.match(close, /REPAIR_AUTHORIZED/);
  assert.match(close, /Authorized \/fix owns the replacement label transition/);
  assert.match(workflow, /Reject a superseded Factory source/);
  assert.match(workflow, /factory-fix-command\.mjs superseded-check/);
  assert.match(workflow, /Reject a reopened Factory pull request/);
  assert.match(workflow, /factory-fix-command\.mjs reopened-check/);
});
