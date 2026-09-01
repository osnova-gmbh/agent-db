import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateValidationReport } from './validation-report.mjs';

export const TERMINAL_REPORT_VERSION = 1;
export const MAX_TERMINAL_REPORT_BYTES = 32 * 1024;
export const FACTORY_WORKFLOW_PATH = '.github/workflows/codex-factory.yml';

const SHA = /^[a-f0-9]{40}$/;
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const CONCLUSIONS = new Set([
  'policy-rejected',
  'non-repairable',
  'exhausted',
  'repair-failed',
  'missing-artifact',
  'infrastructure',
]);

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

function filesNamed(root, name) {
  const result = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) result.push(...filesNamed(path, name));
    else if (entry.isFile() && entry.name === name) result.push(path);
  }
  return result;
}

export function createTerminalReport({
  repository,
  issueNumber,
  dispatchToken,
  factoryRun,
  factoryAttempt,
  factoryWorkflowSha,
  candidateBaseSha,
  conclusion,
  failedGate,
  reports = [],
  createdAt = new Date().toISOString(),
}) {
  const attempts = reports
    .map((report) => {
      validateValidationReport(report);
      return {
        generation: report.generation,
        candidateKind: report.candidateKind,
        baseSha: report.baseSha,
        patchSha256: report.patchSha256,
        workflowRun: report.workflowRun,
        workflowAttempt: report.workflowAttempt,
        status: report.failedGate === null ? 'passed' : 'failed',
        failedGate: report.failedGate,
        failureCategory: report.failureCategory,
        repairable: report.repairable,
      };
    })
    .sort((a, b) => a.generation - b.generation);
  const report = {
    version: TERMINAL_REPORT_VERSION,
    terminalFailure: true,
    repository,
    issueNumber: Number(issueNumber),
    dispatchToken: dispatchToken || null,
    factoryWorkflowPath: FACTORY_WORKFLOW_PATH,
    factoryRun: String(factoryRun),
    factoryAttempt: Number(factoryAttempt),
    factoryWorkflowSha,
    candidateBaseSha,
    conclusion,
    failedGate,
    attempts,
    createdAt,
  };
  validateTerminalReport(report);
  return report;
}

