import { createSign } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { OWNER as CONFIG_OWNER, PATHS, COMPILER } from './config.mjs';

export const OWNER = CONFIG_OWNER;
export const VALIDATION_WORKFLOW = '.github/workflows/pr-validation.yml';
export const OWNED_PATHS = [
  'docs/normative/example.md',
  COMPILER.authority,
  PATHS.manifest,
  PATHS.state,
  '.github/workflows/example.yml',
  'migrations/example.sql',
  'contracts/example.json',
  'packages/example/contracts/example.json',
  'packages/example/src/generated/example.ts',
  'packages/example/openapi/example.json',
  'packages/example/schemas/example.json',
  '.github/codex/schemas/example.json',
  'fixtures/example.json',
  'packages/example/fixtures/example.json',
  '.factory-scripts/fixtures/example.json',
  '.factory-scripts/sprint-dag/fixtures/example.json',
];

const requiredVariables = [
    'PR_VALIDATION_APP_ID',
    'SCHEDULER_APP_ID',
    'SCHEDULER_APP_SLUG',
    'SCHEDULER_APP_BOT_ID',
    'SCHEDULER_DRY_RUN',
    'FACTORY_APP_ID',
    'FACTORY_APP_SLUG',
    'FACTORY_APP_BOT_ID',
  ],
  requiredSecrets = ['SCHEDULER_APP_PRIVATE_KEY', 'FACTORY_APP_PRIVATE_KEY', 'OPENAI_API_KEY'];

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

function permissionAtLeast(value, expected) {
  const levels = { none: 0, read: 1, write: 2 };
  return (levels[value] ?? 0) >= levels[expected];
}

