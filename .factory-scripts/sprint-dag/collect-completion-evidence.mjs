#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJson } from './scheduler.mjs';
import { PATHS, ROOT_DIR } from './config.mjs';
import { FACTORY_WORKFLOW_PATH, validateTerminalReport } from '../terminal-report.mjs';
import { parseRepairMarker } from '../factory-fix-core.mjs';

const COLLECT = new Set(['dispatched', 'in_progress', 'failed']);
const VALIDATION_WORKFLOW = '.github/workflows/pr-validation.yml';
const TERMINAL_ARTIFACT = /^codex-terminal-([1-9][0-9]*)-([1-9][0-9]*)$/;

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export const dispatchMarker = (token) => `<!-- sprint-001-dispatch:${token} -->`;

export async function repairSupersessions(
  client,
  repository,
  issueNumber,
  factoryAppSlug,
  maxPages = 10,
) {
  const keys = new Set();
  for (let page = 1; page <= maxPages; page += 1) {
    const comments = await client(
      `/repos/${repository}/issues/${issueNumber}/comments?per_page=100&page=${page}`,
    );
    for (const comment of comments) {
      if (comment.user?.login !== `${factoryAppSlug}[bot]`) continue;
      try {
        const marker = parseRepairMarker(comment.body);
        if (
          marker?.repository === repository &&
          marker.issue === issueNumber &&
          (marker.state === 'authorized' || marker.state === 'dispatched')
        ) {
          keys.add(`${marker.sourcePr}:${marker.sourceRun}:${marker.sourceAttempt}`);
        }
      } catch {
        // Invalid lookalike comments are not trusted supersession evidence.
      }
    }
    if (comments.length < 100) break;
    invariant(page < maxPages, 'Factory issue comments exceed supersession scan bound');
  }
  return keys;
}

export async function reopenedFactoryPull(client, repository, pullNumber, maxPages = 10) {
  for (let page = 1; page <= maxPages; page += 1) {
    const events = await client(
      `/repos/${repository}/issues/${pullNumber}/timeline?per_page=100&page=${page}`,
    );
    if (events.some((event) => event.event === 'reopened')) return true;
    if (events.length < 100) return false;
    invariant(page < maxPages, 'Factory pull request timeline exceeds scan bound');
  }
  return false;
}

export function parseFactoryBranch(branch, issueNumber) {
  const match = String(branch).match(
    new RegExp(`^codex/issue-${issueNumber}-([1-9][0-9]*)-([1-9][0-9]*)$`),
  );
  return match ? { run: match[1], attempt: match[2] } : null;
}

async function validationEvidence(client, checksClient, repository, headSha, validationAppId) {
  const checks = await checksClient(
    `/repos/${repository}/commits/${headSha}/check-runs?per_page=100`,
  );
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

export async function terminalArtifacts(client, repository, maxPages = 10) {
  const artifacts = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const response = await client(
      `/repos/${repository}/actions/artifacts?per_page=100&page=${page}`,
    );
    const current = response.artifacts ?? [];
    artifacts.push(
      ...current.filter(
        (artifact) => !artifact.expired && TERMINAL_ARTIFACT.test(String(artifact.name)),
      ),
    );
    if (current.length < 100) break;
  }
  return artifacts;
}

