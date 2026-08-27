#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { canonicalJson, schedulerAttestation, STATE_PATH } from './scheduler.mjs';
import { SPRINT_ID, PATHS } from './config.mjs';

const BRANCH = new RegExp(`^sprint-${SPRINT_ID}/state-([1-9][0-9]*)-([1-9][0-9]*)$`);
const GIT_SHA = /^[a-f0-9]{40}$/;

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export function stateBranchName(run, attempt) {
  const branch = `sprint-001/state-${run}-${attempt}`;
  invariant(BRANCH.test(branch), 'invalid Scheduler state branch');
  return branch;
}

export function rejectOpenStatePrs(pulls) {
  const open = (pulls ?? []).filter((pr) => {
    const ref = pr.headRef ?? pr.head?.ref ?? '';
    return pr.state === 'open' && String(ref).startsWith('sprint-001/state-');
  });
  invariant(open.length === 0, 'an open Scheduler state PR already exists');
  return true;
}

export async function createStateOnlyCommit(api, input) {
  rejectOpenStatePrs(await api.listPulls());
  const branch = stateBranchName(input.run, input.attempt);
  const blob = await api.createBlob(input.afterBytes);
  const base = await api.getCommit(input.baseSha);
  const tree = await api.createTree({
    baseTree: base.treeSha,
    path: STATE_PATH,
    blobSha: blob.sha,
  });
  const commit = await api.createCommit({
    message: input.message,
    tree: tree.sha,
    parents: [input.baseSha],
  });
  await api.createRef(`refs/heads/${branch}`, commit.sha);
  return { branch, headSha: commit.sha };
}

export async function openStateOnlyPr(api, input) {
  const branch = stateBranchName(input.run, input.attempt);
  return api.createPull({
    title: input.title,
    body: input.body,
    head: branch,
    base: input.defaultBranch,
  });
}

class GhApi {
  constructor(repo) {
    this.repo = repo;
  }
  json(args, input) {
    return JSON.parse(
      execFileSync('gh', ['api', ...args], {
        encoding: 'utf8',
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
      }),
    );
  }
  async listPulls() {
    return this.json([
      '--method',
      'GET',
      `repos/${this.repo}/pulls`,
      '-f',
      'state=open',
      '-f',
      'per_page=100',
    ]).map((pr) => ({ state: pr.state, headRef: pr.head?.ref }));
  }
  async createBlob(bytes) {
    return this.json(
      ['--method', 'POST', `repos/${this.repo}/git/blobs`, '--input', '-'],
      JSON.stringify({ content: Buffer.from(bytes).toString('base64'), encoding: 'base64' }),
    );
  }
  async getCommit(sha) {
    const commit = this.json([`repos/${this.repo}/git/commits/${sha}`]);
    return { treeSha: commit.tree.sha };
  }
  async createTree({ baseTree, path, blobSha }) {
    return this.json(
      ['--method', 'POST', `repos/${this.repo}/git/trees`, '--input', '-'],
      JSON.stringify({
        base_tree: baseTree,
        tree: [{ path, mode: '100644', type: 'blob', sha: blobSha }],
      }),
    );
  }
  async createCommit({ message, tree, parents }) {
    return this.json(
      ['--method', 'POST', `repos/${this.repo}/git/commits`, '--input', '-'],
      JSON.stringify({ message, tree, parents }),
    );
  }
  async createRef(ref, sha) {
    return this.json(
      ['--method', 'POST', `repos/${this.repo}/git/refs`, '--input', '-'],
      JSON.stringify({ ref, sha }),
    );
  }
  async createPull({ title, body, head, base }) {
    return this.json(
      ['--method', 'POST', `repos/${this.repo}/pulls`, '--input', '-'],
      JSON.stringify({ title, body, head, base }),
    );
  }
}

function opt(name) {
  const prefix = `--${name}=`;
  const value = process.argv.find((arg) => arg.startsWith(prefix));
  return value?.slice(prefix.length);
}

async function commitPhase() {
  invariant(process.env.ENABLE === 'true', 'state PR creation requires enable mode');
  invariant(process.env.DRY_RUN !== 'true', 'enablement is not a dry run');
  const repo = process.env.REPO;
  const baseSha = process.env.BASE_SHA ?? process.env.GITHUB_SHA;
  const run = process.env.GITHUB_RUN_ID;
  const attempt = process.env.GITHUB_RUN_ATTEMPT;
  const workflowSha = process.env.WORKFLOW_SHA;
  const defaultBranch = process.env.DEFAULT_BRANCH ?? 'main';
  const afterPath = opt('after');
  const attestationOut = opt('attestation-out');
  const metaOut = opt('meta-out');
  invariant(
    repo && GIT_SHA.test(baseSha ?? '') && GIT_SHA.test(workflowSha ?? ''),
    'commit identity is incomplete',
  );
  invariant(
    afterPath && attestationOut && metaOut,
    'commit phase requires --after, --attestation-out, and --meta-out',
  );
  const afterBytes = await readFile(resolve(afterPath));
  const manifest = JSON.parse(
    await readFile(
      resolve(PATHS.manifest),
      'utf8',
    ),
  );
  const beforeBytes = await readFile(resolve(STATE_PATH));
  const created = await createStateOnlyCommit(new GhApi(repo), {
    run,
    attempt,
    baseSha,
    afterBytes,
    message: 'chore(scheduler): enable live Sprint 001 dispatch',
  });
  const attestation = schedulerAttestation(
    {
      repository: repo,
      run,
      attempt,
      workflow: workflowSha,
      base: baseSha,
      head: created.headSha,
      manifestDigest: manifest.sourceDigest,
    },
    beforeBytes,
    afterBytes,
  );
  await mkdir(dirname(resolve(attestationOut)), { recursive: true });
  await writeFile(resolve(attestationOut), canonicalJson(attestation));
  const meta = {
    branch: created.branch,
    headSha: created.headSha,
    run,
    attempt,
    defaultBranch,
    repository: repo,
  };
  await writeFile(resolve(metaOut), canonicalJson(meta));
  process.stdout.write(canonicalJson(meta));
}

async function openPhase() {
  invariant(process.env.ENABLE === 'true', 'state PR creation requires enable mode');
  const repo = process.env.REPO;
  const meta = JSON.parse(await readFile(resolve(opt('meta')), 'utf8'));
  const pull = await openStateOnlyPr(new GhApi(repo), {
    run: meta.run,
    attempt: meta.attempt,
    defaultBranch: meta.defaultBranch,
    title: 'chore(scheduler): enable live Sprint 001 dispatch',
    body: [
      'Scheduler-attested enablement only.',
      'This pull request changes `state.json` from `dispatchEnabled: false` to `true` using the merged `001O` evidence pack.',
      'It does not dispatch implementation work.',
      '',
    ].join('\n'),
  });
  process.stdout.write(
    canonicalJson({ number: pull.number, url: pull.html_url, branch: meta.branch }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv.includes('--open-pr') ? openPhase : commitPhase;
  command().catch((error) => {
    console.error(error.stack);
    process.exitCode = 1;
  });
}
