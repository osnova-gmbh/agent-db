import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateCandidateMetadata, verifyCandidatePackage } from './package-candidate.mjs';
import { validateValidationReport } from './validation-report.mjs';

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

function uniqueByGeneration(values, label) {
  const map = new Map();
  for (const value of values) {
    invariant(!map.has(value.generation), `duplicate ${label} for generation ${value.generation}`);
    map.set(value.generation, value);
  }
  return map;
}

export function selectValidatedCandidate({ candidateRoot, reportRoot }) {
  const candidates = filesNamed(resolve(candidateRoot), 'candidate.json').map((path) => {
    const directory = dirname(path);
    const metadata = verifyCandidatePackage(directory);
    invariant(
      basename(directory) ===
        `codex-candidate-${metadata.workflowRun}-${metadata.workflowAttempt}-g${metadata.generation}`,
      `candidate artifact identity does not bind generation ${metadata.generation}`,
    );
    return { directory, ...metadata };
  });
  const reports = filesNamed(resolve(reportRoot), 'validation-report.json').map((path) => {
    const report = JSON.parse(readFileSync(path, 'utf8'));
    validateValidationReport(report);
    invariant(
      basename(dirname(path)) ===
        `codex-validation-${report.workflowRun}-${report.workflowAttempt}-g${report.generation}`,
      `validation artifact identity does not bind generation ${report.generation}`,
    );
    return { path, ...report };
  });
  invariant(candidates.length > 0, 'no candidate metadata found');
  const candidateByGeneration = uniqueByGeneration(candidates, 'candidate');
  const reportByGeneration = uniqueByGeneration(reports, 'validation report');
  const generations = [...candidateByGeneration.keys()].sort((a, b) => a - b);
  invariant(
    generations.every((generation, index) => generation === index),
    'candidate generations are not contiguous from zero',
  );
  invariant(
    reports.length === candidates.length,
    'candidate and validation report generations are incomplete',
  );
  const first = candidateByGeneration.get(0);
  for (const generation of generations) {
    const candidate = candidateByGeneration.get(generation);
    const report = reportByGeneration.get(generation);
    validateCandidateMetadata(candidate);
    invariant(report, `missing validation report for generation ${generation}`);
    invariant(
      candidate.baseSha === first.baseSha && candidate.workflowRun === first.workflowRun,
      'candidate generations mix immutable run identity',
    );
    invariant(
      report.baseSha === candidate.baseSha &&
        report.patchSha256 === candidate.patchSha256 &&
        report.generation === candidate.generation &&
        report.candidateKind === candidate.candidateKind &&
        report.workflowRun === candidate.workflowRun,
      `validation report does not bind generation ${generation}`,
    );
    if (generation > 0) {
      invariant(
        candidate.priorPatchSha256 === candidateByGeneration.get(generation - 1).patchSha256,
        `candidate generation ${generation} breaks the patch chain`,
      );
    }
  }
  const passed = generations.filter((generation) => {
    const report = reportByGeneration.get(generation);
    return (
      report.failedGate === null &&
      report.entries.length === 8 &&
      report.entries.every((entry) => entry.status === 'passed')
    );
  });
  invariant(passed.length === 1, 'exactly one generation must have completed validation');
  const selectedGeneration = passed[0];
  invariant(
    selectedGeneration === generations.at(-1),
    'a candidate was generated after successful validation',
  );
  for (let generation = 0; generation < selectedGeneration; generation += 1) {
    const report = reportByGeneration.get(generation);
    invariant(
      report.failedGate !== null && report.repairable === true,
      `generation ${generation} was repaired without a repairable failure`,
    );
  }
  return {
    candidate: candidateByGeneration.get(selectedGeneration),
    report: reportByGeneration.get(selectedGeneration),
  };
}

export function writeSelection({ candidateRoot, reportRoot, outputDirectory }) {
  const selected = selectValidatedCandidate({ candidateRoot, reportRoot });
  mkdirSync(outputDirectory, { recursive: true });
  for (const name of ['change.patch', 'base-sha', 'implementation-summary.md', 'candidate.json']) {
    copyFileSync(join(selected.candidate.directory, name), join(outputDirectory, name));
  }
  copyFileSync(selected.report.path, join(outputDirectory, 'validation-report.json'));
  const selection = {
    version: 1,
    generation: selected.candidate.generation,
    baseSha: selected.candidate.baseSha,
    patchSha256: selected.candidate.patchSha256,
    workflowRun: selected.candidate.workflowRun,
    candidateWorkflowAttempt: selected.candidate.workflowAttempt,
    validationWorkflowAttempt: selected.report.workflowAttempt,
    sourceArtifactDirectory: basename(selected.candidate.directory),
  };
  writeFileSync(join(outputDirectory, 'selection.json'), `${JSON.stringify(selection, null, 2)}\n`);
  return selection;
}

function option(name) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

function main() {
  const selection = writeSelection({
    candidateRoot: option('candidates'),
    reportRoot: option('reports'),
    outputDirectory: option('out'),
  });
  const githubOutput = option('github-output');
  if (githubOutput) {
    writeFileSync(
      githubOutput,
      `generation=${selection.generation}\nbase_sha=${selection.baseSha}\n`,
      { flag: 'a' },
    );
  } else {
    process.stdout.write(`${JSON.stringify(selection)}\n`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exitCode = 1;
  }
}
