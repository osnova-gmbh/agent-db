import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  canonicalJson,
  sha256,
  validateSchedulerAttestation,
  validateState,
} from './scheduler.mjs';

export const DISPATCH_MARKER = 'sprint-001-dispatch';
export const INTENT_MARKER = 'sprint-001-factory-dispatch-requested';
export const FACTORY_WORKFLOW = '.github/workflows/codex-factory.yml';
export const METADATA_SCHEMA_VERSION = 1;
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

function invariant(value, message) {
  if (!value) throw new Error(message);
}

export function normalizeInputs(value) {
  const names = ['task_id', 'task_file', 'dispatch_token', 'manifest_digest', 'expected_state_sha'];
  invariant(
    value && Object.keys(value).sort().join() === [...names].sort().join(),
    'exactly five adapter inputs are required',
  );
  for (const name of names)
    invariant(typeof value[name] === 'string' && value[name], `${name} is required`);
  invariant(TOKEN.test(value.task_id), 'invalid task_id');
  invariant(TOKEN.test(value.dispatch_token), 'invalid dispatch_token');
  invariant(DIGEST.test(value.manifest_digest), 'invalid manifest_digest');
  invariant(SHA.test(value.expected_state_sha), 'invalid expected_state_sha');
  invariant(isSafeRelativePath(value.task_file), 'unsafe task_file path');
  return Object.freeze({ ...value });
}

