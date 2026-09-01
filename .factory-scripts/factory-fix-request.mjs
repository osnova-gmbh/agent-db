import {
  createRepairMarker,
  extractDispatchToken,
  parseFactoryBranch,
  parseFixCommand,
  sha256,
} from './factory-fix-core.mjs';
import {
  activeReservation,
  actorPermission,
  canonicalIssueForToken,
  GitHubApiError,
  invariant,
  labels,
  matchingFactoryPulls,
  repairMarkers,
  sourceProof,
} from './factory-fix-github.mjs';

async function resolveCommentTarget(client, repository, event) {
  invariant(event.action === 'created' && event.comment?.id, 'unsupported comment event');
  const command = parseFixCommand(event.comment.body);
  if (event.issue?.pull_request) {
    const pull = await client.request('GET', `/repos/${repository}/pulls/${event.issue.number}`);
    return { command, issueNumber: parseFactoryBranch(pull.head.ref).issue, commentPull: pull };
  }
  invariant(Number.isInteger(event.issue?.number), 'missing issue number');
  return { command, issueNumber: event.issue.number, commentPull: null };
}

export async function resolveFixRequest({
  client,
  event,
  repository,
  factoryBot,
  actor,
  statePath,
  requirePrOpen = true,
}) {
  await actorPermission(client, repository, actor);
  const target = await resolveCommentTarget(client, repository, event);
  const issue = await client.request('GET', `/repos/${repository}/issues/${target.issueNumber}`);
  invariant(!issue.pull_request && issue.state === 'open', 'canonical Factory issue is not open');
  const dispatchToken = extractDispatchToken(issue.body);
  await canonicalIssueForToken(client, repository, issue, dispatchToken);
  const active = await activeReservation(statePath, dispatchToken);
  const markers = await repairMarkers(client, repository, issue.number, factoryBot);
  const prior = markers.find(
    ({ marker }) =>
      marker.commandComment === event.comment.id &&
      marker.issue === issue.number &&
      marker.repository === repository &&
      marker.commandDigest === sha256(event.comment.body) &&
      marker.dispatchTokenDigest === sha256(dispatchToken) &&
      marker.state !== 'aborted',
  );
  if (prior) {
    const sourcePull = await client.request(
      'GET',
      `/repos/${repository}/pulls/${prior.marker.sourcePr}`,
    );
    return { ...target, active, dispatchToken, issue, prior, sourcePull };
  }
  if (requirePrOpen) {
    invariant(labels(issue).includes('factory:pr-open'), 'issue is not in factory:pr-open state');
  }
  const pulls = await client.paginate(`/repos/${repository}/pulls?state=open`);
  const matching = matchingFactoryPulls(pulls, {
    issueNumber: issue.number,
    repository,
    factoryBot,
  });
  invariant(matching.length === 1, 'exactly one current Factory pull request is required');
  const sourcePull = matching[0];
  invariant(sourcePull.draft === true, 'current Factory pull request is not a draft');
  if (target.commentPull) {
    invariant(target.commentPull.number === sourcePull.number, '/fix was posted on a stale PR');
  }
  return { ...target, active, dispatchToken, issue, prior: null, sourcePull };
}

function markerFor({ repository, resolved, state }) {
  const identity = parseFactoryBranch(resolved.sourcePull.head.ref);
  return {
    version: 1,
    repository,
    issue: resolved.issue.number,
    sourcePr: resolved.sourcePull.number,
    commandComment: resolved.eventCommentId,
    sourceRun: identity.run,
    sourceAttempt: identity.attempt,
    sourceHead: resolved.sourcePull.head.sha,
    sourceBodyDigest: sha256(resolved.sourcePull.body ?? ''),
    evaluationAttempt: resolved.evaluationAttempt,
    dispatchAttemptAt: new Date().toISOString(),
    commandDigest: resolved.commandDigest,
    dispatchTokenDigest: sha256(resolved.dispatchToken),
    state,
  };
}

function markerBody(marker, actor) {
  return [
    createRepairMarker(marker),
    `Factory repair ${marker.state} for #${marker.sourcePr} from /fix by @${actor}.`,
    'This marker authorizes replacement only; it is not merge or completion evidence.',
  ].join('\n');
}

async function replaceFactoryLabel(client, repository, issue, replacement) {
  const next = labels(issue).filter(
    (label) =>
      ![
        'factory:pr-open',
        'factory:wait',
        'factory:approve',
        'factory:needs-info',
        'factory:ready',
      ].includes(label),
  );
  next.push(replacement);
  await client.request('PATCH', `/repos/${repository}/issues/${issue.number}`, { labels: next });
}