function patternMatches(pattern, path) {
  pattern = pattern.trim().replace(/^\//, '').replace(/\/$/, '/**');
  const expression = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${expression}$`).test(path);
}

export function parseCodeowners(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const fields = line.split(/\s+/);
      invariant(fields.length >= 2, `invalid CODEOWNERS line: ${line}`);
      return { pattern: fields[0], owners: fields.slice(1) };
    });
}

export function ownersForPath(entries, path) {
  let owners = [];
  for (const entry of entries) if (patternMatches(entry.pattern, path)) owners = entry.owners;
  return owners;
}

export function mergeRequiredVariables(apiVariables, env = process.env) {
  const variableMap = { ...apiVariables };
  for (const name of requiredVariables) {
    if (!variableMap[name] && env[name]) variableMap[name] = env[name];
  }
  return variableMap;
}

function validateApp(app, expected, variables) {
  const prefix = expected.toUpperCase(),
    id = String(variables[`${prefix}_APP_ID`]),
    slug = variables[`${prefix}_APP_SLUG`],
    botId = String(variables[`${prefix}_APP_BOT_ID`]);
  invariant(/^\d+$/.test(id) && /^\d+$/.test(botId) && slug, `${expected} App variables invalid`);
  invariant(
    String(app.installation?.app_id) === id,
    `${expected} App installation identity mismatch`,
  );
  invariant(
    app.repositories?.includes(app.repository),
    `${expected} App is not installed on repository`,
  );
  invariant(
    app.bot?.login === `${slug}[bot]` && String(app.bot?.id) === botId,
    `${expected} bot identity mismatch`,
  );
  const required =
    expected === 'scheduler'
      ? {
          metadata: 'read',
          contents: 'write',
          pull_requests: 'write',
          actions: 'write',
          administration: 'read',
        }
      : {
          metadata: 'read',
          contents: 'write',
          issues: 'write',
          pull_requests: 'write',
          actions: 'write',
        };
  for (const [name, level] of Object.entries(required))
    invariant(
      permissionAtLeast(app.installation?.permissions?.[name], level),
      `${expected} App lacks ${name} ${level}`,
    );
  const maximum = {
    ...required,
    ...(expected === 'scheduler'
      ? { checks: 'read', actions_variables: 'read' }
      : { workflows: 'write' }),
  };
  for (const [name, level] of Object.entries(app.installation?.permissions ?? {})) {
    if (!permissionAtLeast(level, 'read')) continue;
    invariant(
      Object.hasOwn(maximum, name) && permissionAtLeast(maximum[name], level),
      `${expected} App has forbidden ${name} ${level}`,
    );
  }
}

export function validateDispatchProtections(snapshot) {
  const repo = snapshot.repository;
  invariant(repo?.default_branch, 'default branch is unavailable');
  invariant(repo.allow_merge_commit === true, 'merge commits must remain available');
  invariant(repo.allow_squash_merge === false, 'squash merges must be disabled');
  invariant(repo.allow_rebase_merge === false, 'rebase merges must be disabled');
  const p = snapshot.protection;
  invariant(p, 'default branch protection is unavailable');
  const reviews = p.required_pull_request_reviews;
  invariant(reviews?.required_approving_review_count >= 1, 'one approving review is required');
  invariant(
    reviews.require_code_owner_reviews === false,
    'code-owner review must be disabled for separate-App approval',
  );
  invariant(reviews.dismiss_stale_reviews === true, 'stale approvals must be dismissed');
  invariant(p.allow_force_pushes?.enabled === false, 'force pushes must be blocked');
  invariant(p.allow_deletions?.enabled === false, 'branch deletion must be blocked');
  invariant(p.required_linear_history?.enabled !== true, 'linear history must not be required');
  const requiredChecks = p.required_status_checks?.checks ?? [];
  invariant(
    requiredChecks.some(
      (check) =>
        check.context === 'validate' &&
        String(check.app_id) === String(snapshot.variables.PR_VALIDATION_APP_ID),
    ),
    'source-pinned validate check is required',
  );
  // GitHub mirrors app-pinned checks into `contexts`. Reject a context that is
  // not also present as a source-pinned check record.
  for (const context of p.required_status_checks?.contexts ?? []) {
    invariant(
      requiredChecks.some((check) => check.context === context && check.app_id != null),
      `legacy context-only ${context} requirement is forbidden`,
    );
  }

  for (const name of requiredVariables)
    invariant(snapshot.variables[name], `repository variable ${name} is missing`);
  for (const name of requiredSecrets)
    invariant(snapshot.secretNames.includes(name), `repository secret ${name} is missing`);
  invariant(
    snapshot.variables.SCHEDULER_APP_ID !== snapshot.variables.FACTORY_APP_ID,
    'App IDs must be distinct',
  );
  invariant(
    snapshot.variables.SCHEDULER_APP_SLUG !== snapshot.variables.FACTORY_APP_SLUG,
    'App slugs must be distinct',
  );

  const entries = parseCodeowners(snapshot.codeowners);
  for (const path of OWNED_PATHS)
    invariant(
      ownersForPath(entries, path).includes(OWNER),
      `CODEOWNERS does not assign ${OWNER} to ${path}`,
    );

  const activeRules = snapshot.rulesets.filter((rule) => rule.enforcement === 'active');
  for (const rule of activeRules) {
    invariant(
      !rule.bypass_actors?.length,
      `active ruleset ${rule.name ?? rule.id} has bypass actors`,
    );
    invariant(
      !rule.rules?.some((item) => ['required_linear_history', 'merge_queue'].includes(item.type)),
      `active ruleset ${rule.name ?? rule.id} imposes a forbidden merge policy`,
    );
  }
  invariant(!p.restrictions?.apps?.length, 'branch protection grants an App direct-push access');

  invariant(snapshot.workflow?.path === VALIDATION_WORKFLOW, 'validation workflow path mismatch');
  invariant(snapshot.workflow?.state === 'active', 'validation workflow is not active');
  validateApp(snapshot.apps.scheduler, 'scheduler', snapshot.variables);
  validateApp(snapshot.apps.factory, 'factory', snapshot.variables);
  return true;
}

export function createGithubClient(token, repository, base = 'https://api.github.com') {
  invariant(token, 'GitHub token is missing');
  return async (path) => {
    const response = await fetch(`${base}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    invariant(response.ok, `GitHub API request failed (${response.status}) for ${path}`);
    return response.json();
  };
}

export function createGithubGraphqlClient(token, base = 'https://api.github.com/graphql') {
  invariant(token, 'GitHub token is missing');
  return async (query, variables) => {
    const response = await fetch(base, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ query, variables }),
    });
    invariant(response.ok, `GitHub GraphQL request failed (${response.status})`);
    const body = await response.json();
    invariant(!body.errors?.length, `GitHub GraphQL error: ${JSON.stringify(body.errors)}`);
    return body;
  };
}

export async function repositoryMergePolicy(graphqlClient, repository) {
  const [owner, name, ...extra] = String(repository).split('/');
  invariant(owner && name && extra.length === 0, 'repository must be owner/name');
  const response = await graphqlClient(
    `
      query ($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          mergeCommitAllowed
          squashMergeAllowed
          rebaseMergeAllowed
        }
      }
    `,
    { owner, name },
  );
  const policy = response.data?.repository;
  invariant(policy, 'repository merge policy is unavailable');
  return {
    allow_merge_commit: policy.mergeCommitAllowed,
    allow_squash_merge: policy.squashMergeAllowed,
    allow_rebase_merge: policy.rebaseMergeAllowed,
  };
}

