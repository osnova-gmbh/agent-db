import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dockerBin, runCommand } from './compose.mjs';

export const S3_TEST_SERVER_IMAGE = 'agentdb-s3-test-server:830eaa9e09dc';
const revision = '830eaa9e09dc69ac2c9305d27bc1682d264f83c9';
const recipeLabel = 'io.agentdb.fixture.recipe-sha256';
const recipeDirectory = new URL('../tests/fixtures/s3-server/', import.meta.url);
const recipeFiles = ['Dockerfile', 'entrypoint.sh'];
let imageBuild;

/** @param {Record<string, string> | null} labels @param {string} recipe @returns {boolean} */
export function matchesS3TestServerRecipe(labels, recipe) {
  return (
    labels?.[recipeLabel] === recipe && labels?.['org.opencontainers.image.revision'] === revision
  );
}

async function recipeDigest() {
  const hash = createHash('sha256');
  for (const file of recipeFiles) {
    hash.update(`${file}\0`);
    hash.update(await readFile(new URL(file, recipeDirectory)));
  }
  return hash.digest('hex');
}

async function prepareS3TestServerImage() {
  const recipe = await recipeDigest();
  try {
    const inspected = await runCommand(
      dockerBin(),
      ['image', 'inspect', '--format', '{{json .Config.Labels}}', S3_TEST_SERVER_IMAGE],
      { timeoutMs: 30_000 },
    );
    if (matchesS3TestServerRecipe(JSON.parse(inspected.stdout), recipe)) return inspected;
  } catch {
    console.info('S3 test server image is unavailable; building from the pinned source.');
  }
  return runCommand(
    dockerBin(),
    [
      'build',
      ...(process.env.AGENTDB_GO_PROXY_DIR
        ? ['--build-context', `go_proxy=${process.env.AGENTDB_GO_PROXY_DIR}`]
        : []),
      ...(process.env.AGENTDB_BUILD_CA
        ? ['--secret', `id=proxy_ca,src=${process.env.AGENTDB_BUILD_CA}`]
        : []),
      '--label',
      `${recipeLabel}=${recipe}`,
      '-t',
      S3_TEST_SERVER_IMAGE,
      fileURLToPath(recipeDirectory),
    ],
    { timeoutMs: 900_000 },
  );
}

// Reuse only an image matching both the immutable source and current build recipe.
export function ensureS3TestServerImage() {
  imageBuild ??= prepareS3TestServerImage().catch((error) => {
    imageBuild = undefined;
    throw error;
  });
  return imageBuild;
}

if (process.argv[1]?.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  ensureS3TestServerImage().then(
    () => process.stdout.write(`S3 test server image ready: ${S3_TEST_SERVER_IMAGE}\n`),
    (error) => {
      process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
      process.exitCode = 1;
    },
  );
}
