import { createHash } from 'node:crypto';

const FACTORY_BRANCH = /^codex\/issue-([1-9][0-9]*)-([1-9][0-9]*)-([1-9][0-9]*)$/;
const DISPATCH_MARKER = /<!-- sprint-001-dispatch:([A-Za-z0-9][A-Za-z0-9._:-]{0,199}) -->/g;
const FIX_MARKER_PREFIX = '<!-- factory-fix-intent-v1:';
const FIX_MARKER_SUFFIX = ' -->';
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;

function invariant(value, message) {
  if (!value) throw new Error(message);
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function parseFactoryBranch(value) {
  const match = FACTORY_BRANCH.exec(value ?? '');
  invariant(match, 'invalid Factory branch');
  return {
    issue: Number(match[1]),
    run: match[2],
    attempt: match[3],
  };
}

export function parseFixCommand(value) {
  invariant(typeof value === 'string' && Buffer.byteLength(value) <= 5_000, 'invalid /fix body');
  const normalized = value.replace(/\r\n/g, '\n');
  const [firstLine, ...remaining] = normalized.split('\n');
  const match = /^\/fix(?:[ \t]+(.*))?$/.exec(firstLine);
  invariant(match, 'comment is not a /fix command');
  const note = [match[1] ?? '', ...remaining].join('\n').trim();
  invariant(Buffer.byteLength(note) <= 4_000, '/fix note exceeds 4 KB');
  return { note };
}

export function extractDispatchToken(body) {
  const matches = [...String(body ?? '').matchAll(DISPATCH_MARKER)].map((match) => match[1]);
  invariant(matches.length === 1, 'issue must contain exactly one dispatch marker');
  return matches[0];
}

export function validateActiveReservation(state, dispatchToken) {
  const matches = Object.entries(state?.tasks ?? {}).filter(
    ([, task]) => task.dispatchReservation?.token === dispatchToken,
  );
  invariant(matches.length === 1, 'dispatch token must identify exactly one task');
  const [taskId, task] = matches[0];
  invariant(
    task.status === 'dispatched' || task.status === 'in_progress',
    'reservation is not active',
  );
  invariant(task.dispatchReservation.status === 'reserved', 'reservation is not reserved');
  invariant(task.dispatchReservation.taskId === taskId, 'reservation task identity mismatch');
  return { taskId, task };
}

export function createRepairMarker(value) {
  const marker = validateRepairMarker(value);
  return `${FIX_MARKER_PREFIX}${Buffer.from(JSON.stringify(marker)).toString('base64url')}${FIX_MARKER_SUFFIX}`;
}

export function parseRepairMarker(body) {
  const start = String(body ?? '').indexOf(FIX_MARKER_PREFIX);
  if (start < 0) return null;
  const encodedStart = start + FIX_MARKER_PREFIX.length;
  const end = String(body).indexOf(FIX_MARKER_SUFFIX, encodedStart);
  invariant(end >= 0, 'malformed Factory fix marker');
  let decoded;
  try {
    decoded = JSON.parse(
      Buffer.from(String(body).slice(encodedStart, end), 'base64url').toString('utf8'),
    );
  } catch {
    throw new Error('malformed Factory fix marker');
  }
  return validateRepairMarker(decoded);
}

export function validateRepairMarker(value) {
  invariant(value?.version === 1, 'unsupported Factory fix marker');
  invariant(
    typeof value.repository === 'string' &&
      /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value.repository),
    'invalid marker repository',
  );
  for (const name of ['issue', 'sourcePr', 'commandComment']) {
    invariant(Number.isInteger(value[name]) && value[name] > 0, `invalid marker ${name}`);
  }
  for (const name of ['sourceRun', 'sourceAttempt']) {
    invariant(/^[1-9][0-9]*$/.test(value[name]), `invalid marker ${name}`);
  }
  invariant(SHA.test(value.sourceHead), 'invalid marker source head');
  invariant(DIGEST.test(value.sourceBodyDigest), 'invalid marker source body digest');
  invariant(
    value.evaluationAttempt === null || /^[1-9][0-9]*$/.test(value.evaluationAttempt),
    'invalid marker evaluation attempt',
  );
  invariant(
    typeof value.dispatchAttemptAt === 'string' &&
      new Date(value.dispatchAttemptAt).toISOString() === value.dispatchAttemptAt,
    'invalid marker dispatch timestamp',
  );
  invariant(DIGEST.test(value.commandDigest), 'invalid marker command digest');
  invariant(DIGEST.test(value.dispatchTokenDigest), 'invalid marker token digest');
  invariant(
    value.state === 'authorized' || value.state === 'dispatched' || value.state === 'aborted',
    'invalid marker state',
  );
  return Object.freeze({ ...value });
}