export function isSafeRelativePath(path) {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    path.length <= 500 &&
    !path.startsWith('/') &&
    !path.startsWith('\\') &&
    !path.includes('\\') &&
    path.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

export function assertRegularContainedFile(root, relative) {
  invariant(isSafeRelativePath(relative), 'unsafe task path');
  const absolute = resolve(root, relative),
    prefix = `${resolve(root)}${sep}`;
  invariant(absolute.startsWith(prefix), 'task path escapes repository');
  const stat = lstatSync(absolute);
  invariant(
    stat.isFile() && !stat.isSymbolicLink(),
    'task path must be a regular non-symlink file',
  );
  invariant(realpathSync(absolute).startsWith(prefix), 'task symlink escapes repository');
  return absolute;
}

function taskResources(task) {
  return [
    ...new Set([
      ...(task.resources ?? []),
      ...(task.migrationSlot ? [`migration:${task.migrationSlot}`] : []),
    ]),
  ].sort();
}

export function validateReservation({
  inputs: rawInputs,
  manifest,
  state,
  manifestBytes,
  stateBytes,
  taskBytes,
  checkoutRoot = null,
  context,
  scheduler,
}) {
  const inputs = normalizeInputs(rawInputs);
  invariant(
    context?.actorPermission && ['admin', 'maintain', 'write'].includes(context.actorPermission),
    'actor lacks write permission',
  );
  invariant(
    context.defaultBranch && context.ref === `refs/heads/${context.defaultBranch}`,
    'worker is not running on the default branch ref',
  );
  invariant(
    context.workflowPath === '.github/workflows/sprint-task-worker.yml',
    'untrusted worker workflow path',
  );
  invariant(
    context.headSha === inputs.expected_state_sha &&
      context.defaultBranchSha === inputs.expected_state_sha,
    'expected state SHA is stale',
  );
  invariant(
    Buffer.isBuffer(manifestBytes) || typeof manifestBytes === 'string',
    'immutable manifest bytes are required',
  );
  invariant(
    Buffer.isBuffer(stateBytes) || typeof stateBytes === 'string',
    'immutable state bytes are required',
  );
  invariant(manifest.sourceDigest === inputs.manifest_digest, 'manifest digest mismatch');
  invariant(
    JSON.stringify(JSON.parse(String(manifestBytes))) === JSON.stringify(manifest),
    'parsed manifest differs from immutable bytes',
  );
  invariant(
    canonicalJson(state) === String(stateBytes),
    'parsed state differs from immutable bytes',
  );
  validateState(state, manifest);
  const task = manifest.tasks?.[inputs.task_id];
  invariant(
    task && task.dispatchable === true && task.controlPlane === false && task.phase !== '0',
    'task is not an eligible non-Phase-0 leaf',
  );
  invariant(task.source === inputs.task_file, 'task path mismatch');
  if (checkoutRoot) assertRegularContainedFile(checkoutRoot, inputs.task_file);
  invariant(
    taskBytes != null && String(taskBytes).length <= 1_000_000,
    'canonical task bytes are missing or unbounded',
  );
  const matches = Object.entries(state.tasks).filter(
    ([, record]) => record.dispatchReservation?.token === inputs.dispatch_token,
  );
  invariant(
    matches.length === 1 && matches[0][0] === inputs.task_id,
    'dispatch token must identify exactly one task',
  );
  const record = matches[0][1],
    reservation = record.dispatchReservation;
  invariant(
    record.status === 'dispatched' && reservation.status === 'reserved',
    'reservation is not dispatchable',
  );
  invariant(
    reservation.taskId === task.id && reservation.taskPath === task.source,
    'reservation task identity mismatch',
  );
  invariant(reservation.manifestDigest === inputs.manifest_digest, 'reservation manifest mismatch');
  invariant(
    reservation.authorityVersion === manifest.canonicalAuthorityVersion &&
      reservation.authorityChecksum === manifest.canonicalAuthorityChecksum,
    'reservation authority mismatch',
  );
  invariant(reservation.selectedProfile === task.profile, 'reservation profile mismatch');
  invariant(
    JSON.stringify([...reservation.heldResources].sort()) === JSON.stringify(taskResources(task)),
    'reservation resources mismatch',
  );
  invariant(
    reservation.stateProposalBaseSha === scheduler?.attestation?.base,
    'reservation proposal base mismatch',
  );
  validateSchedulerAttestation(scheduler?.attestation);
  invariant(
    scheduler.merged === true && scheduler.appAuthor === true && scheduler.stateOnly === true,
    'reservation lacks a merged Scheduler App state PR',
  );
  invariant(
    scheduler.attestation.head === scheduler.prHeadSha &&
      scheduler.attestation.stateAfter === sha256(stateBytes) &&
      scheduler.attestation.manifestDigest === inputs.manifest_digest,
    'Scheduler attestation does not bind the immutable reservation',
  );
  invariant(
    scheduler.mergeCommitSha === inputs.expected_state_sha,
    'Scheduler PR merge does not match expected state SHA',
  );
  invariant(
    !reservation.issue && !reservation.factoryRun,
    'reservation already has a conflicting association',
  );
  return { inputs, task, record, reservation };
}

export function dispatchMarker(token) {
  return `<!-- ${DISPATCH_MARKER}:${token} -->`;
}
export function intentMarker(token, runId, attempt) {
  return `<!-- ${INTENT_MARKER}:${token}:${runId}:${attempt} -->`;
}

function excerpt(text, max = 3000) {
  const heading = /^##?\s+Acceptance criteria\s*$/im.exec(text);
  const source = heading ? text.slice(heading.index) : text;
  return source.slice(0, max).trim();
}

export function renderIssue({ task, taskBytes, reservation, inputs, run }) {
  const title = `[Sprint ${task.id}] ${String(task.title ?? task.id).trim()}`.slice(0, 200);
  const list = (v) => (v?.length ? v.join(', ') : 'none');
  const body = [
    dispatchMarker(inputs.dispatch_token),
    intentMarker(inputs.dispatch_token, run.id, run.attempt),
    `# Sprint task ${task.id}`,
    '',
    `Canonical task: \`${task.source}\``,
    `Baseline commit: \`${inputs.expected_state_sha}\``,
    `Manifest digest: \`${inputs.manifest_digest}\``,
    `Authority: \`${reservation.authorityVersion}:${reservation.authorityChecksum}\``,
    `Stage: ${task.stage ?? 'none'}`,
    `Profile: ${task.profile}`,
    `Dependencies: ${list(task.dependencies)}`,
    `Required leaves: ${list(task.requiredLeaves)}`,
    `Resources: ${list(reservation.heldResources)}`,
    '',
    '## Bounded acceptance excerpt',
    '',
    excerpt(String(taskBytes)),
    '',
    'Read the canonical ticket and its cited repository sources at the immutable baseline above. Implement only that bounded task.',
  ].join('\n');
  invariant(
    title.length <= 200 && body.length <= 10_000,
    'rendered issue exceeds factory intake bounds',
  );
  return { title, body, labels: ['factory:ready'] };
}

export function findMarkedIssues(issues, token) {
  const marker = dispatchMarker(token);
  return issues.filter((issue) => typeof issue.body === 'string' && issue.body.includes(marker));
}

export function factoryAssociations(issue, evidence = {}) {
  const prefix = `codex/issue-${issue.number}-`;
  return [
    ...(evidence.runs ?? []).filter((v) => v.issueNumber === issue.number),
    ...(evidence.snapshots ?? []).filter((v) => v.issueNumber === issue.number),
    ...(evidence.prs ?? []).filter(
      (v) => v.headRef?.startsWith(prefix) && (v.state === 'OPEN' || v.merged === true),
    ),
    ...(issue.labels ?? [])
      .filter((v) => /^factory:(?!ready$)/.test(typeof v === 'string' ? v : v.name))
      .map((v) => ({ label: typeof v === 'string' ? v : v.name })),
  ];
}

export function reconcileIssue({ issues, token, evidence = {} }) {
  const matches = findMarkedIssues(issues, token);
  invariant(matches.length <= 1, 'multiple issues contain the dispatch marker');
  if (!matches.length) return { action: 'create' };
  const issue = matches[0],
    associations = factoryAssociations(issue, evidence);
  if (associations.length) return { action: 'reuse', issue, association: associations[0] };
  invariant(issue.state === 'OPEN', 'factory dispatch requires an open issue');
  const prefix = `codex/issue-${issue.number}-`;
  const failedPrs = (evidence.prs ?? []).filter(
    (v) => v.headRef?.startsWith(prefix) && v.state === 'CLOSED' && v.merged === false,
  );
  const intentPrefix = `<!-- ${INTENT_MARKER}:${token}:`;
  const intentCount = String(issue.body)
    .split(/\r?\n/)
    .filter((line) => line.startsWith(intentPrefix)).length;
  invariant(
    intentCount <= failedPrs.length,
    'a prior factory dispatch attempt cannot be disproved',
  );
  return { action: 'dispatch', issue };
}

export function createDispatchMetadata(value) {
  const metadata = {
    schemaVersion: METADATA_SCHEMA_VERSION,
    taskId: value.taskId,
    dispatchToken: value.dispatchToken,
    issue: { number: value.issue.number, url: value.issue.url },
    adapter: {
      runId: String(value.adapter.runId),
      attempt: Number(value.adapter.attempt),
      url: value.adapter.url,
      actor: value.adapter.actor,
    },
    baseSha: value.baseSha,
    manifestDigest: value.manifestDigest,
    authority: { version: value.authority.version, checksum: value.authority.checksum },
    dispatch: {
      workflow: FACTORY_WORKFLOW,
      ref: value.dispatch.ref,
      requestedAt: value.dispatch.requestedAt,
      requested: value.dispatch.requested === true,
    },
    factory: value.factory ?? null,
  };
  validateDispatchMetadata(metadata);
  return metadata;
}

export function validateDispatchMetadata(v) {
  invariant(
    v?.schemaVersion === 1 && TOKEN.test(v.taskId) && TOKEN.test(v.dispatchToken),
    'invalid dispatch metadata identity',
  );
  if (v.outcome === 'failed') {
    invariant(
      SHA.test(v.baseSha) && DIGEST.test(v.manifestDigest) && typeof v.adapter?.runId === 'string',
      'invalid failed-run metadata',
    );
    invariant(Buffer.byteLength(canonicalJson(v)) <= 16_384, 'dispatch metadata is unbounded');
    return v;
  }
  invariant(
    Number.isInteger(v.issue?.number) && v.issue.number > 0 && typeof v.issue.url === 'string',
    'invalid issue metadata',
  );
  invariant(
    /^\d+$/.test(v.adapter?.runId) && Number.isInteger(v.adapter?.attempt) && v.adapter.attempt > 0,
    'invalid adapter run metadata',
  );
  invariant(
    SHA.test(v.baseSha) && DIGEST.test(v.manifestDigest) && DIGEST.test(v.authority?.checksum),
    'invalid dispatch authority metadata',
  );
  invariant(
    v.dispatch?.workflow === FACTORY_WORKFLOW &&
      typeof v.dispatch.ref === 'string' &&
      v.dispatch.requested === true,
    'invalid dispatch request metadata',
  );
  if (v.factory != null)
    invariant(
      /^\d+$/.test(String(v.factory.runId)) &&
        Number(v.factory.attempt) > 0 &&
        typeof v.factory.url === 'string',
      'invalid factory run metadata',
    );
  invariant(Buffer.byteLength(canonicalJson(v)) <= 16_384, 'dispatch metadata is unbounded');
  return v;
}

export class DispatchAdapter {
  constructor(api) {
    this.api = api;
  }
  async dispatch(input) {
    const found = await this.api.findIssues(dispatchMarker(input.inputs.dispatch_token));
    let decision = reconcileIssue({
      issues: found,
      token: input.inputs.dispatch_token,
      evidence: await this.api.factoryEvidence(found),
    });
    if (decision.action === 'reuse') return decision;
    let issue = decision.issue,
      created = false;
    if (decision.action === 'create') {
      issue = await this.api.createIssue(renderIssue(input));
      created = true;
    } else {
      await this.api.addIntentMarker(
        issue,
        intentMarker(input.inputs.dispatch_token, input.run.id, input.run.attempt),
      );
    }
    invariant(issue.state === 'OPEN', 'factory dispatch requires an open issue');
    await this.api.dispatchWorkflow({
      workflow: FACTORY_WORKFLOW,
      ref: input.defaultBranch,
      inputs: { issue_number: String(issue.number) },
    });
    return { action: 'dispatched', issue, created };
  }
}

function checkoutRoot() {
  return resolve(
    process.env.FACTORY_CHECKOUT_ROOT ?? dirname(dirname(dirname(fileURLToPath(import.meta.url)))),
  );
}

// Small file-mode command used before any write credential is minted by the workflow.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'validate') {
  const payload = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const root = checkoutRoot();
  const manifestBytes = readFileSync(resolve(root, payload.manifestPath));
  const stateBytes = readFileSync(resolve(root, payload.statePath));
  const taskBytes = readFileSync(assertRegularContainedFile(root, payload.inputs.task_file));
  validateReservation({ ...payload, manifestBytes, stateBytes, taskBytes, checkoutRoot: root });
  process.stdout.write('{"validated":true}\n');
}

