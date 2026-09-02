import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  captureRepairContext,
  executeFix,
  GitHubApiError,
  isSupersededSource,
  resolveFixRequest,
} from './factory-fix-command.mjs';
import { createGitHubClient } from './factory-fix-github.mjs';
import {
  createRepairMarker,
  parseFactoryBranch,
  parseFixCommand,
  parseRepairMarker,
  repairFindingsFromPullRequest,
  sha256,
  validateRepairEvaluation,
} from './factory-fix-core.mjs';

const REPOSITORY = 'osnova-gmbh/agent-db';
const FACTORY_BOT = 'factory-workflows[bot]';
const TOKEN = 'reservation-token';
const ATTESTED_HEAD = 'a'.repeat(40);
const CURRENT_HEAD = 'b'.repeat(40);
const WORKFLOW_SHA = 'c'.repeat(40);

function fixture() {
  const issue = {
    number: 202,
    state: 'open',
    body: `work\n<!-- sprint-001-dispatch:${TOKEN} -->`,
    labels: [{ name: 'factory:pr-open' }],
  };
  const pull = {
    number: 204,
    state: 'open',
    draft: true,
    body: [
      '## Codex evaluation',
      '**Verdict:** `needs-human`',
      '',
      '### Findings',
      '- **warning:** use a real catalog (`scripts/verify.mjs`)',
      '',
      '## Validation',
    ].join('\n'),
    head: {
      ref: 'codex/issue-202-100-1',
      sha: CURRENT_HEAD,
      repo: { full_name: REPOSITORY },
    },
    user: { login: FACTORY_BOT },
  };
  const event = {
    action: 'created',
    issue: { number: issue.number },
    comment: {
      id: 77,
      body: '/fix\nkeep the catalog proof',
      user: { login: 'alice' },
    },
  };
  return { event, issue, pull };
}

async function stateFile() {
  const directory = await mkdtemp(join(tmpdir(), 'factory-fix-'));
  const path = join(directory, 'state.json');
  await writeFile(
    path,
    JSON.stringify({
      tasks: {
        'A-007': {
          status: 'in_progress',
          dispatchReservation: { token: TOKEN, taskId: 'A-007', status: 'reserved' },
        },
      },
    }),
  );
  return { directory, path };
}

async function attestationFile(evaluationAttempt = null) {
  const directory = await mkdtemp(join(tmpdir(), 'factory-attestation-'));
  const path = join(directory, 'attestation.json');
  await writeFile(
    path,
    JSON.stringify({
      issue: 202,
      run: '100',
      attempt: '1',
      head: ATTESTED_HEAD,
      workflow: WORKFLOW_SHA,
      dispatchToken: TOKEN,
      ...(evaluationAttempt === null ? {} : { evaluationAttempt }),
    }),
  );
  return { directory, path };
}

class MockClient {
  constructor({ dispatchError = null, pullCount = 1, draft = true } = {}) {
    const values = fixture();
    this.event = values.event;
    this.issue = values.issue;
    this.pull = { ...values.pull, draft };
    this.pulls = Array.from({ length: pullCount }, (_, index) => ({
      ...this.pull,
      number: this.pull.number + index,
      head: {
        ...this.pull.head,
        ref: `codex/issue-202-${100 + index}-1`,
      },
    }));
    this.comments = [
      {
        id: 77,
        body: this.event.comment.body,
        created_at: '2026-09-01T20:00:00Z',
        issue_url: `https://api.github.com/repos/${REPOSITORY}/issues/202`,
        user: { login: 'alice' },
      },
    ];
    this.dispatchError = dispatchError;
    this.dispatches = [];
    this.runs = [];
  }

  async paginate(path) {
    if (path.includes('/pulls?state=open'))
      return this.pulls.filter((pull) => pull.state === 'open');
    if (path.includes('/comments')) return this.comments;
    if (path.includes('/actions/workflows/codex-factory.yml/runs?')) return this.runs;
    throw new Error(`unexpected paginate ${path}`);
  }

