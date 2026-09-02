import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OWNER,
  OWNED_PATHS,
  appSnapshot,
  mergeRequiredVariables,
  ownersForPath,
  parseCodeowners,
  repositoryMergePolicy,
  validateDispatchProtections,
} from './check-dispatch-protections.mjs';

const sha = 'a'.repeat(40);
function fixture() {
  const variables = {
    PR_VALIDATION_APP_ID: '15368',
    SCHEDULER_APP_ID: '101',
    SCHEDULER_APP_SLUG: 'scheduler',
    SCHEDULER_APP_BOT_ID: '1001',
    SCHEDULER_DRY_RUN: 'false',
    FACTORY_APP_ID: '202',
    FACTORY_APP_SLUG: 'factory',
    FACTORY_APP_BOT_ID: '2002',
  };
  const app = (kind) => {
    const scheduler = kind === 'scheduler';
    return {
      repository: 'o/r',
      installation: {
        app_id: Number(scheduler ? variables.SCHEDULER_APP_ID : variables.FACTORY_APP_ID),
        permissions: {
          metadata: 'read',
          contents: 'write',
          pull_requests: 'write',
          actions: 'write',
          ...(scheduler ? { administration: 'read' } : { issues: 'write', workflows: 'write' }),
        },
      },
      repositories: ['o/r'],
      bot: {
        login: `${scheduler ? variables.SCHEDULER_APP_SLUG : variables.FACTORY_APP_SLUG}[bot]`,
        id: Number(scheduler ? variables.SCHEDULER_APP_BOT_ID : variables.FACTORY_APP_BOT_ID),
      },
    };
  };
  return {
    repository: {
      default_branch: 'main',
      allow_merge_commit: true,
      allow_squash_merge: false,
      allow_rebase_merge: false,
    },
    protection: {
      required_pull_request_reviews: {
        required_approving_review_count: 1,
        require_code_owner_reviews: false,
        dismiss_stale_reviews: true,
      },
      required_status_checks: { checks: [{ context: 'validate', app_id: 15368 }], contexts: [] },
      allow_force_pushes: { enabled: false },
      allow_deletions: { enabled: false },
      required_linear_history: { enabled: false },
      restrictions: { apps: [] },
    },
    rulesets: [{ id: 1, name: 'main', enforcement: 'active', bypass_actors: [] }],
    variables,
    secretNames: ['SCHEDULER_APP_PRIVATE_KEY', 'FACTORY_APP_PRIVATE_KEY', 'OPENAI_API_KEY'],
    codeowners: [
      '/docs/normative/ @dhosno',
      '/docs/normative-manifest.json @dhosno',
      '/docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json @dhosno',
      '/docs/sprints/001-agent-db-canonical-implementation/state.json @dhosno',
      '/.github/workflows/ @dhosno',
      '/migrations/ @dhosno',
      '/contracts/ @dhosno',
      '/packages/*/contracts/ @dhosno',
      '/packages/*/src/generated/ @dhosno',
      '/packages/*/openapi/ @dhosno',
      '/packages/*/schemas/ @dhosno',
      '/.github/codex/schemas/ @dhosno',
      '/fixtures/ @dhosno',
      '/packages/*/fixtures/ @dhosno',
      '/.factory-scripts/fixtures/ @dhosno',
      '/.factory-scripts/sprint-dag/fixtures/ @dhosno',
    ].join('\n'),
    workflow: {
      id: 7,
      path: '.github/workflows/pr-validation.yml',
      state: 'active',
      sha: 'workflow-blob-sha',
    },
    validationRuns: [
      {
        id: 9,
        path: '.github/workflows/pr-validation.yml',
        status: 'completed',
        conclusion: 'success',
        head_sha: sha,
        workflow_sha: 'workflow-blob-sha',
        checks: [
          {
            name: 'validate',
            conclusion: 'success',
            app: { id: 15368 },
            details_url: 'https://github.test/o/r/actions/runs/9/job/1',
          },
        ],
      },
    ],
    apps: { scheduler: app('scheduler'), factory: app('factory') },
  };
}

test('fills required variables from the environment when the repo API omits org-level values', () => {
  const merged = mergeRequiredVariables(
    { SCHEDULER_APP_ID: '101' },
    { FACTORY_APP_ID: '202', SCHEDULER_DRY_RUN: 'false' },
  );
  assert.equal(merged.SCHEDULER_APP_ID, '101');
  assert.equal(merged.FACTORY_APP_ID, '202');
  assert.equal(merged.SCHEDULER_DRY_RUN, 'false');
});

test('reads actual GitHub App installation permissions', async () => {
  const installation = {
    app_id: 101,
    permissions: {
      metadata: 'read',
      contents: 'write',
      pull_requests: 'write',
      actions: 'write',
      administration: 'read',
    },
  };
  const responses = new Map([
    ['/installation/repositories?per_page=100', { repositories: [{ full_name: 'o/r' }] }],
    ['/users/scheduler%5Bbot%5D', { login: 'scheduler[bot]', id: 1001 }],
  ]);
  const paths = [];
  const result = await appSnapshot(
    async (path) => {
      assert.equal(path, '/repos/o/r/installation');
      return installation;
    },
    async (path) => {
      paths.push(path);
      assert.ok(responses.has(path), path);
      return responses.get(path);
    },
    'o/r',
    'scheduler',
  );

  assert.equal(result.installation, installation);
  assert.deepEqual(paths.sort(), [...responses.keys()].sort());
});

