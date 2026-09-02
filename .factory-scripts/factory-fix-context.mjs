import { readFile, writeFile } from 'node:fs/promises';
import {
  extractDispatchToken,
  parseFactoryBranch,
  parseFixCommand,
  parseRepairMarker,
  repairFindingsFromPullRequest,
  sha256,
} from './factory-fix-core.mjs';
import {
  activeReservation,
  actorPermission,
  canonicalIssueForToken,
  invariant,
  repairMarkers,
  sourceProof,
} from './factory-fix-github.mjs';

function validateMarkerBinding({
  marker,
  repository,
  issue,
  sourcePull,
  eventComment,
  dispatchToken,
}) {
  const identity = parseFactoryBranch(sourcePull.head.ref);
  invariant(marker.repository === repository, 'repair marker repository mismatch');
  invariant(marker.issue === issue.number, 'repair marker issue mismatch');
  invariant(marker.sourcePr === sourcePull.number, 'repair marker PR mismatch');
  invariant(marker.commandComment === eventComment.id, 'repair marker comment mismatch');
  invariant(marker.sourceRun === identity.run, 'repair marker run mismatch');
  invariant(marker.sourceAttempt === identity.attempt, 'repair marker attempt mismatch');
  invariant(marker.sourceHead === sourcePull.head.sha, 'repair source head changed');
  invariant(
    marker.sourceBodyDigest === sha256(sourcePull.body ?? ''),
    'repair source body changed',
  );
  invariant(marker.commandDigest === sha256(eventComment.body), 'repair command was edited');
  invariant(
    marker.dispatchTokenDigest === sha256(dispatchToken),
    'repair marker dispatch token mismatch',
  );
  invariant(
    marker.state === 'authorized' || marker.state === 'dispatched',
    'repair marker is not authorized',
  );
}

async function validateRepairBinding({
  client,
  repository,
  factoryBot,
  defaultBranch,
  statePath,
  sourcePrNumber,
  commandCommentId,
  markerCommentId,
  issueNumber,
  attestationPath,
  expectedCommandDigest,
  expectedTokenDigest,
}) {
  const issue = await client.request('GET', `/repos/${repository}/issues/${issueNumber}`);
  invariant(!issue.pull_request && issue.state === 'open', 'canonical Factory issue is not open');
  const dispatchToken = extractDispatchToken(issue.body);
  await canonicalIssueForToken(client, repository, issue, dispatchToken);
  const active = await activeReservation(statePath, dispatchToken);
  const sourcePull = await client.request('GET', `/repos/${repository}/pulls/${sourcePrNumber}`);
  const eventComment = await client.request(
    'GET',
    `/repos/${repository}/issues/comments/${commandCommentId}`,
  );
  const validLocations = [
    `/repos/${repository}/issues/${issueNumber}`,
    `/repos/${repository}/issues/${sourcePrNumber}`,
  ];
  invariant(
    validLocations.some((path) => eventComment.issue_url.endsWith(path)),
    '/fix comment is detached from the Factory issue',
  );
  parseFixCommand(eventComment.body);
  await actorPermission(client, repository, eventComment.user.login);
  const markerComment = await client.request(
    'GET',
    `/repos/${repository}/issues/comments/${markerCommentId}`,
  );
  invariant(markerComment.user.login === factoryBot, 'repair marker is not Factory-App-authored');
  const marker = parseRepairMarker(markerComment.body);
  invariant(marker, 'repair marker is missing');
  if (expectedCommandDigest) {
    invariant(
      marker.commandDigest === expectedCommandDigest,
      'repair input command digest mismatch',
    );
  }
  if (expectedTokenDigest) {
    invariant(
      marker.dispatchTokenDigest === expectedTokenDigest,
      'repair input token digest mismatch',
    );
  }
  validateMarkerBinding({
    marker,
    repository,
    issue,
    sourcePull,
    eventComment,
    dispatchToken,
  });
  const proof = await sourceProof({
    client,
    repository,
    defaultBranch,
    factoryBot,
    resolved: { issue, dispatchToken, sourcePull },
    attestationPath,
  });
  return { active, dispatchToken, eventComment, issue, marker, proof, sourcePull };
}

