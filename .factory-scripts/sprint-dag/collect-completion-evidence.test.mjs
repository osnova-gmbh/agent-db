import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectCompletionEvidence,
  dispatchMarker,
  parseFactoryBranch,
  reopenedFactoryPull,
  repairSupersessions,
} from './collect-completion-evidence.mjs';
import { createRepairMarker, sha256 } from '../factory-fix-core.mjs';
import { createTerminalReport } from '../terminal-report.mjs';
import { createInitialState, reconcile } from './scheduler.mjs';

const token = 'dispatch-token';
const repository = 'owner/repo';
const head = 'b'.repeat(40);
const replacementHead = 'f'.repeat(40);
const main = 'a'.repeat(40);
const merge = 'd'.repeat(40);
const workflowSha = 'c'.repeat(40);
const factoryWorkflowSha = 'e'.repeat(40);

function schedulerFixture() {
  const task = (id) => ({
    id,
    phase: 'A',
    stage: 0,
    kind: 'implementation',
    profile: 'baseline',
    controlPlane: false,
    executionMode: 'agent',
    dispatchable: true,
    dependencies: [],
    requiredLeaves: [],
    resources: ['db'],
    migrationSlot: null,
    source: `${id}.md`,
  });
  return {
    canonicalAuthorityVersion: '1',
    canonicalAuthorityChecksum: 'f'.repeat(64),
    sourceDigest: 'd'.repeat(64),
    profiles: { baseline: { optional: false, selectable: true } },
    tasks: { A: task('A'), B: task('B') },
    edges: [],
  };
}

function activeState(manifest, status) {
  const state = createInitialState(manifest, main);
  state.tasks.A = {
    status,
    dispatchReservation: {
      token,
      taskId: 'A',
      taskPath: 'A.md',
      manifestDigest: state.manifestDigest,
      authorityVersion: state.authority.version,
      authorityChecksum: state.authority.checksum,
      stateProposalBaseSha: main,
      selectedProfile: 'baseline',
      heldResources: ['db'],
      status: 'reserved',
    },
  };
  return state;
}

test('parses only the expected issue-scoped factory branch', () => {
  assert.deepEqual(parseFactoryBranch('codex/issue-9-10-2', 9), { run: '10', attempt: '2' });
  assert.equal(parseFactoryBranch('codex/issue-8-10-2', 9), null);
  assert.equal(parseFactoryBranch('feature/9', 9), null);
});

test('collects only Factory-App-authored active repair supersessions', async () => {
  const body = createRepairMarker({
    version: 1,
    repository,
    issue: 9,
    sourcePr: 12,
    commandComment: 77,
    sourceRun: '10',
    sourceAttempt: '2',
    sourceHead: head,
    sourceBodyDigest: sha256('body'),
    evaluationAttempt: null,
    commandDigest: sha256('/fix'),
    dispatchTokenDigest: sha256(token),
    dispatchAttemptAt: '2026-09-01T20:00:00.000Z',
    state: 'dispatched',
  });
  const client = async (path) => {
    assert.match(path, /issues\/9\/comments/);
    return [
      { user: { login: 'factory[bot]' }, body },
      { user: { login: 'mallory' }, body: body.replace('dispatched', 'authorized') },
    ];
  };
  assert.deepEqual([...(await repairSupersessions(client, repository, 9, 'factory'))], ['12:10:2']);
});

test('treats the immutable reopened timeline event as permanent exclusion', async () => {
  const client = async (path) => {
    assert.match(path, /issues\/12\/timeline/);
    return [{ event: 'closed' }, { event: 'reopened' }];
  };
  assert.equal(await reopenedFactoryPull(client, repository, 12), true);
});

