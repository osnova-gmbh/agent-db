// Compares docs/openapi.json with the committed baseline docs/openapi.baseline.json.
// After an accepted release, refresh the baseline: cp docs/openapi.json docs/openapi.baseline.json
// An intentional break needs an entry in docs/openapi-compat-allowlist.json
// ({"allow":[{"change":"<finding text>","reason":"<why>"}]}).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllowlist, findBreakingChanges } from './openapi-compat.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function checkOpenapiCompat(root = repoRoot) {
  const baseline = readJson(join(root, 'docs/openapi.baseline.json'));
  const current = readJson(join(root, 'docs/openapi.json'));
  const allowPath = join(root, 'docs/openapi-compat-allowlist.json');
  const allowlist = existsSync(allowPath) ? readJson(allowPath) : { allow: [] };
  const findings = findBreakingChanges(baseline, current);
  const { blocking, problems } = applyAllowlist(findings, allowlist);
  return { findings, blocking, problems };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const { findings, blocking, problems } = checkOpenapiCompat();
    for (const line of [...blocking.map((b) => `BREAKING ${b}`), ...problems]) console.error(line);
    if (blocking.length > 0 || problems.length > 0) process.exit(1);
    console.log(`OpenAPI compatible with baseline (${findings.length} allowlisted break(s)).`);
  } catch (error) {
    console.error(`OpenAPI compatibility check failed: ${error.message}`);
    process.exit(1);
  }
}
