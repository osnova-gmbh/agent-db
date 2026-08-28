#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJson } from './scheduler.mjs';
import { PATHS, ROOT_DIR } from './config.mjs';

const ACTIVE = new Set(['dispatched', 'in_progress']);
const VALIDATION_WORKFLOW = '.github/workflows/pr-validation.yml';

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export const dispatchMarker = (token) => `<!-- sprint-001-dispatch:${token} -->`;

export function parseFactoryBranch(branch, issueNumber) {
  const match = String(branch).match(
    new RegExp(`^codex/issue-${issueNumber}-([1-9][0-9]*)-([1-9][0-9]*)$`),
  );
  return match ? { run: match[1], attempt: match[2] } : null;
}

async function validationEvidence(client, repository, headSha, validationAppId) {
  const checks = await client(`/repos/${repository}/commits/${headSha}/check-runs?per_page=100`);
  for (const check of checks.check_runs ?? []) {
    if (
      check.name !== 'validate' ||
      check.conclusion !== 'success' ||
      String(check.app?.id) !== String(validationAppId)
    )
      continue;
    const runId = check.details_url?.match(/\/actions\/runs\/([1-9][0-9]*)\//)?.[1];
    if (!runId) continue;
    const run = await client(`/repos/${repository}/actions/runs/${runId}`);
    if (run.path !== VALIDATION_WORKFLOW || run.head_sha !== headSha) continue;
    const workflow = await client(
      `/repos/${repository}/contents/${VALIDATION_WORKFLOW}?ref=${run.head_sha}`,
    );
    return {
      conclusion: check.conclusion,
      appId: Number(check.app.id),
      workflowPath: run.path,
      workflowSha: workflow.sha,
    };
  }
  return null;
}

export async function collectCompletionEvidence({
  repository,
  state,
  client,
  graphql,
  loadAttestation,
  factoryAppSlug,
  validationAppId,
}) {
  const [owner, name] = repository.split('/');
  invariant(owner && name, 'repository must be owner/name');
  const repositoryInfo = await client(`/repos/${repository}`);
  const [defaultCommit, currentValidationWorkflow] = await Promise.all([
    client(`/repos/${repository}/commits/${repositoryInfo.default_branch}`),
    client(
      `/repos/${repository}/contents/${VALIDATION_WORKFLOW}?ref=${repositoryInfo.default_branch}`,
    ),
  ]);
  const evidenceByTask = {};

  for (const [taskId, record] of Object.entries(state.tasks ?? {})) {
    if (!ACTIVE.has(record.status)) continue;
    const token = record.dispatchReservation?.token;
    invariant(token, `${taskId} active without a dispatch token`);
    const marker = dispatchMarker(token);
    const query = encodeURIComponent(`repo:${repository} is:issue "${marker}"`);
    const search = await client(`/search/issues?q=${query}&per_page=10`);
    const issues = (search.items ?? []).filter(
      (issue) => !issue.pull_request && String(issue.body ?? '').includes(marker),
    );
    if (issues.length === 0) continue;
    invariant(issues.length === 1, `${taskId} has multiple dispatch issues`);
    const issue = issues[0];
    const references = await graphql(
      `
        query ($owner: String!, $name: String!, $number: Int!) {
          repository(owner: $owner, name: $name) {
            issue(number: $number) {
              closedByPullRequestsReferences(first: 20) {
                nodes {
                  number
                }
              }
            }
          }
        }
      `,
      { owner, name, number: issue.number },
    );
    const prNumbers =
      references.data?.repository?.issue?.closedByPullRequestsReferences?.nodes?.map(
        (node) => node.number,
      ) ?? [];
    const pulls = await Promise.all(
      prNumbers.map((number) => client(`/repos/${repository}/pulls/${number}`)),
    );
    const matching = pulls.filter((pull) => parseFactoryBranch(pull.head?.ref, issue.number));
    invariant(matching.length <= 1, `${taskId} has multiple factory pull requests`);

    const base = {
      token,
      issue: { number: issue.number, token },
      adapterRun: { token },
      started: true,
    };
    if (matching.length === 0) {
      evidenceByTask[taskId] = base;
      continue;
    }
    const pull = matching[0];
    if (!pull.merged_at) {
      evidenceByTask[taskId] = {
        ...base,
        pr: { open: pull.state === 'open', closed: pull.state === 'closed', merged: false },
      };
      continue;
    }

    const identity = parseFactoryBranch(pull.head.ref, issue.number);
    const [factoryAttestation, validateCheck, defaultBranchComparison] = await Promise.all([
      loadAttestation(identity.run, identity.attempt),
      validationEvidence(client, repository, pull.head.sha, validationAppId),
      pull.merge_commit_sha
        ? client(`/repos/${repository}/compare/${pull.merge_commit_sha}...${defaultCommit.sha}`)
        : Promise.resolve(null),
    ]);
    invariant(validateCheck, `${taskId} merged pull request lacks trusted validation`);
    evidenceByTask[taskId] = {
      ...base,
      factoryRun: identity.run,
      factoryAttempt: Number(identity.attempt),
      branch: pull.head.ref,
      pr: {
        merged: true,
        sameRepository: pull.head.repo?.full_name === repository,
        author: pull.user?.login,
        headSha: pull.head.sha,
        mergeCommitSha: pull.merge_commit_sha,
        number: pull.number,
        url: pull.html_url,
      },
      mergedDefaultBranchSha: defaultCommit.sha,
      defaultBranchContainsMerge: ['ahead', 'identical'].includes(defaultBranchComparison?.status),
      factoryAttestation,
      validateCheck,
    };
  }

  return {
    evidenceByTask,
    trust: {
      factoryAppSlug,
      validationAppId: Number(validationAppId),
      validationWorkflowSha: currentValidationWorkflow.sha,
    },
  };
}

export function createGithubClient(token, base = 'https://api.github.com') {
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

export function createGraphqlClient(token, base = 'https://api.github.com/graphql') {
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

export function createAttestationLoader(token, repository) {
  return async (run, attempt) => {
    const directory = await mkdtemp(join(tmpdir(), 'factory-attestation-'));
    try {
      execFileSync(
        'gh',
        [
          'run',
          'download',
          String(run),
          '--repo',
          repository,
          '--name',
          `codex-attestation-${run}-${attempt}`,
          '--dir',
          directory,
        ],
        {
          env: { ...process.env, GH_TOKEN: token },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      return JSON.parse(await readFile(join(directory, 'attestation.json'), 'utf8'));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
}

function opt(name) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

async function main() {
  const repository = process.env.REPO ?? process.env.GITHUB_REPOSITORY;
  const token = process.env.FACTORY_TOKEN ?? process.env.GH_TOKEN;
  const factoryAppSlug = process.env.FACTORY_APP_SLUG;
  const validationAppId = process.env.PR_VALIDATION_APP_ID;
  invariant(repository && factoryAppSlug && validationAppId, 'completion trust is incomplete');
  const state = JSON.parse(await readFile(resolve(ROOT_DIR, PATHS.state), 'utf8'));
  const result = await collectCompletionEvidence({
    repository,
    state,
    client: createGithubClient(token),
    graphql: createGraphqlClient(token),
    loadAttestation: createAttestationLoader(token, repository),
    factoryAppSlug,
    validationAppId,
  });
  const output = canonicalJson(result);
  const outputPath = opt('out');
  if (outputPath) await writeFile(resolve(outputPath), output);
  else process.stdout.write(output);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.stack);
    process.exitCode = 1;
  });