  async request(method, path, body) {
    if (path.includes('/collaborators/')) return { permission: 'write' };
    if (path.startsWith('/search/issues?')) return { items: [this.issue] };
    if (path.endsWith('/issues/202') && method === 'GET') return this.issue;
    if (path.includes('/issues/comments/')) {
      const id = Number(path.split('/').at(-1));
      const comment = this.comments.find((candidate) => candidate.id === id);
      assert.ok(comment, `missing comment ${id}`);
      if (method === 'PATCH') {
        comment.body = body.body;
      }
      return comment;
    }
    if (path.endsWith('/issues/202/comments') && method === 'POST') {
      const comment = {
        id: 90,
        body: body.body,
        created_at: new Date().toISOString(),
        issue_url: `https://api.github.com/repos/${REPOSITORY}/issues/202`,
        user: { login: FACTORY_BOT },
      };
      this.comments.push(comment);
      return comment;
    }
    if (path.endsWith('/pulls/204') && method === 'GET') return this.pull;
    if (path.endsWith('/pulls/204') && method === 'PATCH') {
      this.pull.state = body.state;
      this.pulls[0].state = body.state;
      return this.pull;
    }
    if (path.includes('/actions/runs/100/attempts/1')) {
      return {
        id: 100,
        run_attempt: 1,
        path: '.github/workflows/codex-factory.yml',
        head_branch: 'main',
        head_sha: WORKFLOW_SHA,
      };
    }
    if (path.includes(`/compare/${ATTESTED_HEAD}...${CURRENT_HEAD}`)) {
      return { status: 'ahead', merge_base_commit: { sha: ATTESTED_HEAD } };
    }
    if (path.endsWith('/actions/workflows/codex-factory.yml/dispatches')) {
      if (this.dispatchError) throw this.dispatchError;
      this.dispatches.push(body);
      return null;
    }
    if (path.endsWith('/issues/202') && method === 'PATCH') {
      this.issue.labels = body.labels.map((name) => ({ name }));
      return this.issue;
    }
    throw new Error(`unexpected request ${method} ${path}`);
  }
}

async function withFiles(fn, { evaluationAttempt = null } = {}) {
  const state = await stateFile();
  const attestation = await attestationFile(evaluationAttempt);
  try {
    return await fn({ statePath: state.path, attestationPath: attestation.path });
  } finally {
    await Promise.all([
      rm(state.directory, { recursive: true, force: true }),
      rm(attestation.directory, { recursive: true, force: true }),
    ]);
  }
}

function options(client, paths) {
  return {
    client,
    event: client.event,
    repository: REPOSITORY,
    factoryBot: FACTORY_BOT,
    actor: 'alice',
    statePath: paths.statePath,
    defaultBranch: 'main',
    workflow: 'codex-factory.yml',
    attestationPath: paths.attestationPath,
  };
}

test('parses only bounded first-line /fix commands and Factory branches', () => {
  assert.deepEqual(parseFixCommand('/fix because\nkeep behavior'), {
    note: 'because\nkeep behavior',
  });
  assert.throws(() => parseFixCommand('/fixme'), /not a \/fix/);
  assert.deepEqual(parseFactoryBranch('codex/issue-202-100-1'), {
    issue: 202,
    run: '100',
    attempt: '1',
  });
});

test('treats GitHub 5xx responses as ambiguous', async () => {
  const client = createGitHubClient({
    token: 'test',
    fetchImpl: async () => new Response('unavailable', { status: 503 }),
  });
  await assert.rejects(
    client.request('POST', '/dispatch'),
    (error) => error instanceof GitHubApiError && error.definitive === false,
  );
});

test('encodes and validates exact repair markers', () => {
  const marker = {
    version: 1,
    repository: REPOSITORY,
    issue: 202,
    sourcePr: 204,
    commandComment: 77,
    sourceRun: '100',
    sourceAttempt: '1',
    sourceHead: CURRENT_HEAD,
    sourceBodyDigest: sha256(fixture().pull.body),
    evaluationAttempt: null,
    commandDigest: sha256('/fix'),
    dispatchTokenDigest: sha256(TOKEN),
    dispatchAttemptAt: '2026-09-01T20:00:00.000Z',
    state: 'authorized',
  };
  assert.deepEqual(parseRepairMarker(createRepairMarker(marker)), marker);
});

test('resolves /fix from the canonical issue or current Factory PR', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient();
    const issueResult = await resolveFixRequest({
      ...options(client, paths),
      requirePrOpen: true,
    });
    assert.equal(issueResult.issue.number, 202);
    client.event.issue = { number: 204, pull_request: { url: 'pr' } };
    const prResult = await resolveFixRequest({
      ...options(client, paths),
      requirePrOpen: true,
    });
    assert.equal(prResult.sourcePull.number, 204);

    const nonDraftClient = new MockClient({ draft: false });
    nonDraftClient.event.issue = { number: 204, pull_request: { url: 'pr' } };
    const nonDraftResult = await resolveFixRequest({
      ...options(nonDraftClient, paths),
      requirePrOpen: true,
    });
    assert.equal(nonDraftResult.sourcePull.number, 204);
    assert.equal(nonDraftResult.sourcePull.draft, false);
  });
});

