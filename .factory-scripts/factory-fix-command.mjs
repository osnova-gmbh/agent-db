import { appendFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseFactoryBranch } from './factory-fix-core.mjs';
import {
  captureRepairContext,
  checkRepairClose,
  isSupersededSource,
} from './factory-fix-context.mjs';
import { createGitHubClient, pullWasReopened } from './factory-fix-github.mjs';
import { executeFix, resolveFixRequest } from './factory-fix-request.mjs';

export {
  captureRepairContext,
  checkRepairClose,
  isSupersededSource,
} from './factory-fix-context.mjs';
export { GitHubApiError } from './factory-fix-github.mjs';
export { executeFix, resolveFixRequest } from './factory-fix-request.mjs';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function numberEnv(name) {
  const value = required(name);
  if (!/^[1-9][0-9]*$/.test(value)) throw new Error(`${name} must be a positive integer`);
  return Number(value);
}

function output(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }
}

async function main() {
  const mode = process.argv[2];
  const client = createGitHubClient({
    token: required('GITHUB_TOKEN'),
    baseUrl: process.env.GITHUB_API_URL,
  });
  if (process.env.AUTH_GITHUB_TOKEN) {
    client.permissionClient = createGitHubClient({
      token: process.env.AUTH_GITHUB_TOKEN,
      baseUrl: process.env.GITHUB_API_URL,
    });
  }
  const common = {
    client,
    repository: required('GITHUB_REPOSITORY'),
    factoryBot: `${required('FACTORY_APP_SLUG')}[bot]`,
    defaultBranch: required('DEFAULT_BRANCH'),
    statePath:
      process.env.STATE_PATH ?? 'docs/sprints/001-agent-db-canonical-implementation/state.json',
  };
  if (mode === 'resolve' || mode === 'execute') {
    const event = JSON.parse(await readFile(required('GITHUB_EVENT_PATH'), 'utf8'));
    if (mode === 'resolve') {
      const resolved = await resolveFixRequest({
        ...common,
        event,
        actor: required('GITHUB_ACTOR'),
      });
      const identity = parseFactoryBranch(resolved.sourcePull.head.ref);
      output('issue_number', resolved.issue.number);
      output('source_pr', resolved.sourcePull.number);
      output('source_run', identity.run);
      output('source_attempt', identity.attempt);
      return;
    }
    const result = await executeFix({
      ...common,
      event,
      actor: required('GITHUB_ACTOR'),
      workflow: required('FACTORY_WORKFLOW'),
      attestationPath: required('SOURCE_ATTESTATION'),
    });
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  if (mode === 'capture') {
    const repair = await captureRepairContext({
      ...common,
      sourcePrNumber: numberEnv('REPAIR_PR_NUMBER'),
      commandCommentId: numberEnv('REPAIR_COMMENT_ID'),
      markerCommentId: numberEnv('REPAIR_MARKER_COMMENT_ID'),
      issueNumber: numberEnv('ISSUE_NUMBER'),
      attestationPath: required('SOURCE_ATTESTATION'),
      evaluationPath: process.env.SOURCE_EVALUATION || null,
      outputPath: required('REPAIR_OUTPUT'),
      expectedCommandDigest: required('REPAIR_COMMAND_SHA256'),
      expectedTokenDigest: required('REPAIR_DISPATCH_TOKEN_SHA256'),
    });
    process.stdout.write(`${JSON.stringify(repair)}\n`);
    return;
  }
  if (mode === 'close-check') {
    const result = await checkRepairClose({
      ...common,
      sourcePrNumber: numberEnv('SOURCE_PR_NUMBER'),
      issueNumber: numberEnv('ISSUE_NUMBER'),
      attestationPath: required('SOURCE_ATTESTATION'),
    });
    output('authorized', result.authorized);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  if (mode === 'superseded-check') {
    const superseded = await isSupersededSource({
      ...common,
      sourcePrNumber: numberEnv('SOURCE_PR_NUMBER'),
      issueNumber: numberEnv('ISSUE_NUMBER'),
      sourceRun: required('SOURCE_RUN'),
      sourceAttempt: required('SOURCE_ATTEMPT'),
    });
    output('superseded', superseded);
    if (superseded) throw new Error('Factory source was superseded by an authorized /fix');
    return;
  }
  if (mode === 'reopened-check') {
    const reopened = await pullWasReopened(
      client,
      common.repository,
      numberEnv('SOURCE_PR_NUMBER'),
    );
    output('reopened', reopened);
    if (reopened) throw new Error('Reopened Factory pull requests cannot be trusted');
    return;
  }
  throw new Error(
    'expected resolve, execute, capture, close-check, superseded-check, or reopened-check',
  );
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
