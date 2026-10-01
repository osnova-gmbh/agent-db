import { fileURLToPath } from 'node:url';
import { dockerBin, runCommand } from './compose.mjs';

export const MINIO_IMAGE = 'agentdb-minio:7aac2a2c5b7c';
let imageBuild;

// Build once per test process. Docker verifies the remote archive checksum and
// caches the immutable source/base layers across independent fixture processes.
export function ensureMinioImage() {
  imageBuild ??= runCommand(
    dockerBin(),
    ['build', '-t', MINIO_IMAGE, fileURLToPath(new URL('../infra/minio', import.meta.url))],
    { timeoutMs: 600_000 },
  ).catch((error) => {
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
