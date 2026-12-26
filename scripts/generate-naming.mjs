// Writes contracts/naming/agentdb-naming.json from the naming module (T2144).
// `--check` fails when the committed file differs; CI runs it through check:generated-contracts.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAMING_RULES } from '../packages/deployment/src/docker/naming.ts';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const NAMING_RULES_PATH = 'contracts/naming/agentdb-naming.json';

export function renderNamingRules() {
  return (
    JSON.stringify(
      {
        $comment:
          'Generated from packages/deployment/src/docker/naming.ts by scripts/generate-naming.mjs. Do not edit.',
        ...NAMING_RULES,
      },
      null,
      2,
    ) + '\n'
  );
}

export function checkNamingRules(root = repoRoot) {
  const committed = readFileSync(join(root, NAMING_RULES_PATH), 'utf8');
  if (committed !== renderNamingRules()) {
    throw new Error(
      `${NAMING_RULES_PATH} drifted from the naming module; run node scripts/generate-naming.mjs`,
    );
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  if (process.argv.includes('--check')) {
    checkNamingRules();
    process.stdout.write(`${NAMING_RULES_PATH} matches the naming module\n`);
  } else {
    writeFileSync(join(repoRoot, NAMING_RULES_PATH), renderNamingRules());
    process.stdout.write(`wrote ${NAMING_RULES_PATH}\n`);
  }
}
