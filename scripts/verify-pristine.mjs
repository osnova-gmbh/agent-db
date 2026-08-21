export {
  PRISTINE_STEPS,
  loadGateManifest,
  runGateVerification as runPristineVerification,
} from './verify-gates.mjs';

import { fileURLToPath } from 'node:url';
import { runGateVerification } from './verify-gates.mjs';

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  runGateVerification().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  });
}
