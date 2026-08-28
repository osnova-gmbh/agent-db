import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectCompletionEvidence,
  dispatchMarker,
  parseFactoryBranch,
} from './collect-completion-evidence.mjs';

const token = 'dispatch-token';
const repository = 'owner/repo';
const head = 'b'.repeat(40);
const main = 'a'.repeat(40);
const merge = 'd'.repeat(40);
const workflowSha = 'c'.repeat(40);

test('parses only the expected issue-scoped factory branch', () => {
  assert.deepEqual(parseFactoryBranch('codex/issue-9-10-2', 9), { run: '10', attempt: '2' });
  assert.equal(parseFactoryBranch('codex/issue-8-10-2', 9), null);
  assert.equal(parseFactoryBranch('feature/9', 9), null);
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
  ]);
  const client = async (path) => {
    if (path.startsWith('/search/issues?'))
      return {
        items: [{ number: 9, body: dispatchMarker(token) }],
      };
    assert(responses.has(path), `unexpected API path: ${path}`);
    return responses.get(path);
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
    loadAttestation: async () => ({ issue: 9, run: '10', attempt: '2', head }),
    factoryAppSlug: 'factory',
    validationAppId: 7,
  });
  assert.equal(result.evidenceByTask.A.pr.merged, true);
  assert.equal(result.evidenceByTask.A.defaultBranchContainsMerge, true);
  assert.equal(result.evidenceByTask.A.validateCheck.workflowSha, workflowSha);
  assert.equal(result.trust.validationWorkflowSha, workflowSha);
});

test('records issue creation without treating it as completion', async () => {
  const client = async (path) => {
    if (path === `/repos/${repository}`) return { default_branch: 'main' };
    if (path === `/repos/${repository}/commits/main`) return { sha: main };
    if (path.includes('/contents/.github/workflows/pr-validation.yml')) return { sha: workflowSha };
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
    validationAppId: 7,
  });
  assert.deepEqual(result.evidenceByTask.A, {
    token,
    issue: { number: 9, token },
    adapterRun: { token },
    started: true,
  });
});