export function validateTerminalReport(report) {
  invariant(
    report?.version === TERMINAL_REPORT_VERSION && report.terminalFailure === true,
    'invalid terminal report version',
  );
  invariant(/^[^/\s]+\/[^/\s]+$/.test(report.repository), 'invalid terminal repository');
  invariant(
    Number.isInteger(report.issueNumber) && report.issueNumber > 0,
    'invalid terminal issue',
  );
  invariant(
    report.dispatchToken === null || TOKEN.test(report.dispatchToken),
    'invalid terminal dispatch token',
  );
  invariant(report.factoryWorkflowPath === FACTORY_WORKFLOW_PATH, 'invalid factory workflow path');
  invariant(/^[1-9][0-9]*$/.test(report.factoryRun), 'invalid terminal factory run');
  invariant(
    Number.isInteger(report.factoryAttempt) && report.factoryAttempt > 0,
    'invalid terminal factory attempt',
  );
  invariant(
    SHA.test(report.factoryWorkflowSha) && SHA.test(report.candidateBaseSha),
    'terminal report requires full Git SHAs',
  );
  invariant(CONCLUSIONS.has(report.conclusion), 'invalid terminal conclusion');
  invariant(
    typeof report.failedGate === 'string' &&
      report.failedGate.length > 0 &&
      report.failedGate.length <= 100,
    'invalid failed gate',
  );
  invariant(
    Array.isArray(report.attempts) && report.attempts.length <= 3,
    'invalid terminal attempts',
  );
  invariant(
    report.attempts.every((attempt, index) => attempt.generation === index),
    'terminal attempts are not contiguous',
  );
  invariant(
    report.attempts.every(
      (attempt) =>
        attempt.baseSha === report.candidateBaseSha &&
        attempt.candidateKind === (attempt.generation === 0 ? 'initial' : 'repaired') &&
        /^[a-f0-9]{64}$/.test(attempt.patchSha256) &&
        attempt.workflowRun === report.factoryRun &&
        Number.isInteger(attempt.workflowAttempt) &&
        attempt.workflowAttempt > 0 &&
        ['passed', 'failed'].includes(attempt.status) &&
        (attempt.status === 'passed'
          ? attempt.failedGate === null &&
            attempt.failureCategory === null &&
            attempt.repairable === null
          : typeof attempt.failedGate === 'string' &&
            attempt.failedGate.length > 0 &&
            typeof attempt.failureCategory === 'string' &&
            typeof attempt.repairable === 'boolean'),
    ),
    'terminal attempt is incomplete',
  );
  invariant(
    report.attempts
      .slice(0, -1)
      .every((attempt) => attempt.status === 'failed' && attempt.repairable === true),
    'terminal attempts contain an impossible generation transition',
  );
  const finalAttempt = report.attempts.at(-1);
  if (report.conclusion === 'policy-rejected') {
    invariant(
      report.attempts.length === 0 && report.failedGate === 'workflow-patch',
      'policy rejection must identify a workflow patch without validation attempts',
    );
  }
  if (report.conclusion === 'exhausted') {
    invariant(
      report.attempts.length === 3 &&
        finalAttempt.generation === 2 &&
        finalAttempt.status === 'failed' &&
        finalAttempt.repairable === true,
      'exhausted terminal report requires all three failed generations',
    );
    invariant(
      report.attempts[0].repairable === true &&
        report.attempts[1].repairable === true &&
        report.failedGate === finalAttempt.failedGate,
      'exhausted terminal report has an impossible repair history',
    );
  }
  if (report.conclusion === 'non-repairable') {
    invariant(
      report.attempts.length > 0 &&
        finalAttempt.status === 'failed' &&
        finalAttempt.repairable === false &&
        report.failedGate === finalAttempt.failedGate,
      'non-repairable terminal report has inconsistent failure evidence',
    );
  }
  if (report.conclusion === 'repair-failed') {
    invariant(
      [1, 2].includes(report.attempts.length) &&
        report.attempts.every(
          (attempt) => attempt.status === 'failed' && attempt.repairable === true,
        ) &&
        report.failedGate === `repair-generation-${report.attempts.length}`,
      'repair failure requires prior repairable evidence',
    );
  }
  if (report.conclusion === 'infrastructure' && report.attempts.length > 0) {
    invariant(
      finalAttempt.status === 'passed' ||
        (finalAttempt.status === 'failed' &&
          finalAttempt.repairable === false &&
          finalAttempt.failureCategory === 'infrastructure' &&
          report.failedGate === finalAttempt.failedGate),
      'infrastructure terminal report has inconsistent attempt evidence',
    );
  }
  invariant(
    Buffer.byteLength(serialize(report)) <= MAX_TERMINAL_REPORT_BYTES,
    'terminal report exceeds 32 KiB',
  );
  return report;
}

export function loadValidationReports(root) {
  if (!root) return [];
  const reports = [];
  for (const path of filesNamed(resolve(root), 'validation-report.json')) {
    try {
      const report = JSON.parse(readFileSync(path, 'utf8'));
      validateValidationReport(report);
      reports.push(report);
    } catch {
      // Invalid or incomplete validation evidence is represented as missing.
    }
  }
  return reports;
}

function option(name) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

function main() {
  const output = option('out');
  const report = createTerminalReport({
    repository: option('repository'),
    issueNumber: Number(option('issue')),
    dispatchToken: option('dispatch-token'),
    factoryRun: option('run'),
    factoryAttempt: Number(option('attempt')),
    factoryWorkflowSha: option('workflow-sha'),
    candidateBaseSha: option('base'),
    conclusion: option('conclusion'),
    failedGate: option('failed-gate'),
    reports: loadValidationReports(option('reports')),
  });
  writeFileSync(output, serialize(report));
}

function serialize(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exitCode = 1;
  }
}
