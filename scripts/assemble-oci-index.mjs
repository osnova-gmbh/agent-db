/**
 * Assemble per-platform OCI archives of one image into a single multi-arch OCI index.
 *
 *   node scripts/assemble-oci-index.mjs --out merged.oci.tar [--require linux/amd64,linux/arm64] \
 *     amd64.oci.tar arm64.oci.tar
 *
 * Each input is a single-platform BuildKit OCI export (one top-level index holding the
 * image manifest and its provenance attestation). The output keeps every blob and
 * manifest byte for byte, so each platform image and attestation keeps its digest, and
 * adds one top-level index that lists all of them. Nothing is rebuilt and no registry
 * is contacted; pushing the output with `skopeo copy --all --preserve-digests` yields
 * the top-level digest that scripts/image-manifest.mjs records.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OCI_INDEX = 'application/vnd.oci.image.index.v1+json';
const OCI_MANIFEST = 'application/vnd.oci.image.manifest.v1+json';
const DIGEST = /^sha256:[0-9a-f]{64}$/;

const blobPath = (dir, digest) => {
  if (!DIGEST.test(digest ?? '')) throw new Error(`Invalid digest ${digest}.`);
  return join(dir, 'blobs', 'sha256', digest.slice('sha256:'.length));
};
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** The platform descriptors (image manifests and attestations) of one extracted layout. */
export function layoutDescriptors(dir) {
  const top = readJson(join(dir, 'index.json')).manifests;
  if (!Array.isArray(top) || top.length !== 1)
    throw new Error('Expected an OCI layout with exactly one image (index.json).');
  const [entry] = top;
  if (entry.mediaType === OCI_INDEX) {
    const children = readJson(blobPath(dir, entry.digest)).manifests;
    if (!Array.isArray(children) || !children.length) throw new Error('Empty OCI image index.');
    return children;
  }
  if (entry.mediaType !== OCI_MANIFEST)
    throw new Error('OCI layout entry is not an OCI image index or manifest.');
  // A bare manifest has no platform of its own; take it from its image config.
  const config = readJson(blobPath(dir, readJson(blobPath(dir, entry.digest)).config.digest));
  return [{ ...entry, platform: { os: config.os, architecture: config.architecture } }];
}

const platformOf = (descriptor) => {
  const { os, architecture, variant } = descriptor.platform ?? {};
  if (!os || !architecture || os === 'unknown' || architecture === 'unknown') return undefined;
  return `${os}/${architecture}${variant ? '/' + variant : ''}`;
};

/** Build the merged index document; throws unless exactly the required platforms are present. */
export function mergeDescriptors(descriptorLists, required = []) {
  const manifests = [];
  const seen = new Set();
  for (const descriptor of descriptorLists.flat()) {
    if (seen.has(descriptor.digest)) continue;
    seen.add(descriptor.digest);
    manifests.push(descriptor);
  }
  const platforms = manifests.map(platformOf).filter(Boolean);
  if (new Set(platforms).size !== platforms.length)
    throw new Error(`A platform appears twice: ${platforms.join(', ')}.`);
  if (required.length) {
    const missing = required.filter((platform) => !platforms.includes(platform));
    const extra = platforms.filter((platform) => !required.includes(platform));
    if (missing.length || extra.length)
      throw new Error(
        `Platforms must be exactly ${required.join(', ')} (missing: ${missing.join(', ') || 'none'}; unexpected: ${extra.join(', ') || 'none'}).`,
      );
  }
  const rank = (descriptor) => platformOf(descriptor) ?? '~';
  manifests.sort((a, b) => rank(a).localeCompare(rank(b)) || a.digest.localeCompare(b.digest));
  return { schemaVersion: 2, mediaType: OCI_INDEX, manifests };
}

export function assemble({ archives, out, required = [] }) {
  if (!archives.length) throw new Error('At least one input archive is required.');
  const work = mkdtempSync(join(tmpdir(), 'agentdb-oci-index-'));
  try {
    const merged = join(work, 'merged');
    mkdirSync(join(merged, 'blobs', 'sha256'), { recursive: true });
    const lists = archives.map((archive, position) => {
      const dir = join(work, `in-${position}`);
      mkdirSync(dir);
      execFileSync('tar', ['-xf', resolve(archive), '-C', dir]);
      const blobs = join(dir, 'blobs', 'sha256');
      if (!existsSync(blobs)) throw new Error(`${archive} has no OCI blobs.`);
      for (const name of readdirSync(blobs)) {
        // Blobs are content-addressed, so a name already present is the same bytes (and may
        // be read-only). The archives' blobs are read-only too: make ours writable.
        const target = join(merged, 'blobs', 'sha256', name);
        if (existsSync(target)) continue;
        copyFileSync(join(blobs, name), target);
        chmodSync(target, 0o644);
      }
      return layoutDescriptors(dir);
    });
    const index = mergeDescriptors(lists, required);
    const body = Buffer.from(JSON.stringify(index));
    const digest = 'sha256:' + createHash('sha256').update(body).digest('hex');
    writeFileSync(blobPath(merged, digest), body);
    writeFileSync(join(merged, 'oci-layout'), '{"imageLayoutVersion":"1.0.0"}');
    writeFileSync(
      join(merged, 'index.json'),
      JSON.stringify({
        schemaVersion: 2,
        mediaType: OCI_INDEX,
        manifests: [{ mediaType: OCI_INDEX, digest, size: body.length }],
      }),
    );
    execFileSync('tar', ['-cf', resolve(out), '-C', merged, 'oci-layout', 'index.json', 'blobs']);
    return { digest, platforms: index.manifests.map(platformOf).filter(Boolean) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function main(argv) {
  const archives = [];
  let out;
  let required = [];
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--out') out = argv[++index];
    else if (argv[index] === '--require')
      required = (argv[++index] ?? '').split(',').filter(Boolean);
    else if (argv[index].startsWith('--')) throw new Error('Unknown argument ' + argv[index]);
    else archives.push(argv[index]);
  }
  if (!out) throw new Error('--out is required');
  const { digest, platforms } = assemble({ archives, out, required });
  process.stdout.write(`${digest} ${platforms.join(',')}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2));
