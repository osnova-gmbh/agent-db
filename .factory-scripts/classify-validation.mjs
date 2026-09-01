import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { VALIDATION_GATES, validateValidationReport } from './validation-report.mjs';

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

export function classifyValidationJob({
  generation,
  candidateOutcome,
  dependenciesOutcome,
  report,
}) {
  invariant(
    Number.isInteger(generation) && generation >= 0 && generation <= 2,
    'invalid generation',
  );
  let result = {
    passed: false,
    repairable: false,
    failedGate: 'missing-artifact',
    failureCategory: 'infrastructure',
  };
  if (candidateOutcome !== 'success') {
    result.failedGate = 'candidate-integrity';
  } else if (dependenciesOutcome !== 'success') {
    result.failedGate = 'dependency-preparation';
  } else if (report) {
    validateValidationReport(report);
    invariant(report.generation === generation, 'validation report generation mismatch');
    const passed =
      report.failedGate === null &&
      report.entries.length === VALIDATION_GATES.length &&
      report.entries.every((entry) => entry.status === 'passed');
    result = passed
      ? {
          passed: true,
          repairable: false,
          failedGate: 'none',
          failureCategory: 'none',
        }
      : {
          passed: false,
          repairable: report.repairable === true,
          failedGate: report.failedGate ?? 'missing-artifact',
          failureCategory: report.failureCategory ?? 'infrastructure',
        };
  }
  const disposition = result.passed
    ? 'select'
    : result.repairable && generation < 2
      ? 'repair'
      : result.repairable
        ? 'exhausted'
        : 'terminal';
  return {
    ...result,
    disposition,
    jobSucceeds: disposition === 'select' || disposition === 'repair',
  };
}

function option(name, argv = process.argv.slice(2)) {
  const prefix = `--${name}=`;
  return argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

function main(argv = process.argv.slice(2)) {
  const reportPath = option('report', argv);
  const outputPath = option('github-output', argv);
  const report = reportPath ? JSON.parse(readFileSync(reportPath, 'utf8')) : null;
  const result = classifyValidationJob({
    generation: Number(option('generation', argv)),
    candidateOutcome: option('candidate', argv),
    dependenciesOutcome: option('dependencies', argv),
    report,
  });
  const output = [
    `passed=${result.passed}`,
    `repairable=${result.repairable}`,
    `failed_gate=${result.failedGate}`,
    `failure_category=${result.failureCategory}`,
    `disposition=${result.disposition}`,
  ].join('\n');
  if (outputPath) writeFileSync(outputPath, `${output}\n`, { flag: 'a' });
  else process.stdout.write(`${output}\n`);
  if (!result.jobSucceeds) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exitCode = 1;
  }
}
