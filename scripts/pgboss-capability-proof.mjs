import { fileURLToPath } from 'node:url';
import {
  closeProofContext,
  createProofContext,
  prepareProofContext,
} from './pgboss-proof/context.mjs';
import { runProofScenarios } from './pgboss-proof/scenarios.mjs';

export async function runPgBossCapabilityProof() {
  const ctx = await createProofContext();
  try {
    const versionsAndTopology = await prepareProofContext(ctx);
    const scenarios = await runProofScenarios(ctx);
    return { ...versionsAndTopology, ...scenarios };
  } finally {
    await closeProofContext(ctx);
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()
) {
  const evidence = await runPgBossCapabilityProof();
  process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
}
