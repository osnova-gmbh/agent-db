import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dockerBin, runCommand } from './compose.mjs';

export const MINIO_IMAGE = 'agentdb-minio:7aac2a2c5b7c';
const revision = '7aac2a2c5b7c882e68c1ce017d8256be2feea27f';
const recipeLabel = 'io.agentdb.fixture.recipe-sha256';
let imageBuild;

/** @param {Record<string, string> | null} labels @param {string} recipe @returns {boolean} */
export function matchesMinioRecipe(labels, recipe) {
  return (
    labels?.[recipeLabel] === recipe && labels?.['org.opencontainers.image.revision'] === revision
  );
}

async function prepareMinioImage() {
  const directory = fileURLToPath(new URL('../infra/minio', import.meta.url));
  const recipe = createHash('sha256')
    .update(await readFile(new URL('../infra/minio/Dockerfile', import.meta.url)))
    .digest('hex');
  try {
    const inspected = await runCommand(
      dockerBin(),
      ['image', 'inspect', '--format', '{{json .Config.Labels}}', MINIO_IMAGE],
      { timeoutMs: 30_000 },
    );
    if (matchesMinioRecipe(JSON.parse(inspected.stdout), recipe)) return inspected;
  } catch {
    console.info('MinIO fixture image is unavailable; building from the pinned source.');
  }
  return runCommand(
    dockerBin(),
    ['build', '--label', `${recipeLabel}=${recipe}`, '-t', MINIO_IMAGE, directory],
    { timeoutMs: 600_000 },
  );
}

// Reuse only an image matching both the immutable source and current build recipe.
export function ensureMinioImage() {
  imageBuild ??= prepareMinioImage().catch((error) => {
    imageBuild = undefined;
    throw error;
  });
  return imageBuild;
}

if (process.argv[1]?.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  ensureMinioImage().then(
    () => process.stdout.write(`MinIO fixture image ready: ${MINIO_IMAGE}\n`),
    (error) => {
      process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
      process.exitCode = 1;
    },
  );
}