function ghJson(args, input) {
  return JSON.parse(execFileSync('gh', args, { input, encoding: 'utf8', env: process.env }));
}

function gh(args, input) {
  execFileSync('gh', args, { input, encoding: 'utf8', env: process.env });
}

class GhApi {
  constructor(repo) {
    this.repo = repo;
  }
  async findIssues(marker) {
    const q = `repo:${this.repo} is:issue in:body "${marker}"`;
    return ghJson(['api', '--method', 'GET', 'search/issues', '-f', `q=${q}`]).items.map((v) => ({
      number: v.number,
      url: v.html_url,
      state: v.state.toUpperCase(),
      body: v.body ?? '',
      labels: v.labels ?? [],
    }));
  }
  async factoryEvidence(issues) {
    if (issues.length !== 1) return {};
    const issue = issues[0];
    const matches = ghJson([
      'search',
      'prs',
      '--repo',
      this.repo,
      '--head',
      `codex/issue-${issue.number}-`,
      '--json',
      'number,url',
      '--limit',
      '100',
    ]);
    invariant(matches.length < 100, 'factory PR evidence exceeds bounded search');
    const prs = matches.map((match) =>
      ghJson([
        'api',
        `repos/${this.repo}/pulls/${match.number}`,
        '--jq',
        '{headRef: .head.ref, url: .html_url, state: (.state | ascii_upcase), merged: (.merged_at != null)}',
      ]),
    );
    return {
      prs: prs
        .filter((v) => v.headRef?.startsWith(`codex/issue-${issue.number}-`))
        .map((v) => ({ headRef: v.headRef, url: v.url, state: v.state, merged: v.merged })),
    };
  }
  async createIssue(rendered) {
    const issue = ghJson(
      ['api', '--method', 'POST', `repos/${this.repo}/issues`, '--input', '-'],
      JSON.stringify({ title: rendered.title, body: rendered.body, labels: rendered.labels }),
    );
    return {
      number: issue.number,
      url: issue.html_url,
      state: issue.state.toUpperCase(),
      body: issue.body,
      labels: issue.labels,
    };
  }
  async addIntentMarker(issue, marker) {
    const body = `${issue.body}\n${marker}`;
    invariant(body.length <= 10_000, 'intent marker would exceed issue bounds');
    ghJson(
      ['api', '--method', 'PATCH', `repos/${this.repo}/issues/${issue.number}`, '--input', '-'],
      JSON.stringify({ body }),
    );
    issue.body = body;
  }
  async dispatchWorkflow(value) {
    gh(
      [
        'api',
        '--method',
        'POST',
        `repos/${this.repo}/actions/workflows/codex-factory.yml/dispatches`,
        '--input',
        '-',
      ],
      JSON.stringify({ ref: value.ref, inputs: value.inputs }),
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'dispatch') {
  const input = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const root = checkoutRoot();
  input.task = input.manifest.tasks[input.inputs.task_id];
  input.taskBytes = readFileSync(resolve(root, input.inputs.task_file), 'utf8');
  const result = await new DispatchAdapter(new GhApi(process.env.GITHUB_REPOSITORY)).dispatch(
    input,
  );
  const metadata = createDispatchMetadata({
    taskId: input.inputs.task_id,
    dispatchToken: input.inputs.dispatch_token,
    issue: result.issue,
    adapter: input.run,
    baseSha: input.inputs.expected_state_sha,
    manifestDigest: input.inputs.manifest_digest,
    authority: {
      version: input.reservation.authorityVersion,
      checksum: input.reservation.authorityChecksum,
    },
    dispatch: { ref: input.defaultBranch, requestedAt: new Date().toISOString(), requested: true },
    factory: result.association?.runId ? result.association : null,
  });
  process.stdout.write(canonicalJson(metadata));
}