test('collects the complete trusted chain for a merged factory pull request', async () => {
  const responses = new Map([
    [`/repos/${repository}`, { default_branch: 'main' }],
    [`/repos/${repository}/commits/main`, { sha: main }],
    [
      `/repos/${repository}/contents/.github/workflows/pr-validation.yml?ref=main`,
      { sha: workflowSha },
    ],
    [
      `/repos/${repository}/contents/.github/workflows/codex-factory.yml?ref=main`,
      { sha: factoryWorkflowSha },
    ],
    [
      `/repos/${repository}/contents/.github/workflows/codex-factory.yml?ref=${main}`,
      { sha: factoryWorkflowSha },
    ],
    [
      `/repos/${repository}/pulls/12`,
      {
        number: 12,
        state: 'closed',
        merged_at: '2026-01-01T00:00:00Z',
        merge_commit_sha: merge,
        html_url: 'https://github.com/owner/repo/pull/12',
        user: { login: 'factory[bot]' },
        head: { ref: 'codex/issue-9-10-2', sha: head, repo: { full_name: repository } },
      },
    ],
    [
      `/repos/${repository}/commits/${head}/check-runs?per_page=100`,
      {
        check_runs: [
          {
            name: 'validate',
            conclusion: 'success',
            app: { id: 7 },
            details_url: `https://github.com/${repository}/actions/runs/20/job/30`,
          },
        ],
      },
    ],
    [
      `/repos/${repository}/actions/runs/20`,
      { path: '.github/workflows/pr-validation.yml', head_sha: head },
    ],
    [
      `/repos/${repository}/contents/.github/workflows/pr-validation.yml?ref=${head}`,
      { sha: workflowSha },
    ],
    [`/repos/${repository}/compare/${merge}...${main}`, { status: 'ahead' }],
    [`/repos/${repository}/commits/${merge}`, { parents: [{ sha: main }, { sha: head }] }],
  ]);
  const client = async (path) => {
    if (path.startsWith('/search/issues?'))
      return {
        items: [{ number: 9, body: dispatchMarker(token) }],
      };
    assert(!path.includes('/check-runs?'), 'checks endpoint must use the dedicated client');
    assert(responses.has(path), `unexpected API path: ${path}`);
    return responses.get(path);
  };
  const checksClient = async (path) => {
    assert.match(path, /\/check-runs\?per_page=100$/);
    return responses.get(path);
  };
  const result = await collectCompletionEvidence({
    repository,
    state: {
      tasks: {
        A: { status: 'failed', dispatchReservation: { token } },
      },
    },
    client,
    checksClient,
    graphql: async () => ({
      data: {
        repository: {
          issue: { closedByPullRequestsReferences: { nodes: [{ number: 12 }] } },
        },
      },
    }),
    loadAttestation: async () => ({
      issue: 9,
      run: '10',
      attempt: '2',
      base: main,
      head,
      workflow: main,
      dispatchToken: token,
    }),
    factoryAppSlug: 'factory',
    repairSupersessionsLoader: async () => new Set(),
    reopenedPullLoader: async () => false,
    validationAppId: 7,
  });
  assert.equal(result.evidenceByTask.A.pr.merged, true);
  assert.equal(result.evidenceByTask.A.defaultBranchContainsMerge, true);
  assert.equal(result.evidenceByTask.A.validateCheck.workflowSha, workflowSha);
  assert.deepEqual(result.evidenceByTask.A.pr.mergeParents, [main, head]);
  assert.equal(result.trust.validationWorkflowSha, workflowSha);

  const superseded = await collectCompletionEvidence({
    repository,
    state: {
      tasks: {
        A: { status: 'failed', dispatchReservation: { token } },
      },
    },
    client,
    checksClient,
    graphql: async () => ({
      data: {
        repository: {
          issue: { closedByPullRequestsReferences: { nodes: [{ number: 12 }] } },
        },
      },
    }),
    loadAttestation: async () => {
      throw new Error('superseded attestation must not be loaded');
    },
    factoryAppSlug: 'factory',
    repairSupersessionsLoader: async () => new Set(),
    reopenedPullLoader: async () => true,
    validationAppId: 7,
  });
  assert.equal(superseded.evidenceByTask.A.pr, undefined);
});