export function validateHistoricalSource({
  issue,
  pull,
  run,
  attestation,
  dispatchToken,
  defaultBranch,
  factoryBot,
  repository,
  compare,
}) {
  const identity = parseFactoryBranch(pull.head.ref);
  invariant(identity.issue === issue.number, 'source PR issue mismatch');
  invariant(String(pull.user.login) === factoryBot, 'source PR is not Factory-App-authored');
  invariant(pull.head.repo?.full_name === repository, 'source PR is cross-repository');
  invariant(pull.draft === true, 'source PR must be a draft');
  invariant(run.path === '.github/workflows/codex-factory.yml', 'untrusted source workflow');
  invariant(run.head_branch === defaultBranch, 'source run was not on the default branch');
  invariant(String(run.run_attempt) === identity.attempt, 'source run attempt mismatch');
  invariant(String(run.id) === identity.run, 'source run identity mismatch');
  invariant(attestation.issue === issue.number, 'source attestation issue mismatch');
  invariant(String(attestation.run) === identity.run, 'source attestation run mismatch');
  invariant(
    String(attestation.attempt) === identity.attempt,
    'source attestation attempt mismatch',
  );
  invariant(attestation.workflow === run.head_sha, 'source attestation workflow mismatch');
  invariant(attestation.dispatchToken === dispatchToken, 'source attestation token mismatch');
  invariant(SHA.test(attestation.head), 'invalid source attestation head');
  invariant(
    compare.merge_base_commit?.sha === attestation.head &&
      (compare.status === 'ahead' || compare.status === 'identical'),
    'source PR head does not descend from the attested Factory head',
  );
  return identity;
}

function normalizeLegacyFinding(line) {
  const match = /^-\s+\*\*(warning|note):\*\*\s+(.+?)(?:\s+\(`([^`]+)`\))?$/.exec(line.trim());
  if (!match) return null;
  return { severity: match[1], message: match[2].trim(), path: match[3] ?? null };
}

export function repairFindingsFromPullRequest(body, note = '') {
  const value = String(body ?? '');
  invariant(Buffer.byteLength(value) <= 65_536, 'source PR body exceeds 64 KB');
  const section = value.match(
    /## Codex evaluation\s+[\s\S]*?(?=\n## (?:Validation|[^\n]+)|$)/i,
  )?.[0];
  const findings = (section ?? '')
    .split(/\r?\n/)
    .map(normalizeLegacyFinding)
    .filter(Boolean)
    .slice(0, 5);
  if (findings.length === 0) {
    const summary = section
      ?.replace(/^## Codex evaluation\s*/i, '')
      .replace(/^\*\*Verdict:\*\*[^\n]*\n?/i, '')
      .trim();
    const fallback = summary || note;
    invariant(fallback, 'repair request has no actionable findings or note');
    findings.push({
      severity: 'warning',
      message: fallback.slice(0, 1_000),
      path: null,
    });
  }
  return findings.map((finding) => ({
    id: sha256(JSON.stringify(finding)),
    ...finding,
  }));
}

export function validateRepairEvaluation(repair, evaluation) {
  invariant(
    Array.isArray(evaluation?.repair_resolutions),
    'evaluation repair_resolutions are required',
  );
  if (!repair?.requested) {
    invariant(
      evaluation.repair_resolutions.length === 0,
      'normal evaluation has repair resolutions',
    );
    invariant(
      evaluation.verdict !== 'pass' || evaluation.findings.length === 0,
      'pass evaluation cannot retain findings',
    );
    return evaluation;
  }
  const expected = repair.findings.map((finding) => finding.id).sort();
  const actual = evaluation.repair_resolutions.map((resolution) => resolution.finding_id);
  invariant(new Set(actual).size === actual.length, 'duplicate repair resolution');
  invariant(
    JSON.stringify([...actual].sort()) === JSON.stringify(expected),
    'repair resolutions do not match source findings',
  );
  if (evaluation.verdict === 'pass') {
    invariant(evaluation.findings.length === 0, 'repair pass cannot retain fresh findings');
    invariant(
      evaluation.repair_resolutions.every((resolution) => resolution.status === 'resolved'),
      'repair pass has unresolved source findings',
    );
  }
  return evaluation;
}
