/**
 * Image manifest for one AgentDb commit: the digest of each released image and the
 * PQ TLS fingerprint measured on exactly those bytes. Consumers (cogit up --dev)
 * pull by digest from this file, never by tag.
 *
 *   node scripts/image-manifest.mjs --commit SHA --version X.Y.Z --registry REGISTRY/OWNER \
 *     --postgres-oci postgres.oci.tar --service-oci service.oci.tar \
 *     --fingerprint pq-tls.json --out agentdb-images.json [--published]
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const IMAGE_NAMES = { postgres: 'agentdb-postgres', service: 'agentdb-service' };
const COMMIT = /^[0-9a-f]{40}$/;
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const EXTENSION_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const REGISTRY = /^[a-z0-9.-]+(?::[0-9]+)?(?:\/[a-z0-9._-]+)+$/;

/** The digest a registry push of this OCI layout produces: its single top-level entry. */
export function ociLayoutDigest(index) {
  const entries = index?.manifests;
  if (!Array.isArray(entries) || entries.length !== 1)
    throw new Error('Expected an OCI layout with exactly one image (index.json).');
  const { digest, mediaType } = entries[0];
  if (!DIGEST.test(digest ?? '')) throw new Error('OCI layout entry has no sha256 digest.');
  if (!/^application\/vnd\.oci\.image\.(index|manifest)\.v1\+json$/.test(mediaType ?? ''))
    throw new Error('OCI layout entry is not an OCI image index or manifest.');
  return digest;
}

export function createManifest({ commit, version, registry, digests, fingerprint, published }) {
  if (!COMMIT.test(commit ?? '')) throw new Error('commit must be a full 40-character SHA.');
  if (!VERSION.test(version ?? '')) throw new Error('version must be a release version (X.Y.Z).');
  if (!REGISTRY.test(registry ?? '')) throw new Error('registry must be REGISTRY/OWNER.');
  const images = {};
  for (const [key, name] of Object.entries(IMAGE_NAMES)) {
    const digest = digests?.[key];
    if (!DIGEST.test(digest ?? '')) throw new Error(`${key} digest must be sha256:<64 hex>.`);
    if (!fingerprint?.[key]?.tls?.negotiated?.ok)
      throw new Error(`${key} has no successful PQ TLS fingerprint.`);
    const repository = `${registry}/${name}`;
    images[key] = {
      repository,
      digest,
      reference: `${repository}@${digest}`,
      tags: [commit, version],
    };
    if (key === 'postgres') {
      // Verified on the booted image by scripts/pq-tls-fingerprint.mjs. Consumers
      // (cogit-cli require_pgvector_support) reject a manifest without it.
      const vector = fingerprint.postgres.extensions?.vector;
      if (!EXTENSION_VERSION.test(vector ?? ''))
        throw new Error('postgres has no verified vector extension version in the fingerprint.');
      images.postgres.extensions = { vector };
    }
  }
  return {
    schemaVersion: 1,
    source: 'agent-db',
    commit,
    version,
    published: published === true,
    images,
    pqTls: {
      probeImage: fingerprint.probeImage,
      postgres: fingerprint.postgres.tls,
      service: fingerprint.service.tls,
    },
  };
}

function layoutIndex(archive) {
  return JSON.parse(execFileSync('tar', ['-xOf', archive, 'index.json'], { encoding: 'utf8' }));
}

function main(argv) {
  const options = { published: false };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (flag === '--published') {
      options.published = true;
      continue;
    }
    const key = {
      '--commit': 'commit',
      '--version': 'version',
      '--registry': 'registry',
      '--postgres-oci': 'postgres',
      '--service-oci': 'service',
      '--fingerprint': 'fingerprint',
      '--out': 'out',
    }[flag];
    if (!key || argv[index + 1] === undefined) throw new Error('Unknown or incomplete ' + flag);
    options[key] = argv[++index];
  }
  for (const key of ['postgres', 'service', 'fingerprint', 'out'])
    if (!options[key])
      throw new Error(
        `--${key === 'postgres' || key === 'service' ? key + '-oci' : key} is required`,
      );
  const manifest = createManifest({
    commit: options.commit,
    version: options.version,
    registry: options.registry,
    published: options.published,
    digests: {
      postgres: ociLayoutDigest(layoutIndex(options.postgres)),
      service: ociLayoutDigest(layoutIndex(options.service)),
    },
    fingerprint: JSON.parse(readFileSync(options.fingerprint, 'utf8')),
  });
  const text = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(options.out, text);
  process.stdout.write(text);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2));
