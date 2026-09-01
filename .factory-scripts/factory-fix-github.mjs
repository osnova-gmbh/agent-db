import { readFile } from 'node:fs/promises';
import {
  extractDispatchToken,
  parseFactoryBranch,
  parseRepairMarker,
  validateActiveReservation,
  validateHistoricalSource,
} from './factory-fix-core.mjs';

export class GitHubApiError extends Error {
  constructor(message, { status = null, definitive = false } = {}) {
    super(message);
    this.status = status;
    this.definitive = definitive;
  }
}

export function createGitHubClient({
  token,
  baseUrl = 'https://api.github.com',
  fetchImpl = fetch,
}) {
  if (!token) throw new Error('GITHUB_TOKEN is required');
  async function request(method, path, body) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new GitHubApiError(`GitHub request outcome is ambiguous: ${error.message}`);
    }
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 1_000);
      const definitive =
        response.status >= 400 &&
        response.status < 500 &&
        ![408, 409, 425, 429].includes(response.status);
      throw new GitHubApiError(
        `GitHub API ${method} ${path} failed (${response.status}): ${detail}`,
        { status: response.status, definitive },
      );
    }
    if (response.status === 204) return null;
    return response.json();
  }
  async function paginate(path) {
    const separator = path.includes('?') ? '&' : '?';
    const values = [];
    for (let page = 1; page <= 10; page += 1) {
      const batch = await request('GET', `${path}${separator}per_page=100&page=${page}`);
      values.push(...batch);
      if (batch.length < 100) return values;
    }
    throw new Error(`GitHub pagination exceeds 1000 records: ${path}`);
  }
  return { paginate, request };
}

export function invariant(value, message) {
  if (!value) throw new Error(message);
}

export function labels(issue) {
  return (issue.labels ?? []).map((label) => (typeof label === 'string' ? label : label.name));
}

export async function actorPermission(client, repository, actor) {
  const permissionClient = client.permissionClient ?? client;
  const result = await permissionClient.request(
    'GET',
    `/repos/${repository}/collaborators/${encodeURIComponent(actor)}/permission`,
  );
  invariant(['admin', 'maintain', 'write'].includes(result.permission), 'actor lacks write access');
  return result.permission;
}

export async function canonicalIssueForToken(client, repository, issue, dispatchToken) {
  const marker = `<!-- sprint-001-dispatch:${dispatchToken} -->`;
  const query = encodeURIComponent(`repo:${repository} is:issue "${marker}"`);
  const result = await client.request('GET', `/search/issues?q=${query}&per_page=100`);
  const exact = result.items.filter((candidate) => {
    if (candidate.pull_request) return false;
    try {
      return extractDispatchToken(candidate.body) === dispatchToken;
    } catch {
      return false;
    }
  });
  invariant(
    exact.length === 1 && exact[0].number === issue.number,
    'dispatch marker is not unique',
  );
}

export function matchingFactoryPulls(pulls, { issueNumber, repository, factoryBot }) {
  return pulls.filter((pull) => {
    try {
      return (
        parseFactoryBranch(pull.head.ref).issue === issueNumber &&
        pull.user.login === factoryBot &&
        pull.head.repo?.full_name === repository
      );
    } catch {
      return false;
    }
  });
}

export async function activeReservation(statePath, dispatchToken) {
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  return validateActiveReservation(state, dispatchToken);
}

export async function repairMarkers(client, repository, issueNumber, factoryBot) {
  const comments = await client.paginate(`/repos/${repository}/issues/${issueNumber}/comments`);
  return comments.flatMap((comment) => {
    if (comment.user?.login !== factoryBot) return [];
    try {
      const marker = parseRepairMarker(comment.body);
      return marker ? [{ comment, marker }] : [];
    } catch {
      return [];
    }
  });
}

export async function pullWasReopened(client, repository, pullNumber) {
  const events = await client.paginate(`/repos/${repository}/issues/${pullNumber}/timeline`);
  return events.some((event) => event.event === 'reopened');
}

export async function sourceProof({
  client,
  repository,
  defaultBranch,
  factoryBot,
  resolved,
  attestationPath,
}) {
  const attestation = JSON.parse(await readFile(attestationPath, 'utf8'));
  const identity = parseFactoryBranch(resolved.sourcePull.head.ref);
  const run = await client.request(
    'GET',
    `/repos/${repository}/actions/runs/${identity.run}/attempts/${identity.attempt}`,
  );
  const compare = await client.request(
    'GET',
    `/repos/${repository}/compare/${attestation.head}...${resolved.sourcePull.head.sha}`,
  );
  validateHistoricalSource({
    issue: resolved.issue,
    pull: resolved.sourcePull,
    run,
    attestation,
    dispatchToken: resolved.dispatchToken,
    defaultBranch,
    factoryBot,
    repository,
    compare,
  });
  return { attestation, identity, run };
}
