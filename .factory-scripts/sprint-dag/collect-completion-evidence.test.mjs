import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectCompletionEvidence,
  dispatchMarker,
  parseFactoryBranch,
} from './collect-completion-evidence.mjs';
import { createTerminalReport } from '../terminal-report.mjs';

const token = 'dispatch-token';
const repository = 'owner/repo';
const head = 'b'.repeat(40);
const main = 'a'.repeat(40);
const merge = 'd'.repeat(40);
const workflowSha = 'c'.repeat(40);
const factoryWorkflowSha = 'e'.repeat(40);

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
    loadAttestation: async () => ({
      issue: 9,
      run: '10',
      attempt: '2',
      base: main,
      head,
      workflow: main,
    }),
    factoryAppSlug: 'factory',
    validationAppId: 7,
  });
  assert.equal(result.evidenceByTask.A.pr.merged, true);
  assert.equal(result.evidenceByTask.A.defaultBranchContainsMerge, true);
  assert.equal(result.evidenceByTask.A.validateCheck.workflowSha, workflowSha);
  assert.deepEqual(result.evidenceByTask.A.pr.mergeParents, [main, head]);
  assert.equal(result.trust.validationWorkflowSha, workflowSha);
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
    validationAppId: 7,
  });
  assert.deepEqual(result.evidenceByTask.A, {
    token,
    issue: { number: 9, token },
    adapterRun: { token },
    started: true,
  });
});

test('verifies terminal pre-PR evidence against run, workflow, issue, and token', async () => {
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
  const result = await collectCompletionEvidence({
    repository,
    state: {
      tasks: {
        A: { status: 'in_progress', dispatchReservation: { token } },
      },
    },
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
    validationAppId: 7,
  });
  assert.equal(result.evidenceByTask.A.terminalFailure, true);
  assert.equal(result.evidenceByTask.A.terminalReport.dispatchToken, token);
  assert.equal(result.trust.factoryWorkflowSha, factoryWorkflowSha);
});