async function terminalFailureEvidence({
  client,
  repository,
  issue,
  token,
  artifacts,
  loadTerminalAttestation,
  defaultBranch,
  expectedFactoryWorkflowSha,
}) {
  for (const artifact of artifacts) {
    const identity = String(artifact.name).match(TERMINAL_ARTIFACT);
    if (!identity) continue;
    let report;
    try {
      report = await loadTerminalAttestation(identity[1], identity[2]);
      validateTerminalReport(report);
    } catch {
      continue;
    }
    if (report.issueNumber !== issue.number || report.dispatchToken !== token) continue;
    const run = await client(
      `/repos/${repository}/actions/runs/${identity[1]}/attempts/${identity[2]}`,
    );
    if (
      String(artifact.workflow_run?.id) !== identity[1] ||
      run.path !== FACTORY_WORKFLOW_PATH ||
      !['failure', 'cancelled'].includes(run.conclusion) ||
      Number(run.run_attempt) !== Number(identity[2]) ||
      run.head_branch !== defaultBranch ||
      report.repository !== repository ||
      report.factoryRun !== identity[1] ||
      report.factoryAttempt !== Number(identity[2]) ||
      report.candidateBaseSha !== run.head_sha
    ) {
      continue;
    }
    const workflow = await client(
      `/repos/${repository}/contents/${FACTORY_WORKFLOW_PATH}?ref=${run.head_sha}`,
    );
    if (report.factoryWorkflowSha !== workflow.sha || workflow.sha !== expectedFactoryWorkflowSha)
      continue;
    return {
      terminalFailure: true,
      factoryRun: identity[1],
      factoryAttempt: Number(identity[2]),
      terminalReport: report,
      terminalVerification: {
        runPath: run.path,
        runConclusion: run.conclusion,
        runHeadSha: run.head_sha,
        workflowSha: workflow.sha,
      },
    };
  }
  return null;
}