export function createGithubAppClient(appId, privateKey, base = 'https://api.github.com') {
  invariant(/^[1-9][0-9]*$/.test(String(appId)), 'GitHub App ID is invalid');
  invariant(privateKey, 'GitHub App private key is missing');
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(appId) }),
  ).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  return createGithubClient(
    `${header}.${payload}.${signer.sign(privateKey, 'base64url')}`,
    undefined,
    base,
  );
}

export async function appSnapshot(appClient, accessClient, repository, slug) {
  const [installation, repositories, bot] = await Promise.all([
    appClient(`/repos/${repository}/installation`),
    accessClient('/installation/repositories?per_page=100'),
    accessClient(`/users/${encodeURIComponent(`${slug}[bot]`)}`),
  ]);
  return {
    installation,
    repositories: repositories.repositories.map((v) => v.full_name),
    bot,
    repository,
  };
}

export async function collectDispatchProtections({
  repository,
  adminClient,
  graphqlClient,
  schedulerClient,
  factoryClient,
  schedulerAppClient,
  factoryAppClient,
  secretPresence = {},
}) {
  invariant(/^[^/]+\/[^/]+$/.test(repository), 'REPO must be owner/name');
  const [repo, rulesets, codeowners] = await Promise.all([
    adminClient(`/repos/${repository}`),
    adminClient(`/repos/${repository}/rulesets?includes_parents=true`),
    adminClient(`/repos/${repository}/contents/.github/CODEOWNERS`),
  ]);
  const mergePolicy = await repositoryMergePolicy(graphqlClient, repository);
  const variableMap = mergeRequiredVariables({});
  const [protection, workflow, workflowContent, scheduler, factory] = await Promise.all([
    adminClient(
      `/repos/${repository}/branches/${encodeURIComponent(repo.default_branch)}/protection`,
    ),
    adminClient(
      `/repos/${repository}/actions/workflows/${encodeURIComponent(VALIDATION_WORKFLOW)}`,
    ),
    adminClient(
      `/repos/${repository}/contents/${VALIDATION_WORKFLOW}?ref=${encodeURIComponent(repo.default_branch)}`,
    ),
    appSnapshot(schedulerAppClient, schedulerClient, repository, variableMap.SCHEDULER_APP_SLUG),
    appSnapshot(factoryAppClient, factoryClient, repository, variableMap.FACTORY_APP_SLUG),
  ]);
  const secretNames = new Set(
    Object.entries(secretPresence)
      .filter(([, present]) => present)
      .map(([name]) => name),
  );
  return {
    repository: { ...repo, ...mergePolicy },
    protection,
    rulesets,
    variables: variableMap,
    secretNames: [...secretNames],
    codeowners: Buffer.from(codeowners.content, 'base64').toString('utf8'),
    workflow: { ...workflow, sha: workflowContent.sha },
    apps: { scheduler, factory },
  };
}

async function main() {
  try {
    const repository = process.env.REPO,
      adminClient = createGithubClient(process.env.GH_TOKEN, repository),
      graphqlClient = createGithubGraphqlClient(process.env.GH_TOKEN),
      schedulerClient = createGithubClient(process.env.SCHEDULER_TOKEN, repository),
      factoryClient = createGithubClient(process.env.FACTORY_TOKEN, repository),
      schedulerAppClient = createGithubAppClient(
        process.env.SCHEDULER_APP_ID,
        process.env.SCHEDULER_APP_PRIVATE_KEY,
      ),
      factoryAppClient = createGithubAppClient(
        process.env.FACTORY_APP_ID,
        process.env.FACTORY_APP_PRIVATE_KEY,
      );
    const snapshot = await collectDispatchProtections({
      repository,
      adminClient,
      graphqlClient,
      schedulerClient,
      factoryClient,
      schedulerAppClient,
      factoryAppClient,
      secretPresence: {
        SCHEDULER_APP_PRIVATE_KEY: process.env.SCHEDULER_APP_PRIVATE_KEY_PRESENT === 'true',
        FACTORY_APP_PRIVATE_KEY: process.env.FACTORY_APP_PRIVATE_KEY_PRESENT === 'true',
        OPENAI_API_KEY: process.env.OPENAI_API_KEY_PRESENT === 'true',
      },
    });
    validateDispatchProtections(snapshot);
    process.stdout.write('Dispatch protection preflight passed.\n');
  } catch (error) {
    process.stderr.write(`Dispatch protection preflight failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
