/**
 * Build the AgentDb PostgreSQL image and service image for one clean commit, once.
 *
 *   node scripts/build-release-images.mjs --version X.Y.Z [--registry REGISTRY/OWNER] [--out DIR]
 *     [--platform linux/amd64|linux/arm64]
 *
 * Each image is written as an OCI archive (DIR/<image>.oci.tar) with a max-mode
 * BuildKit provenance attestation, OCI labels for the commit and version, and
 * timestamps clamped to the commit time (SOURCE_DATE_EPOCH). The archive is then
 * loaded into the local Docker engine as <registry>/<image>:<commit>, its PQ TLS
 * fingerprint is measured, and DIR/agentdb-images.json records the digest that
 * pushing that archive produces. Nothing is pushed: publishing copies these exact
 * archives (docs/operations.md#release-images).
 *
 * --platform defaults to the host platform. Each platform is built and verified natively
 * (no QEMU); .github/workflows/images.yml assembles the per-platform archives into one
 * multi-arch OCI index with scripts/assemble-oci-index.mjs.
 *
 * AGENTDB_BUILD_CA=<pem> passes a TLS-intercepting proxy's CA as a build secret.
 * AGENTDB_BUILDX_BUILDER selects a buildx builder that supports the OCI exporter.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGE_NAMES } from './image-manifest.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const docker = process.env.AGENTDB_DOCKER_BIN || 'docker';
const run = (program, args, options = {}) =>
  (
    execFileSync(program, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    }) ?? ''
  ).trim();

export const BUILDS = {
  postgres: { context: 'infra/postgres', dockerfile: 'infra/postgres/Dockerfile' },
  service: { context: '.', dockerfile: 'infra/service/Dockerfile' },
};

export const PLATFORMS = ['linux/amd64', 'linux/arm64'];

/** The release platform of this machine, or an error when it is not a release platform. */
export function hostPlatform(arch = process.arch) {
  const platform = { x64: 'linux/amd64', arm64: 'linux/arm64' }[arch];
  if (!platform)
    throw new Error(`No release platform for host architecture ${arch}; pass --platform.`);
  return platform;
}

export function buildArgs({
  key,
  commit,
  version,
  epoch,
  registry,
  archive,
  ca,
  builder,
  platform = hostPlatform(),
}) {
  if (!PLATFORMS.includes(platform))
    throw new Error(`platform must be one of ${PLATFORMS.join(', ')} (got ${platform}).`);
  const { context, dockerfile } = BUILDS[key];
  const name = `${registry}/${IMAGE_NAMES[key]}`;
  const labels = {
    'org.opencontainers.image.revision': commit,
    'org.opencontainers.image.version': version,
    'org.opencontainers.image.source': 'https://github.com/osnova-gmbh/agent-db',
    'org.opencontainers.image.title': IMAGE_NAMES[key],
    'org.opencontainers.image.created': new Date(epoch * 1000).toISOString(),
  };
  return [
    'buildx',
    'build',
    ...(builder ? ['--builder', builder] : []),
    '--platform',
    platform,
    '--provenance',
    'mode=max',
    '--build-arg',
    `SOURCE_DATE_EPOCH=${epoch}`,
    ...Object.entries(labels).flatMap(([label, value]) => ['--label', `${label}=${value}`]),
    ...(ca ? ['--secret', `id=proxy_ca,src=${ca}`] : []),
    '--output',
    `type=oci,dest=${archive},name=${name}:${commit},rewrite-timestamp=true`,
    '-f',
    dockerfile,
    context,
  ];
}

function options(argv) {
  const parsed = {
    registry: 'ghcr.io/osnova-gmbh',
    out: join(root, '.release-images'),
    platform: hostPlatform(),
  };
  for (let index = 0; index < argv.length; index += 2) {
    const key = {
      '--version': 'version',
      '--registry': 'registry',
      '--out': 'out',
      '--platform': 'platform',
    }[argv[index]];
    if (!key || !argv[index + 1]) throw new Error('Unknown or incomplete ' + argv[index]);
    parsed[key] = argv[index + 1];
  }
  if (!PLATFORMS.includes(parsed.platform))
    throw new Error(`--platform must be one of ${PLATFORMS.join(', ')}.`);
  if (!parsed.version) throw new Error('--version is required');
  return parsed;
}

function main(argv) {
  const { version, registry, out, platform } = options(argv);
  const commit = run('git', ['rev-parse', 'HEAD']);
  if (run('git', ['status', '--porcelain=v1', '--untracked-files=normal']))
    throw new Error('Build release images from a clean checkout of the commit.');
  const epoch = Number(run('git', ['log', '-1', '--format=%ct', commit]));
  const dir = resolve(out);
  mkdirSync(dir, { recursive: true });
  const references = {};
  for (const key of Object.keys(BUILDS)) {
    const archive = join(dir, `${key}.oci.tar`);
    process.stderr.write(`Building ${IMAGE_NAMES[key]} for ${commit} (${platform})\n`);
    run(
      docker,
      buildArgs({
        key,
        commit,
        version,
        epoch,
        registry,
        archive,
        platform,
        ca: process.env.AGENTDB_BUILD_CA,
        builder: process.env.AGENTDB_BUILDX_BUILDER,
      }),
      { stdio: ['ignore', 'inherit', 'inherit'] },
    );
    run(docker, ['load', '-i', archive], { stdio: ['ignore', 'inherit', 'inherit'] });
    references[key] = `${registry}/${IMAGE_NAMES[key]}:${commit}`;
    const label = run(docker, [
      'image',
      'inspect',
      '--format',
      '{{index .Config.Labels "org.opencontainers.image.revision"}}',
      references[key],
    ]);
    if (label !== commit) throw new Error(`Loaded ${references[key]} is not from ${commit}.`);
  }
  const fingerprint = join(dir, 'pq-tls.json');
  run(process.execPath, [
    join(root, 'scripts/pq-tls-fingerprint.mjs'),
    '--postgres-image',
    references.postgres,
    '--service-image',
    references.service,
    '--out',
    fingerprint,
  ]);
  run(process.execPath, [
    join(root, 'scripts/image-manifest.mjs'),
    '--commit',
    commit,
    '--version',
    version,
    '--registry',
    registry,
    '--postgres-oci',
    join(dir, 'postgres.oci.tar'),
    '--service-oci',
    join(dir, 'service.oci.tar'),
    '--fingerprint',
    fingerprint,
    '--out',
    join(dir, 'agentdb-images.json'),
  ]);
  process.stdout.write(readFileSync(join(dir, 'agentdb-images.json'), 'utf8'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2));