test('records issue creation without treating it as completion', async () => {
  const client = async (path) => {
    if (path === `/repos/${repository}`) return { default_branch: 'main' };
    if (path === `/repos/${repository}/commits/main`) return { sha: main };
    if (path.includes('/contents/.github/workflows/pr-validation.yml')) return { sha: workflowSha };
    if (path.includes('/contents/.github/workflows/codex-factory.yml'))
      return { sha: factoryWorkflowSha };
    if (path.startsWith('/search/issues?'))
      return { items: [{ number: 9, body: dispatchMarker(token) }] };
    throw new Error(`unexpected API path: ${path}`);
  };
  const result = await collectCompletionEvidence({
    repository,
    state: {
      tasks: {
        A: { status: 'dispatched', dispatchReservation: { token } },
      },
    },
    client,
    graphql: async () => ({
      data: {
        repository: { issue: { closedByPullRequestsReferences: { nodes: [] } } },
      },
    }),
    loadAttestation: async () => {
      throw new Error('should not load');
    },
    factoryAppSlug: 'factory',
    repairSupersessionsLoader: async () => new Set(),
    reopenedPullLoader: async () => false,
    validationAppId: 7,
  });
  assert.deepEqual(result.evidenceByTask.A, {
    token,
    issue: { number: 9, token },
    adapterRun: { token },
    started: true,
  });
});

test('ignores a superseded factory pull request from an earlier run attempt', async () => {
  const client = async (path) => {
    if (path === `/repos/${repository}`) return { default_branch: 'main' };
    if (path === `/repos/${repository}/commits/main`) return { sha: main };
    if (path.includes('/contents/.github/workflows/pr-validation.yml')) return { sha: workflowSha };
    if (path.includes('/contents/.github/workflows/codex-factory.yml'))
      return { sha: factoryWorkflowSha };
    if (path.startsWith('/search/issues?'))
      return { items: [{ number: 9, body: dispatchMarker(token) }] };
    if (path === `/repos/${repository}/pulls/12`)
      return {
        number: 12,
        state: 'closed',
        merged_at: null,
        user: { login: 'factory[bot]' },
        head: { ref: 'codex/issue-9-10-2', sha: head, repo: { full_name: repository } },
      };
    if (path === `/repos/${repository}/actions/runs/10`) return { run_attempt: 3 };
    throw new Error(`unexpected API path: ${path}`);
  };
  const result = await collectCompletionEvidence({
    repository,
    state: {
      tasks: {
        A: { status: 'dispatched', dispatchReservation: { token } },
      },
    },
    client,
    graphql: async () => ({
      data: {
        repository: {
          issue: { closedByPullRequestsReferences: { nodes: [{ number: 12 }] } },
        },
      },
    }),
    loadAttestation: async () => ({
      issue: 9,
      run: '10',
      attempt: '2',
      base: main,
      head,
      workflow: main,
      dispatchToken: token,
    }),
    factoryAppSlug: 'factory',
    repairSupersessionsLoader: async () => new Set(),
    reopenedPullLoader: async () => false,
    validationAppId: 7,
  });
  assert.equal(result.evidenceByTask.A.pr, undefined);
  assert.equal(result.evidenceByTask.A.token, token);

  const replacement = await collectCompletionEvidence({
    repository,
    state: {
      tasks: {
        A: { status: 'dispatched', dispatchReservation: { token } },
      },
    },
    client: async (path) => {
      if (path === `/repos/${repository}/pulls/13`)
        return {
          number: 13,
          state: 'open',
          merged_at: null,
          user: { login: 'factory[bot]' },
          head: {
            ref: 'codex/issue-9-10-3',
            sha: replacementHead,
            repo: { full_name: repository },
          },
        };
      return client(path);
    },
    graphql: async () => ({
      data: {
        repository: {
          issue: {
            closedByPullRequestsReferences: {
              nodes: [{ number: 12 }, { number: 13 }],
            },
          },
        },
      },
    }),
    loadAttestation: async (_run, attempt) => ({
      issue: 9,
      run: '10',
      attempt,
      base: main,
      head: attempt === '2' ? head : replacementHead,
      workflow: main,
      dispatchToken: token,
    }),
    factoryAppSlug: 'factory',
    repairSupersessionsLoader: async () => new Set(),
    reopenedPullLoader: async () => false,
    validationAppId: 7,
  });
  assert.equal(replacement.evidenceByTask.A.pr.open, true);
  assert.equal(replacement.evidenceByTask.A.branch, 'codex/issue-9-10-3');
});