function findingsFromEnvelope(envelope, bound, repository) {
  const identity = parseFactoryBranch(bound.sourcePull.head.ref);
  invariant(envelope.version === 1, 'invalid evaluation envelope');
  invariant(envelope.repository === repository, 'evaluation repository mismatch');
  invariant(envelope.issue === bound.issue.number, 'evaluation issue mismatch');
  invariant(String(envelope.run) === identity.run, 'evaluation run mismatch');
  invariant(
    String(envelope.attempt) === bound.marker.evaluationAttempt,
    'evaluation attempt mismatch',
  );
  invariant(envelope.workflow === bound.proof.run.head_sha, 'evaluation workflow mismatch');
  invariant(
    /^[a-f0-9]{64}$/.test(envelope.candidatePatchSha256),
    'evaluation candidate digest is invalid',
  );
  const sourceFindings = envelope.evaluation.findings.length
    ? envelope.evaluation.findings
    : [
        {
          severity: 'warning',
          message: envelope.evaluation.summary,
          path: null,
        },
      ];
  return sourceFindings.map((finding) => ({
    id: sha256(JSON.stringify(finding)),
    ...finding,
  }));
}

export async function captureRepairContext(options) {
  const bound = await validateRepairBinding(options);
  invariant(bound.sourcePull.state === 'closed', 'repair source PR must be closed');
  const command = parseFixCommand(bound.eventComment.body);
  let findings;
  let evaluationSource = 'legacy-pr-body';
  if (options.evaluationPath) {
    try {
      const envelope = JSON.parse(await readFile(options.evaluationPath, 'utf8'));
      findings = findingsFromEnvelope(envelope, bound, options.repository);
      evaluationSource = 'immutable-artifact';
    } catch (error) {
      if (error.code !== 'ENOENT' || bound.marker.evaluationAttempt !== null) throw error;
    }
  }
  invariant(
    bound.marker.evaluationAttempt === null || findings,
    'immutable source evaluation is required',
  );
  findings ??= repairFindingsFromPullRequest(bound.sourcePull.body, command.note);
  if (findings.length === 0) findings = repairFindingsFromPullRequest('', command.note);
  const repair = {
    version: 1,
    requested: true,
    source: {
      pullRequest: bound.sourcePull.number,
      run: bound.marker.sourceRun,
      attempt: bound.marker.sourceAttempt,
      evaluationAttempt: bound.marker.evaluationAttempt,
      evaluationSource,
    },
    command: { comment: bound.eventComment.id, author: bound.eventComment.user.login },
    humanNote: command.note,
    findings,
  };
  await writeFile(options.outputPath, `${JSON.stringify(repair, null, 2)}\n`);
  return repair;
}

export async function checkRepairClose(options) {
  const comments = await repairMarkers(
    options.client,
    options.repository,
    options.issueNumber,
    options.factoryBot,
  );
  const candidates = comments.filter(
    ({ marker }) =>
      marker.issue === options.issueNumber &&
      marker.sourcePr === options.sourcePrNumber &&
      marker.repository === options.repository &&
      (marker.state === 'authorized' || marker.state === 'dispatched'),
  );
  if (candidates.length === 0) return { authorized: false };
  invariant(candidates.length === 1, 'multiple active repair markers for source PR');
  const candidate = candidates[0];
  await validateRepairBinding({
    ...options,
    commandCommentId: candidate.marker.commandComment,
    markerCommentId: candidate.comment.id,
  });
  return { authorized: true, markerComment: candidate.comment.id };
}

export async function isSupersededSource({
  client,
  repository,
  factoryBot,
  issueNumber,
  sourcePrNumber,
  sourceRun,
  sourceAttempt,
}) {
  const comments = await repairMarkers(client, repository, issueNumber, factoryBot);
  return comments.some(
    ({ marker }) =>
      marker.repository === repository &&
      marker.issue === issueNumber &&
      marker.sourcePr === sourcePrNumber &&
      marker.sourceRun === sourceRun &&
      marker.sourceAttempt === sourceAttempt &&
      (marker.state === 'authorized' || marker.state === 'dispatched'),
  );
}
