import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { validateRepairEvaluation } from './factory-fix-core.mjs';

export async function validateFiles(repairPath, evaluationPath) {
  const [repair, evaluation] = await Promise.all(
    [repairPath, evaluationPath].map(async (path) => JSON.parse(await readFile(path, 'utf8'))),
  );
  return validateRepairEvaluation(repair, evaluation);
}

const isMain =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const [repairPath, evaluationPath] = process.argv.slice(2);
  if (!repairPath || !evaluationPath) {
    console.error('usage: validate-repair-evaluation.mjs <repair.json> <evaluation.json>');
    process.exitCode = 1;
  } else {
    validateFiles(repairPath, evaluationPath).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