test('rejects zero and duplicate Factory pull requests', async () => {
  await withFiles(async (paths) => {
    for (const [client, pattern] of [
      [new MockClient({ pullCount: 0 }), /exactly one/],
      [new MockClient({ pullCount: 2 }), /exactly one/],
    ]) {
      await assert.rejects(
        resolveFixRequest({ ...options(client, paths), requirePrOpen: true }),
        pattern,
      );
    }
  });
});

test('closes the source and dispatches one same-reservation repair', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient();
    const result = await executeFix(options(client, paths));
    assert.equal(result.action, 'dispatched');
    assert.equal(client.pull.state, 'closed');
    assert.equal(client.dispatches.length, 1);
    assert.equal(client.dispatches[0].inputs.issue_number, '202');
    assert.equal(client.dispatches[0].inputs.repair_pr_number, '204');
    assert.equal(client.dispatches[0].inputs.repair_dispatch_token_sha256, sha256(TOKEN));
    assert.ok(client.issue.labels.some(({ name }) => name === 'factory:ready'));
    assert.equal(
      await isSupersededSource({
        client,
        repository: REPOSITORY,
        factoryBot: FACTORY_BOT,
        issueNumber: 202,
        sourcePrNumber: 204,
        sourceRun: '100',
        sourceAttempt: '1',
      }),
      true,
    );
  });
});

test('repairs a non-draft Factory pull request after CI failure', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({ draft: false });
    const result = await executeFix(options(client, paths));
    assert.equal(result.action, 'dispatched');
    assert.equal(client.pull.state, 'closed');
    assert.equal(client.dispatches.length, 1);
    assert.equal(client.dispatches[0].inputs.repair_pr_number, '204');
  });
});

test('definite dispatch rejection reopens the draft and aborts the marker', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('rejected', { status: 422, definitive: true }),
    });
    await assert.rejects(executeFix(options(client, paths)), /rejected/);
    assert.equal(client.pull.state, 'open');
    const marker = parseRepairMarker(client.comments.find(({ id }) => id === 90).body);
    assert.equal(marker.state, 'aborted');
  });
});

test('ambiguous dispatch failure leaves the source quarantined and authorized', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('ambiguous'),
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    assert.equal(client.pull.state, 'closed');
    const marker = parseRepairMarker(client.comments.find(({ id }) => id === 90).body);
    assert.equal(marker.state, 'authorized');
  });
});

test('an ambiguous accepted dispatch reconciles without a duplicate', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('ambiguous'),
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    client.dispatchError = null;
    client.runs.push({
      display_title: 'Codex Factory issue #202 /fix marker 90',
      actor: { login: FACTORY_BOT },
      path: '.github/workflows/codex-factory.yml',
      head_branch: 'main',
      event: 'workflow_dispatch',
      created_at: new Date().toISOString(),
    });
    const result = await executeFix(options(client, paths));
    assert.equal(result.reason, 'repair dispatch reconciled');
    assert.equal(client.dispatches.length, 0);
  });
});

test('a recent ambiguous dispatch cannot be retried before reconciliation', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('ambiguous'),
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    client.dispatchError = null;
    await assert.rejects(executeFix(options(client, paths)), /pending reconciliation/);
    assert.equal(client.dispatches.length, 0);
  });
});

test('a human-spoofed run title is not accepted as reconciliation', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('ambiguous'),
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    client.dispatchError = null;
    client.runs.push({
      display_title: 'Codex Factory issue #202 /fix marker 90',
      actor: { login: 'alice' },
      path: '.github/workflows/codex-factory.yml',
      head_branch: 'main',
      event: 'workflow_dispatch',
      created_at: new Date().toISOString(),
    });
    await assert.rejects(executeFix(options(client, paths)), /pending reconciliation/);
  });
});

test('each ambiguous redispatch renews its reconciliation delay', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('ambiguous'),
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    const markerComment = client.comments.find(({ id }) => id === 90);
    const marker = parseRepairMarker(markerComment.body);
    const oldAttempt = new Date(Date.now() - 180_000).toISOString();
    markerComment.body = createRepairMarker({
      ...marker,
      dispatchAttemptAt: oldAttempt,
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    const renewed = parseRepairMarker(markerComment.body);
    assert.notEqual(renewed.dispatchAttemptAt, oldAttempt);
    client.dispatchError = null;
    await assert.rejects(executeFix(options(client, paths)), /pending reconciliation/);
  });
});

