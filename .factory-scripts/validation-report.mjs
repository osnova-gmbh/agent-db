import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const REPORT_VERSION = 1;
export const MAX_REPORT_BYTES = 32 * 1024;
export const FAILED_TAIL_BYTES = 4 * 1024;
export const PASSED_TAIL_BYTES = 512;
export const CANDIDATE_FAILURE_EXIT = 64;
export const VALIDATION_GATES = Object.freeze([
  'format:check',
  'lint',
  'build+test',
  'factory-controller-tests',
  'check:scope',
  'check:roles',
  'check:normative',
  'check:antisuppression',
]);

const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const CANDIDATE_KINDS = new Set(['initial', 'repaired']);
const REPAIRABLE_GATES = new Set(VALIDATION_GATES);

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export function redactValidationOutput(value) {
  return String(value ?? '')
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgres://REDACTED')
    .replace(
      /((?:["']?)(?:password|postgres_password|secret|token|api[_-]?key|_authToken)(?:["']?)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s"'`]+)/gi,
      '$1REDACTED',
    )
    .replace(/(["']?authorization["']?\s*:\s*["']?(?:bearer|basic)\s+)[^\s"'`]+/gi, '$1REDACTED')
    .replace(
      /\b(?:gh[oprsu]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]+)\b/g,
      'REDACTED',
    )
    .replace(
      /-----BEGIN [^-]+ PRIVATE KEY-----[\s\S]*?-----END [^-]+ PRIVATE KEY-----/g,
      'REDACTED_PRIVATE_KEY',
    );
}

export function utf8Tail(value, maxBytes) {
  const bytes = Buffer.from(String(value ?? ''));
  if (bytes.length <= maxBytes) return bytes.toString('utf8');
  let start = bytes.length - maxBytes;
  while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start += 1;
  return bytes.subarray(start).toString('utf8');
}

export function patchDigest(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function createValidationReport({
  baseSha,
  patchSha256,
  generation,
  candidateKind,
  workflowRun,
  workflowAttempt,
  startedAt = new Date().toISOString(),
}) {
  const report = {
    version: REPORT_VERSION,
    baseSha,
    patchSha256,
    generation: Number(generation),
    candidateKind,
    workflowRun: String(workflowRun),
    workflowAttempt: Number(workflowAttempt),
    startedAt,
    entries: [],
    failedGate: null,
    failureCategory: null,
    repairable: null,
  };
  validateValidationReport(report);
  return report;
}

export function recordValidationEntry(
  report,
  { id, category, command, exit, durationMs, stdout, stderr, execution, confirmationExit = null },
) {
  invariant(report.failedGate === null, 'validation report already contains a failure');
  const code = Number(exit);
  const passed = code === 0;
  const executionClass = execution ?? (passed ? 'candidate' : 'infrastructure');
  const confirmation =
    confirmationExit === null || confirmationExit === undefined ? null : Number(confirmationExit);
  const tail = passed ? PASSED_TAIL_BYTES : FAILED_TAIL_BYTES;
  report.entries.push({
    id,
    category,
    command,
    exit: code,
    durationMs: Number(durationMs),
    status: passed ? 'passed' : 'failed',
    execution: executionClass,
    confirmationExit: confirmation,
    evidence: {
      stdoutTail: utf8Tail(redactValidationOutput(stdout), tail),
      stderrTail: utf8Tail(redactValidationOutput(stderr), tail),
    },
  });
  if (!passed) {
    report.failedGate = id;
    const deterministic =
      executionClass === 'candidate' &&
      code === CANDIDATE_FAILURE_EXIT &&
      confirmation === CANDIDATE_FAILURE_EXIT;
    const infrastructure =
      executionClass !== 'candidate' ||
      (code === CANDIDATE_FAILURE_EXIT &&
        confirmation !== null &&
        ![0, CANDIDATE_FAILURE_EXIT].includes(confirmation));
    report.failureCategory = infrastructure
      ? 'infrastructure'
      : deterministic
        ? category
        : 'nondeterministic';
    report.repairable = REPAIRABLE_GATES.has(id) && deterministic;
  }
  validateValidationReport(report);
  return report;
}

export function validateValidationReport(report) {
  invariant(report?.version === REPORT_VERSION, 'invalid validation report version');
  invariant(SHA.test(String(report.baseSha)), 'invalid validation report base SHA');
  invariant(DIGEST.test(String(report.patchSha256)), 'invalid validation report patch digest');
  invariant(
    Number.isInteger(report.generation) && report.generation >= 0 && report.generation <= 2,
    'invalid validation report generation',
  );
  invariant(CANDIDATE_KINDS.has(report.candidateKind), 'invalid validation report candidate kind');
  invariant(/^[1-9][0-9]*$/.test(report.workflowRun), 'invalid validation report workflow run');
  invariant(
    Number.isInteger(report.workflowAttempt) && report.workflowAttempt > 0,
    'invalid validation report workflow attempt',
  );
  invariant(
    Array.isArray(report.entries) && report.entries.length <= 8,
    'invalid validation entries',
  );
  for (const [index, entry] of report.entries.entries()) {
    invariant(REPAIRABLE_GATES.has(entry.id), `unknown validation gate: ${entry.id}`);
    invariant(entry.id === VALIDATION_GATES[index], 'validation gates are not an ordered prefix');
    invariant(entry.category && entry.command, 'validation entry identity is missing');
    invariant(Number.isInteger(entry.exit), 'validation entry exit is invalid');
    invariant(
      Number.isFinite(entry.durationMs) && entry.durationMs >= 0,
      'validation duration is invalid',
    );
    invariant(
      entry.status === (entry.exit === 0 ? 'passed' : 'failed'),
      'validation entry status disagrees with exit',
    );
    invariant(
      entry.execution === 'candidate' || entry.execution === 'infrastructure',
      'validation execution class is invalid',
    );
    invariant(
      entry.confirmationExit === null || Number.isInteger(entry.confirmationExit),
      'validation confirmation exit is invalid',
    );
    invariant(
      entry.status === 'passed'
        ? entry.execution === 'candidate' && entry.confirmationExit === null
        : entry.execution === 'infrastructure'
          ? entry.confirmationExit === null
          : entry.exit === CANDIDATE_FAILURE_EXIT && Number.isInteger(entry.confirmationExit),
      'validation execution evidence is inconsistent',
    );
    invariant(
      typeof entry.evidence?.stdoutTail === 'string' &&
        typeof entry.evidence?.stderrTail === 'string',
      'validation evidence is invalid',
    );
  }
  const failures = report.entries.filter((entry) => entry.status === 'failed');
  invariant(failures.length <= 1, 'validation report has multiple failures');
  invariant(
    failures.length === 0 || report.entries.at(-1) === failures[0],
    'validation continued after a failed gate',
  );
  invariant(
    failures.length === 0
      ? report.failedGate === null && report.failureCategory === null && report.repairable === null
      : report.failedGate === failures[0].id &&
          typeof report.failureCategory === 'string' &&
          typeof report.repairable === 'boolean',
    'validation failure summary is inconsistent',
  );
  invariant(
    Buffer.byteLength(serialize(report)) <= MAX_REPORT_BYTES,
    'validation report exceeds 32 KiB',
  );
  return report;
}

export function writeValidationReport(path, report) {
  validateValidationReport(report);
  writeFileSync(path, serialize(report));
}

function serialize(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

function main(argv = process.argv.slice(2)) {
  const [operation, reportPath, ...args] = argv;
  if (operation === 'init') {
    const [baseSha, patchPath, generation, candidateKind, workflowRun, workflowAttempt] = args;
    writeValidationReport(
      reportPath,
      createValidationReport({
        baseSha,
        patchSha256: patchDigest(patchPath),
        generation: Number(generation),
        candidateKind,
        workflowRun,
        workflowAttempt: Number(workflowAttempt),
      }),
    );
    return;
  }
  if (operation === 'record') {
    const [
      id,
      category,
      command,
      exit,
      durationMs,
      stdoutPath,
      stderrPath,
      execution,
      confirmationExit,
      confirmationStdoutPath,
      confirmationStderrPath,
    ] = args;
    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    const confirmationOutput =
      confirmationStdoutPath &&
      confirmationStderrPath &&
      confirmationStdoutPath !== 'none' &&
      confirmationStderrPath !== 'none'
        ? {
            stdout: `\n--- deterministic confirmation ---\n${readFileSync(confirmationStdoutPath, 'utf8')}`,
            stderr: `\n--- deterministic confirmation ---\n${readFileSync(confirmationStderrPath, 'utf8')}`,
          }
        : { stdout: '', stderr: '' };
    recordValidationEntry(report, {
      id,
      category,
      command,
      exit: Number(exit),
      durationMs: Number(durationMs),
      stdout: `${readFileSync(stdoutPath, 'utf8')}${confirmationOutput.stdout}`,
      stderr: `${readFileSync(stderrPath, 'utf8')}${confirmationOutput.stderr}`,
      execution,
      confirmationExit:
        confirmationExit === '' || confirmationExit === 'none' ? null : Number(confirmationExit),
    });
    writeValidationReport(reportPath, report);
    return;
  }
  throw new Error('usage: validation-report.mjs <init|record> <report-path> ...');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exitCode = 1;
  }
}