test('verifies terminal pre-PR evidence against run, workflow, issue, and token', async () => {
  const manifest = schedulerFixture();
  const responses = new Map([
    [`/repos/${repository}`, { default_branch: 'main' }],
    [`/repos/${repository}/commits/main`, { sha: main }],
    [
      `/repos/${repository}/contents/.github/workflows/pr-validation.yml?ref=main`,
      { sha: workflowSha },
    ],
    [
      `/repos/${repository}/contents/.github/workflows/codex-factory.yml?ref=main`,
      { sha: factoryWorkflowSha },
    ],
    [
      `/repos/${repository}/actions/artifacts?per_page=100&page=1`,
      {
        artifacts: [
          {
            name: 'codex-terminal-100-1',
            expired: false,
            workflow_run: { id: 100 },
          },
          {
            name: 'codex-terminal-101-2',
            expired: false,
            workflow_run: { id: 101 },
          },
        ],
      },
    ],
    [
      `/repos/${repository}/actions/runs/100/attempts/1`,
      {
        path: '.github/workflows/codex-factory.yml',
        conclusion: null,
        run_attempt: 1,
        head_sha: head,
        head_branch: 'main',
      },
    ],
    [
      `/repos/${repository}/actions/runs/101/attempts/2`,
      {
        path: '.github/workflows/codex-factory.yml',
        conclusion: 'failure',
        run_attempt: 2,
        head_sha: head,
        head_branch: 'main',
      },
    ],
    [
      `/repos/${repository}/contents/.github/workflows/codex-factory.yml?ref=${head}`,
      { sha: factoryWorkflowSha },
    ],
  ]);
  const client = async (path) => {
    if (path.startsWith('/search/issues?'))
      return { items: [{ number: 9, body: dispatchMarker(token) }] };
    assert(responses.has(path), `unexpected API path: ${path}`);
    return responses.get(path);
  };
  for (const status of ['dispatched', 'in_progress', 'failed']) {
    const before = activeState(manifest, status);
    const result = await collectCompletionEvidence({
      repository,
      state: before,
      client,
      graphql: async () => ({
        data: {
          repository: { issue: { closedByPullRequestsReferences: { nodes: [] } } },
        },
      }),
      loadAttestation: async () => {
        throw new Error('should not load merge attestation');
      },
      loadTerminalAttestation: async (run, attempt) =>
        createTerminalReport({
          repository,
          issueNumber: 9,
          dispatchToken: token,
          factoryRun: run,
          factoryAttempt: Number(attempt),
          factoryWorkflowSha,
          candidateBaseSha: head,
          conclusion: 'infrastructure',
          failedGate: 'runner',
          reports: [],
          createdAt: '2026-01-01T00:00:00.000Z',
        }),
      factoryAppSlug: 'factory',
      repairSupersessionsLoader: async () => new Set(),
      reopenedPullLoader: async () => false,
      validationAppId: 7,
    });
    assert.equal(result.evidenceByTask.A.terminalFailure, true);
    assert.equal(result.evidenceByTask.A.terminalReport.dispatchToken, token);
    assert.equal(result.trust.factoryWorkflowSha, factoryWorkflowSha);
    const reconciled = reconcile(before, result.evidenceByTask, result.trust);
    assert.equal(reconciled.state.tasks.A.status, status);
    assert.deepEqual(reconciled.transitions, []);
  }
});
