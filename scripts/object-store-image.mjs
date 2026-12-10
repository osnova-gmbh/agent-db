import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dockerBin, runCommand } from './compose.mjs';

export const OBJECT_STORE_IMAGE = 'agentdb-versitygw:830eaa9e09dc';
const revision = '830eaa9e09dc69ac2c9305d27bc1682d264f83c9';
const recipeLabel = 'io.agentdb.fixture.recipe-sha256';
const RECIPE_FILES = ['Dockerfile', 'entrypoint.sh'];
let imageBuild;

/** @param {Record<string, string> | null} labels @param {string} recipe @returns {boolean} */
export function matchesObjectStoreRecipe(labels, recipe) {
  return (
    labels?.[recipeLabel] === recipe && labels?.['org.opencontainers.image.revision'] === revision
  );
}

async function prepareObjectStoreImage() {
  const directory = fileURLToPath(new URL('../infra/versitygw', import.meta.url));
  const hash = createHash('sha256');
  for (const file of RECIPE_FILES) {
    hash.update(await readFile(new URL(`../infra/versitygw/${file}`, import.meta.url)));
  }
  const recipe = hash.digest('hex');
  try {
    const inspected = await runCommand(
      dockerBin(),
      ['image', 'inspect', '--format', '{{json .Config.Labels}}', OBJECT_STORE_IMAGE],
      { timeoutMs: 30_000 },
    );
    if (matchesObjectStoreRecipe(JSON.parse(inspected.stdout), recipe)) return inspected;
  } catch {
    console.info('versitygw object-store image is unavailable; building from the pinned source.');
  }
  return runCommand(
    dockerBin(),
    ['build', '--label', `${recipeLabel}=${recipe}`, '-t', OBJECT_STORE_IMAGE, directory],
    { timeoutMs: 600_000 },
  );
}

// Reuse only an image matching both the immutable source and current build recipe.
export function ensureObjectStoreImage() {
  imageBuild ??= prepareObjectStoreImage().catch((error) => {
    imageBuild = undefined;
    throw error;
  });
  return imageBuild;
}

if (process.argv[1]?.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  ensureObjectStoreImage().then(
    () => process.stdout.write(`versitygw object-store image ready: ${OBJECT_STORE_IMAGE}\n`),
    (error) => {
      process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
      process.exitCode = 1;
    },
  );
}