test('authorization freezes the quarantined source head and body', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient({
      dispatchError: new GitHubApiError('ambiguous'),
    });
    await assert.rejects(executeFix(options(client, paths)), /ambiguous/);
    client.dispatchError = null;
    client.pull.body = `${client.pull.body}\nchanged after authorization`;
    await assert.rejects(executeFix(options(client, paths)), /source body changed/);
    assert.equal(client.dispatches.length, 0);
  });
});

test('captures bounded repair findings and rejects silent repair passes', async () => {
  await withFiles(async (paths) => {
    const client = new MockClient();
    await executeFix(options(client, paths));
    const directory = await mkdtemp(join(tmpdir(), 'repair-context-'));
    const outputPath = join(directory, 'repair.json');
    try {
      const repair = await captureRepairContext({
        client,
        repository: REPOSITORY,
        factoryBot: FACTORY_BOT,
        defaultBranch: 'main',
        statePath: paths.statePath,
        sourcePrNumber: 204,
        commandCommentId: 77,
        markerCommentId: 90,
        issueNumber: 202,
        attestationPath: paths.attestationPath,
        evaluationPath: null,
        outputPath,
        expectedCommandDigest: sha256(client.event.comment.body),
        expectedTokenDigest: sha256(TOKEN),
      });
      assert.equal(repair.findings.length, 1);
      assert.equal(JSON.parse(await readFile(outputPath, 'utf8')).requested, true);
      const resolution = {
        finding_id: repair.findings[0].id,
        status: 'resolved',
        evidence: 'catalog test exercises the live behavior',
      };
      validateRepairEvaluation(repair, {
        verdict: 'pass',
        summary: 'fixed',
        findings: [],
        repair_resolutions: [resolution],
      });
      assert.throws(
        () =>
          validateRepairEvaluation(repair, {
            verdict: 'pass',
            summary: 'fixed',
            findings: [{ severity: 'note', message: 'new gap', path: null }],
            repair_resolutions: [resolution],
          }),
        /fresh findings/,
      );
      assert.throws(
        () =>
          validateRepairEvaluation(repair, {
            verdict: 'pass',
            summary: 'fixed',
            findings: [],
            repair_resolutions: [],
          }),
        /do not match/,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

test('requires and binds the recorded immutable evaluation attempt', async () => {
  await withFiles(
    async (paths) => {
      const client = new MockClient();
      await executeFix(options(client, paths));
      const directory = await mkdtemp(join(tmpdir(), 'repair-evaluation-'));
      const outputPath = join(directory, 'repair.json');
      const evaluationPath = join(directory, 'evaluation.json');
      const capture = {
        client,
        repository: REPOSITORY,
        factoryBot: FACTORY_BOT,
        defaultBranch: 'main',
        statePath: paths.statePath,
        sourcePrNumber: 204,
        commandCommentId: 77,
        markerCommentId: 90,
        issueNumber: 202,
        attestationPath: paths.attestationPath,
        outputPath,
        expectedCommandDigest: sha256(client.event.comment.body),
        expectedTokenDigest: sha256(TOKEN),
      };
      try {
        await assert.rejects(
          captureRepairContext({
            ...capture,
            evaluationPath,
          }),
          /ENOENT/,
        );
        await writeFile(
          evaluationPath,
          JSON.stringify({
            version: 1,
            repository: REPOSITORY,
            issue: 202,
            run: '100',
            attempt: '2',
            workflow: WORKFLOW_SHA,
            candidatePatchSha256: 'd'.repeat(64),
            evaluation: {
              verdict: 'needs-human',
              summary: 'catalog behavior is missing',
              findings: [{ severity: 'warning', message: 'use the catalog', path: null }],
              repair_resolutions: [],
            },
          }),
        );
        const repair = await captureRepairContext({
          ...capture,
          evaluationPath,
        });
        assert.equal(repair.source.evaluationSource, 'immutable-artifact');
        assert.equal(repair.source.attempt, '1');
        assert.equal(repair.source.evaluationAttempt, '2');
        assert.equal(repair.findings.length, 1);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
    { evaluationAttempt: 2 },
  );
});

test('canonicalizes a legacy summary or human note into a repair finding', () => {
  const fromSummary = repairFindingsFromPullRequest(
    '## Codex evaluation\n**Verdict:** `needs-human`\nMissing behavior\n\n## Validation',
  );
  assert.equal(fromSummary.length, 1);
  assert.match(fromSummary[0].message, /Missing behavior/);
  assert.equal(repairFindingsFromPullRequest('', 'manual constraint').length, 1);
});