test('reads merge strategy through GraphQL with a read-only App token', async () => {
  const result = await repositoryMergePolicy(async (query, variables) => {
    assert.match(query, /mergeCommitAllowed/);
    assert.match(query, /squashMergeAllowed/);
    assert.match(query, /rebaseMergeAllowed/);
    assert.deepEqual(variables, { owner: 'o', name: 'r' });
    return {
      data: {
        repository: {
          mergeCommitAllowed: true,
          squashMergeAllowed: false,
          rebaseMergeAllowed: false,
        },
      },
    };
  }, 'o/r');

  assert.deepEqual(result, {
    allow_merge_commit: true,
    allow_squash_merge: false,
    allow_rebase_merge: false,
  });
});

test('fails closed when GraphQL cannot return repository merge policy', async () => {
  await assert.rejects(
    repositoryMergePolicy(async () => ({ data: { repository: null } }), 'o/r'),
    /merge policy is unavailable/,
  );
});

test('accepts a completely protected, source-pinned, separate-App configuration', () => {
  assert.equal(validateDispatchProtections(fixture()), true);
});

test('tolerates only legacy read-only Scheduler inspection grants', () => {
  const value = fixture();
  value.apps.scheduler.installation.permissions.checks = 'read';
  value.apps.scheduler.installation.permissions.actions_variables = 'read';
  assert.equal(validateDispatchProtections(value), true);
});

test('does not require a historical validation run before the first state PR', () => {
  const value = fixture();
  value.validationRuns = [];
  assert.equal(validateDispatchProtections(value), true);
});

test('accepts GitHub-mirrored contexts when the same checks are app-pinned', () => {
  const value = fixture();
  value.protection.required_status_checks.contexts = ['validate'];
  assert.equal(validateDispatchProtections(value), true);
});

test('CODEOWNERS parser applies anchored directory and wildcard ownership', () => {
  const entries = parseCodeowners(fixture().codeowners);
  for (const path of OWNED_PATHS) assert.ok(ownersForPath(entries, path).includes(OWNER), path);
  assert.deepEqual(ownersForPath(entries, 'README.md'), []);
});

const failures = [
  [
    'approval',
    (v) => (v.protection.required_pull_request_reviews.required_approving_review_count = 0),
  ],
  [
    'code owner',
    (v) => (v.protection.required_pull_request_reviews.require_code_owner_reviews = true),
  ],
  ['stale', (v) => (v.protection.required_pull_request_reviews.dismiss_stale_reviews = false)],
  ['force push', (v) => (v.protection.allow_force_pushes.enabled = true)],
  ['deletion', (v) => (v.protection.allow_deletions.enabled = true)],
  ['linear history', (v) => (v.protection.required_linear_history.enabled = true)],
  ['squash merge', (v) => (v.repository.allow_squash_merge = true)],
  ['rebase merge', (v) => (v.repository.allow_rebase_merge = true)],
  [
    'context-only',
    (v) => {
      v.protection.required_status_checks.checks = [];
      v.protection.required_status_checks.contexts = ['validate'];
    },
  ],
  ['variable', (v) => delete v.variables.SCHEDULER_APP_BOT_ID],
  ['secret', (v) => v.secretNames.splice(v.secretNames.indexOf('OPENAI_API_KEY'), 1)],
  [
    'ownership',
    (v) => (v.codeowners = v.codeowners.replace('/migrations/ @dhosno', '/migrations/ @someone')),
  ],
  ['bypass', (v) => v.rulesets[0].bypass_actors.push({ actor_type: 'Integration', actor_id: 101 })],
  ['workflow', (v) => (v.workflow.path = '.github/workflows/lookalike.yml')],
  ['Scheduler installation', (v) => (v.apps.scheduler.installation.app_id = 999)],
  [
    'Scheduler permission',
    (v) => (v.apps.scheduler.installation.permissions.administration = 'write'),
  ],
  [
    'forbidden Scheduler permission',
    (v) => (v.apps.scheduler.installation.permissions.checks = 'write'),
  ],
  [
    'writable Scheduler variables',
    (v) => (v.apps.scheduler.installation.permissions.actions_variables = 'write'),
  ],
  [
    'forbidden Factory permission',
    (v) => (v.apps.factory.installation.permissions.administration = 'read'),
  ],
  ['Factory permission', (v) => delete v.apps.factory.installation.permissions.issues],
  ['bot identity', (v) => (v.apps.factory.bot.login = 'scheduler[bot]')],
  ['cross-App ID', (v) => (v.variables.FACTORY_APP_ID = v.variables.SCHEDULER_APP_ID)],
  ['cross-App slug', (v) => (v.variables.FACTORY_APP_SLUG = v.variables.SCHEDULER_APP_SLUG)],
];
for (const [name, mutate] of failures)
  test(`fails closed on missing, mismatched, inaccessible, or ambiguous ${name}`, () => {
    const value = fixture();
    mutate(value);
    assert.throws(() => validateDispatchProtections(value));
  });