export async function collectCompletionEvidence({
  repository,
  state,
  client,
  checksClient = client,
  graphql,
  loadAttestation,
  loadTerminalAttestation,
  factoryAppSlug,
  validationAppId,
  repairSupersessionsLoader = repairSupersessions,
  reopenedPullLoader = reopenedFactoryPull,
}) {
  const [owner, name] = repository.split('/');
  invariant(owner && name, 'repository must be owner/name');
  const repositoryInfo = await client(`/repos/${repository}`);
  const [defaultCommit, currentValidationWorkflow, currentFactoryWorkflow, terminal] =
    await Promise.all([
      client(`/repos/${repository}/commits/${repositoryInfo.default_branch}`),
      client(
        `/repos/${repository}/contents/${VALIDATION_WORKFLOW}?ref=${repositoryInfo.default_branch}`,
      ),
      client(
        `/repos/${repository}/contents/${FACTORY_WORKFLOW_PATH}?ref=${repositoryInfo.default_branch}`,
      ),
      loadTerminalAttestation ? terminalArtifacts(client, repository) : Promise.resolve([]),
    ]);
  const evidenceByTask = {};

  for (const [taskId, record] of Object.entries(state.tasks ?? {})) {
    if (!COLLECT.has(record.status)) continue;
    const token = record.dispatchReservation?.token;
    if (record.status === 'failed' && !token) continue;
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
    const superseded = await repairSupersessionsLoader(
      client,
      repository,
      issue.number,
      factoryAppSlug,
    );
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
    const candidatePulls = pulls.filter(
      (pull) =>
        parseFactoryBranch(pull.head?.ref, issue.number) &&
        pull.user?.login === `${factoryAppSlug}[bot]` &&
        pull.head?.repo?.full_name === repository,
    );
    const matching = [];
    for (const pull of candidatePulls) {
      const identity = parseFactoryBranch(pull.head.ref, issue.number);
      if (superseded.has(`${pull.number}:${identity.run}:${identity.attempt}`)) continue;
      if (await reopenedPullLoader(client, repository, pull.number)) continue;
      let factoryAttestation;
      try {
        factoryAttestation = await loadAttestation(identity.run, identity.attempt);
      } catch {
        continue;
      }
      if (
        Number(factoryAttestation.issue) !== issue.number ||
        String(factoryAttestation.run) !== identity.run ||
        Number(factoryAttestation.attempt) !== Number(identity.attempt) ||
        factoryAttestation.head !== pull.head.sha ||
        factoryAttestation.dispatchToken !== token
      ) {
        continue;
      }
      let currentAttempt = true;
      if (!pull.merged_at) {
        const run = await client(`/repos/${repository}/actions/runs/${identity.run}`);
        currentAttempt = Number(run.run_attempt) === Number(identity.attempt);
        if (pull.state === 'closed' && !currentAttempt) continue;
      }
      matching.push({ pull, identity, factoryAttestation, currentAttempt });
    }
    matching.sort(
      (a, b) =>
        Number(a.identity.run) - Number(b.identity.run) ||
        Number(a.identity.attempt) - Number(b.identity.attempt),
    );

    const base = {
      token,
      issue: { number: issue.number, token },
      adapterRun: { token },
      started: true,
    };
    if (matching.length === 0) {
      const failure = loadTerminalAttestation
        ? await terminalFailureEvidence({
            client,
            repository,
            issue,
            token,
            artifacts: terminal,
            loadTerminalAttestation,
            defaultBranch: repositoryInfo.default_branch,
            expectedFactoryWorkflowSha: currentFactoryWorkflow.sha,
          })
        : null;
      evidenceByTask[taskId] = failure ? { ...base, ...failure } : base;
      continue;
    }
    const { pull, identity, factoryAttestation, currentAttempt } = matching.at(-1);
    if (!pull.merged_at) {
      evidenceByTask[taskId] = {
        ...base,
        factoryRun: identity.run,
        factoryAttempt: Number(identity.attempt),
        branch: pull.head.ref,
        factoryAttestation,
        pr: {
          open: pull.state === 'open',
          closed: pull.state === 'closed',
          merged: false,
          sameRepository: pull.head.repo?.full_name === repository,
          author: pull.user?.login,
          headSha: pull.head.sha,
          currentAttempt,
        },
      };
      continue;
    }

    const [validateCheck, defaultBranchComparison, mergeCommit] = await Promise.all([
      validationEvidence(client, checksClient, repository, pull.head.sha, validationAppId),
      pull.merge_commit_sha
        ? client(`/repos/${repository}/compare/${pull.merge_commit_sha}...${defaultCommit.sha}`)
        : Promise.resolve(null),
      pull.merge_commit_sha
        ? client(`/repos/${repository}/commits/${pull.merge_commit_sha}`)
        : Promise.resolve(null),
    ]);
    const attestedFactoryWorkflow = await client(
      `/repos/${repository}/contents/${FACTORY_WORKFLOW_PATH}?ref=${factoryAttestation.workflow}`,
    );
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
        mergeParents: (mergeCommit?.parents ?? []).map((parent) => parent.sha),
        number: pull.number,
        url: pull.html_url,
      },
      mergedDefaultBranchSha: defaultCommit.sha,
      defaultBranchContainsMerge: ['ahead', 'identical'].includes(defaultBranchComparison?.status),
      factoryAttestation,
      factoryWorkflowSha: attestedFactoryWorkflow.sha,
      validateCheck,
    };
  }

  return {
    evidenceByTask,
    trust: {
      factoryAppSlug,
      validationAppId: Number(validationAppId),
      validationWorkflowSha: currentValidationWorkflow.sha,
      factoryWorkflowSha: currentFactoryWorkflow.sha,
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

export function createTerminalAttestationLoader(token, repository) {
  return async (run, attempt) => {
    const directory = await mkdtemp(join(tmpdir(), 'factory-terminal-'));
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
          `codex-terminal-${run}-${attempt}`,
          '--dir',
          directory,
        ],
        {
          env: { ...process.env, GH_TOKEN: token },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      return JSON.parse(await readFile(join(directory, 'terminal-report.json'), 'utf8'));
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
  const checksToken = process.env.CHECKS_TOKEN ?? token;
  const factoryAppSlug = process.env.FACTORY_APP_SLUG;
  const validationAppId = process.env.PR_VALIDATION_APP_ID;
  invariant(repository && factoryAppSlug && validationAppId, 'completion trust is incomplete');
  const state = JSON.parse(await readFile(resolve(ROOT_DIR, PATHS.state), 'utf8'));
  const result = await collectCompletionEvidence({
    repository,
    state,
    client: createGithubClient(token),
    checksClient: createGithubClient(checksToken),
    graphql: createGraphqlClient(token),
    loadAttestation: createAttestationLoader(token, repository),
    loadTerminalAttestation: createTerminalAttestationLoader(token, repository),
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
