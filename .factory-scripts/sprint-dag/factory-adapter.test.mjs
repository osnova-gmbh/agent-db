import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  createDispatchMetadata,
  DispatchAdapter,
  dispatchMarker,
  findMarkedIssues,
  intentMarker,
  normalizeInputs,
  reconcileIssue,
  renderIssue,
  validateDispatchMetadata,
  validateReservation,
} from './factory-adapter.mjs';
import { canonicalJson, schedulerAttestation } from './scheduler.mjs';

const sha = '1'.repeat(40),
  base = '2'.repeat(40),
  digest = 'a'.repeat(64);

test('failed dispatch finalizer treats shell syntax as literal input data', () => {
  const workflow = readFileSync(
    new URL('../../.github/workflows/sprint-task-worker.yml', import.meta.url),
    'utf8',
  );
  const body = workflow.match(
    /      - name: Finalize failed-run metadata[\s\S]*?        run: \|\n([\s\S]*?)\n      - name:/,
  )?.[1];
  assert.ok(body, 'actual failure finalizer exists');
  const script = body.replace(/^          /gm, '');
  assert.ok(!script.includes('${{'), 'untrusted expressions never become shell source');
  const directory = mkdtempSync(join(tmpdir(), 'dispatch-literal-input-'));
  const marker = join(directory, 'executed-marker');
  const shell =
    process.platform === 'win32'
      ? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Git/bin/bash.exe')
      : 'bash';
  const payload = 'task\'; printf executed > "$MARKER_PATH"; # $(printf nested > "$MARKER_PATH")';
  const env = {
    PATH: process.env.PATH,
    SYSTEMROOT: process.env.SYSTEMROOT,
    RUNNER_TEMP: directory,
    MARKER_PATH: marker,
    DISPATCH_TASK_ID: payload,
    DISPATCH_TOKEN: payload,
    DISPATCH_EXPECTED_SHA: payload,
    DISPATCH_MANIFEST_DIGEST: payload,
    GITHUB_RUN_ID: '1',
    GITHUB_RUN_ATTEMPT: '1',
  };
  try {
    const result = spawnSync(
      shell,
      ['--noprofile', '--norc', '-c', 'jq() { printf "%s\\n" "$@"; };\n' + script],
      { env, encoding: 'utf8', timeout: 5000 },
    );
    assert.equal(result.status, 0, result.stderr || String(result.error ?? ''));
    assert.equal(existsSync(marker), false, 'input cannot execute shell commands');
    const captured = readFileSync(join(directory, 'dispatch-metadata.json'), 'utf8');
    assert.equal(
      captured.split(payload).length - 1,
      4,
      'all four values remain literal jq arguments',
    );
    const control = spawnSync(
      shell,
      ['--noprofile', '--norc', '-c', 'printf control > "$MARKER_PATH"'],
      { env, encoding: 'utf8', timeout: 5000 },
    );
    assert.equal(control.status, 0, control.stderr);
    assert.equal(existsSync(marker), true, 'owned marker detects actual shell execution');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
function fixture() {
  const task = {
    id: 'A',
    title: 'Do bounded work',
    phase: 'A',
    stage: 1,
    kind: 'implementation',
    profile: 'baseline',
    controlPlane: false,
    executionMode: 'agent',
    dispatchable: true,
    dependencies: [],
    requiredLeaves: [],
    resources: ['db'],
    migrationSlot: null,
    source: 'tasks/a.md',
  };
  const manifest = {
    canonicalAuthorityVersion: '1.1',
    canonicalAuthorityChecksum: digest,
    sourceDigest: digest,
    profiles: { baseline: { optional: false, selectable: true } },
    tasks: { A: task },
    edges: [],
  };
  const reservation = {
    token: 'token-A',
    taskId: 'A',
    taskPath: task.source,
    manifestDigest: digest,
    authorityVersion: '1.1',
    authorityChecksum: digest,
    stateProposalBaseSha: base,
    selectedProfile: 'baseline',
    heldResources: ['db'],
    status: 'reserved',
  };
  const state = {
    schemaVersion: 1,
    authority: { version: '1.1', checksum: digest },
    manifestDigest: digest,
    selectedProfiles: ['baseline'],
    baseCommit: base,
    updateCommit: sha,
    maxConcurrent: 1,
    dispatchEnabled: true,
    liveEnablement: null,
    tasks: { A: { status: 'dispatched', dispatchReservation: reservation } },
  };
  const manifestBytes = canonicalJson(manifest),
    stateBytes = canonicalJson(state);
  const attestation = schedulerAttestation(
    {
      repository: 'o/r',
      run: 9,
      attempt: 1,
      workflow: '3'.repeat(40),
      base,
      head: '4'.repeat(40),
      manifestDigest: digest,
    },
    'old\n',
    stateBytes,
  );
  return {
    inputs: {
      task_id: 'A',
      task_file: task.source,
      dispatch_token: 'token-A',
      manifest_digest: digest,
      expected_state_sha: sha,
    },
    manifest,
    state,
    manifestBytes,
    stateBytes,
    taskBytes: '# A\n\n## Acceptance criteria\n\n- Works',
    task,
    reservation,
    context: {
      actorPermission: 'write',
      defaultBranch: 'main',
      ref: 'refs/heads/main',
      workflowPath: '.github/workflows/sprint-task-worker.yml',
      headSha: sha,
      defaultBranchSha: sha,
    },
    scheduler: {
      merged: true,
      appAuthor: true,
      stateOnly: true,
      mergeCommitSha: sha,
      prHeadSha: attestation.head,
      attestation,
    },
  };
}

test('normalizes exactly five bounded inputs and rejects traversal', () => {
  assert.equal(normalizeInputs(fixture().inputs).task_id, 'A');
  assert.throws(() => normalizeInputs({ ...fixture().inputs, extra: 'x' }), /exactly five/);
  assert.throws(() => normalizeInputs({ ...fixture().inputs, task_file: '../a' }), /unsafe/);
});

test('validates the exact immutable, attested reservation and fails closed on mismatches', () => {
  assert.equal(validateReservation(fixture()).task.id, 'A');
  for (const mutate of [
    (v) => {
      v.context.actorPermission = 'read';
    },
    (v) => {
      v.context.defaultBranchSha = base;
    },
    (v) => {
      v.state.tasks.A.status = 'failed';
      v.stateBytes = canonicalJson(v.state);
    },
    (v) => {
      v.state.tasks.A.dispatchReservation.selectedProfile = 'other';
      v.stateBytes = canonicalJson(v.state);
    },
    (v) => {
      v.scheduler.merged = false;
    },
    (v) => {
      v.scheduler.attestation.stateAfter = digest;
    },
  ]) {
    const value = fixture();
    mutate(value);
    assert.throws(() => validateReservation(value));
  }
});

test('renders bounded canonical issue with dispatch and write-ahead markers', () => {
  const value = fixture();
  value.run = { id: 7, attempt: 2 };
  value.taskBytes = `---\nid: test\n---\n## Acceptance criteria\n${'x'.repeat(20_000)}`;
  const issue = renderIssue(value);
  assert.ok(issue.title.length <= 200 && issue.body.length <= 10_500);
  assert.match(issue.body, new RegExp(dispatchMarker('token-A')));
  assert.ok(issue.body.includes(intentMarker('token-A', 7, 2)));
  assert.deepEqual(issue.labels, ['factory:ready']);
});

test('marker reconciliation creates once, reuses evidence, and rejects duplicates or ambiguous intent', () => {
  const issue = { number: 1, state: 'OPEN', body: dispatchMarker('token-A'), labels: [] };
  assert.equal(reconcileIssue({ issues: [], token: 'token-A' }).action, 'create');
  assert.equal(reconcileIssue({ issues: [issue], token: 'token-A' }).action, 'dispatch');
  assert.equal(
    reconcileIssue({
      issues: [issue],
      token: 'token-A',
      evidence: {
        prs: [{ headRef: 'codex/issue-1-8-1', state: 'OPEN', merged: false }],
      },
    }).action,
    'reuse',
  );
  assert.equal(
    reconcileIssue({
      issues: [issue],
      token: 'token-A',
      evidence: {
        prs: [{ headRef: 'codex/issue-1-8-1', state: 'CLOSED', merged: true }],
      },
    }).action,
    'reuse',
  );
  assert.equal(
    reconcileIssue({
      issues: [{ ...issue, body: `${issue.body}\n${intentMarker('token-A', 1, 1)}` }],
      token: 'token-A',
      evidence: {
        prs: [{ headRef: 'codex/issue-1-8-1', state: 'CLOSED', merged: false }],
      },
    }).action,
    'dispatch',
  );
  assert.throws(
    () =>
      reconcileIssue({
        issues: [
          {
            ...issue,
            body: `${issue.body}\n${intentMarker('token-A', 1, 1)}\n${intentMarker(
              'token-A',
              2,
              1,
            )}`,
          },
        ],
        token: 'token-A',
        evidence: {
          prs: [{ headRef: 'codex/issue-1-8-1', state: 'CLOSED', merged: false }],
        },
      }),
    /cannot be disproved/,
  );
  assert.throws(
    () => reconcileIssue({ issues: [issue, { ...issue, number: 2 }], token: 'token-A' }),
    /multiple/,
  );
  assert.throws(
    () =>
      reconcileIssue({
        issues: [{ ...issue, body: `${issue.body}\n${intentMarker('token-A', 1, 1)}` }],
        token: 'token-A',
      }),
    /cannot be disproved/,
  );
  assert.equal(findMarkedIssues([issue], 'token-A').length, 1);
});

test('concurrent serialized retries create and dispatch only once', async () => {
  const issues = [],
    calls = [];
  const api = {
    async findIssues() {
      return [...issues];
    },
    async factoryEvidence() {
      return {};
    },
    async createIssue(rendered) {
      const issue = { number: 1, url: 'https://x/1', state: 'OPEN', ...rendered };
      issues.push(issue);
      return issue;
    },
    async addIntentMarker() {
      throw new Error('must not redispatch');
    },
    async dispatchWorkflow(v) {
      calls.push(v);
    },
  };
  const input = { ...fixture(), run: { id: 1, attempt: 1 }, defaultBranch: 'main' };
  const first = await new DispatchAdapter(api).dispatch(input);
  assert.equal(first.action, 'dispatched');
  await assert.rejects(new DispatchAdapter(api).dispatch(input), /cannot be disproved/);
  assert.equal(issues.length, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0].inputs), ['issue_number']);
});

test('dispatch metadata is versioned, bounded, and validates downstream identity', () => {
  const metadata = createDispatchMetadata({
    taskId: 'A',
    dispatchToken: 'token-A',
    issue: { number: 1, url: 'https://x/1' },
    adapter: { runId: 2, attempt: 1, url: 'https://x/run', actor: 'bot' },
    baseSha: sha,
    manifestDigest: digest,
    authority: { version: '1.1', checksum: digest },
    dispatch: { ref: 'main', requestedAt: '2026-01-01T00:00:00Z', requested: true },
    factory: { runId: 3, attempt: 1, url: 'https://x/factory' },
  });
  assert.equal(validateDispatchMetadata(metadata), metadata);
  assert.ok(Buffer.byteLength(canonicalJson(metadata)) < 16_384);
});

test('worker contract is thin, exact, serialized, and has no dry-run or copied factory', () => {
  const workflow = readFileSync(
    new URL('../../.github/workflows/sprint-task-worker.yml', import.meta.url),
    'utf8',
  );
  for (const input of [
    'task_id',
    'task_file',
    'dispatch_token',
    'manifest_digest',
    'expected_state_sha',
  ])
    assert.match(workflow, new RegExp(`^      ${input}:$`, 'm'));
  assert.match(workflow, /group: sprint-001-dispatch-\$\{\{ inputs\.dispatch_token \}\}/);
  assert.match(workflow, /cancel-in-progress: false/);
  for (const forbidden of [
    'workflow_call:',
    'dry_run:',
    'pnpm check',
    '  generate:',
    '  validate:',
    'gh pr create',
    'factory:done',
  ])
    assert.doesNotMatch(workflow, new RegExp(forbidden));
  assert.match(
    workflow,
    /name: Checkout current control plane[\s\S]+ref: \$\{\{ github\.sha \}\}[\s\S]+path: \.factory-control/,
  );
  assert.match(
    workflow,
    /node \.factory-control\/\.factory-scripts\/sprint-dag\/check-dispatch-protections\.mjs/,
  );
  assert.equal(
    (workflow.match(/FACTORY_CHECKOUT_ROOT: \$\{\{ github\.workspace \}\}/g) ?? []).length,
    2,
  );
  const adapter = readFileSync(new URL('./factory-adapter.mjs', import.meta.url), 'utf8');
  assert.match(adapter, /'search',[\s\S]+'prs',[\s\S]+'--head',[\s\S]+'--limit',[\s\S]+'100'/);
  assert.match(adapter, /matches\.length < 100/);
  assert.match(adapter, /state: \(\.state \| ascii_upcase\), merged: \(\.merged_at != null\)/);
  const scheduler = readFileSync(
    new URL('../../.github/workflows/sprint-001-scheduler.yml', import.meta.url),
    'utf8',
  );
  assert.match(scheduler, /actions\/workflows\/sprint-task-worker\.yml\/dispatches/);
  assert.doesNotMatch(scheduler, /actions\/workflows\/codex-factory\.yml\/dispatches/);
  assert.match(scheduler, /vars\.SCHEDULER_DRY_RUN != 'false'/);
  assert.match(scheduler, /name: Dispatch workers for durable reservations/);
  assert.match(scheduler, /steps\.transition\.outputs\.action == 'none'/);
  assert.match(scheduler, /search\/issues/);
  assert.match(scheduler, /"ref":"\$DEFAULT_BRANCH"/);
  assert.match(scheduler, /checks: read/);
  assert.match(scheduler, /CALLER_TOKEN: \$\{\{ github\.token \}\}/);
  assert.equal((scheduler.match(/GH_TOKEN="\$CALLER_TOKEN" gh api/g) ?? []).length, 3);
  assert.match(
    scheduler,
    /name: Mint Factory App inspection token[\s\S]+permission-pull-requests: write/,
  );
  assert.match(
    scheduler,
    /name: Collect trusted completion evidence[\s\S]+CHECKS_TOKEN: \$\{\{ github\.token \}\}/,
  );
  assert.doesNotMatch(scheduler, /^\s+enable:/m);
  assert.doesNotMatch(scheduler, /dispatchEnabled/);
  assert.doesNotMatch(scheduler, /--enable/);
});