async function reconcileAuthorizedDispatch({
  client,
  repository,
  workflow,
  defaultBranch,
  resolved,
  markerComment,
  marker,
  actor,
}) {
  const runs = await client.paginate(
    `/repos/${repository}/actions/workflows/${workflow}/runs?event=workflow_dispatch&branch=${encodeURIComponent(defaultBranch)}`,
  );
  const title = `Codex Factory issue #${resolved.issue.number} /fix marker ${markerComment.id}`;
  const accepted = runs.some(
    (run) =>
      run.display_title === title &&
      run.actor?.login === resolved.factoryBot &&
      run.path === '.github/workflows/codex-factory.yml' &&
      run.head_branch === defaultBranch &&
      run.event === 'workflow_dispatch' &&
      Date.parse(run.created_at) >= Date.parse(marker.dispatchAttemptAt),
  );
  if (accepted) {
    const dispatched = { ...marker, state: 'dispatched' };
    await client
      .request('PATCH', `/repos/${repository}/issues/comments/${markerComment.id}`, {
        body: markerBody(dispatched, actor),
      })
      .catch(() => undefined);
    await replaceFactoryLabel(client, repository, resolved.issue, 'factory:ready');
    return { action: 'none', reason: 'repair dispatch reconciled', ...dispatched };
  }
  const age = Date.now() - Date.parse(marker.dispatchAttemptAt);
  invariant(age >= 120_000, 'repair dispatch remains pending reconciliation');
  return null;
}

export async function executeFix({
  client,
  event,
  repository,
  factoryBot,
  actor,
  statePath,
  defaultBranch,
  workflow,
  attestationPath,
}) {
  const resolved = await resolveFixRequest({
    client,
    event,
    repository,
    factoryBot,
    actor,
    statePath,
  });
  resolved.factoryBot = factoryBot;
  resolved.eventCommentId = event.comment.id;
  resolved.commandDigest = sha256(event.comment.body);
  const proof = await sourceProof({
    client,
    repository,
    defaultBranch,
    factoryBot,
    resolved,
    attestationPath,
  });
  resolved.evaluationAttempt =
    proof.attestation.evaluationAttempt == null
      ? null
      : String(proof.attestation.evaluationAttempt);
  if (resolved.prior) {
    invariant(
      resolved.prior.marker.sourceHead === resolved.sourcePull.head.sha,
      'repair source head changed after authorization',
    );
    invariant(
      resolved.prior.marker.sourceBodyDigest === sha256(resolved.sourcePull.body ?? ''),
      'repair source body changed after authorization',
    );
    invariant(
      resolved.prior.marker.evaluationAttempt === resolved.evaluationAttempt,
      'repair evaluation identity changed',
    );
  }
  if (resolved.prior?.marker.state === 'dispatched') {
    return { action: 'none', reason: 'repair already dispatched', ...resolved.prior.marker };
  }
  let markerComment = resolved.prior?.comment;
  let marker = resolved.prior?.marker ?? markerFor({ repository, resolved, state: 'authorized' });
  if (markerComment) {
    const reconciled = await reconcileAuthorizedDispatch({
      client,
      repository,
      workflow,
      defaultBranch,
      resolved,
      markerComment,
      marker,
      actor,
    });
    if (reconciled) return reconciled;
    marker = { ...marker, dispatchAttemptAt: new Date().toISOString() };
    await client.request('PATCH', `/repos/${repository}/issues/comments/${markerComment.id}`, {
      body: markerBody(marker, actor),
    });
  }
  if (!markerComment) {
    markerComment = await client.request(
      'POST',
      `/repos/${repository}/issues/${resolved.issue.number}/comments`,
      { body: markerBody(marker, actor) },
    );
  }
  if (resolved.sourcePull.state === 'open') {
    await client.request('PATCH', `/repos/${repository}/pulls/${resolved.sourcePull.number}`, {
      state: 'closed',
    });
  }
  try {
    await client.request('POST', `/repos/${repository}/actions/workflows/${workflow}/dispatches`, {
      ref: defaultBranch,
      inputs: {
        issue_number: String(resolved.issue.number),
        repair_pr_number: String(resolved.sourcePull.number),
        repair_comment_id: String(event.comment.id),
        repair_marker_comment_id: String(markerComment.id),
        repair_dispatch_token_sha256: sha256(resolved.dispatchToken),
        repair_command_sha256: resolved.commandDigest,
      },
    });
  } catch (error) {
    if (error instanceof GitHubApiError && error.definitive) {
      await client.request('PATCH', `/repos/${repository}/pulls/${resolved.sourcePull.number}`, {
        state: 'open',
      });
      marker = { ...marker, state: 'aborted' };
      await client.request('PATCH', `/repos/${repository}/issues/comments/${markerComment.id}`, {
        body: markerBody(marker, actor),
      });
      await replaceFactoryLabel(client, repository, resolved.issue, 'factory:pr-open');
    }
    throw error;
  }
  marker = { ...marker, state: 'dispatched' };
  await client
    .request('PATCH', `/repos/${repository}/issues/comments/${markerComment.id}`, {
      body: markerBody(marker, actor),
    })
    .catch(() => undefined);
  await replaceFactoryLabel(client, repository, resolved.issue, 'factory:ready');
  return { action: 'dispatched', markerComment: markerComment.id, ...marker };
}
