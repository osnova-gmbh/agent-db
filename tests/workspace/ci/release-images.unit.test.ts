import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildArgs, hostPlatform } from '../../../scripts/build-release-images.mjs';
import { createManifest, ociLayoutDigest } from '../../../scripts/image-manifest.mjs';
import {
  EXPECTED_TLS,
  compareFingerprints,
  parseVectorExtension,
  pinnedVectorVersion,
  PROBE_IMAGE,
} from '../../../scripts/pq-tls-fingerprint.mjs';
import { assemble, mergeDescriptors } from '../../../scripts/assemble-oci-index.mjs';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const commit = 'a'.repeat(40);
const digest = (char: string) => 'sha256:' + char.repeat(64);
const fingerprint = {
  probeImage: 'node@' + digest('0'),
  postgres: { tls: structuredClone(EXPECTED_TLS), extensions: { vector: '0.8.0' } },
  service: { tls: structuredClone(EXPECTED_TLS) },
};

const workflow = readFileSync(join(repoRoot, '.github/workflows/images.yml'), 'utf8').replaceAll(
  '\r\n',
  '\n',
);
function workflowShell(stepName: string) {
  const step = workflow.split(`      - name: ${stepName}\n`)[1];
  if (!step) throw new Error(`Missing workflow step: ${stepName}`);
  return step
    .split('        run: |\n')[1]
    .split(/\n(?=      (?:- |#))/)[0]
    .split('\n')
    .map((line) => line.replace(/^ {10}/, ''))
    .join('\n');
}

function cleanupTempDir(directory: string): void {
  rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

function runWorkflowShell(stepName: string, fixtures: string, env: Record<string, string> = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'agentdb-release-images-test-'));
  try {
    mkdirSync(join(directory, 'release-images'));
    const raw = 'verified registry manifest';
    const imageDigest = 'sha256:' + createHash('sha256').update(raw).digest('hex');
    writeFileSync(
      join(directory, 'release-images/agentdb-images.json'),
      JSON.stringify({
        images: Object.fromEntries(
          ['postgres', 'service'].map((key) => [
            key,
            { repository: `ghcr.io/example/agentdb-${key}`, digest: imageDigest },
          ]),
        ),
      }),
    );
    const result = spawnSync(
      'bash',
      [
        '--noprofile',
        '--norc',
        '-euo',
        'pipefail',
        '-c',
        `${fixtures}\n${workflowShell(stepName)}`,
      ],
      {
        cwd: directory,
        encoding: 'utf8',
        env: {
          ...process.env,
          COMMIT: commit,
          INPUT_REF: commit,
          VERSION: '0.1.0',
          GITHUB_REPOSITORY: 'example/agent-db',
          GITHUB_ACTOR: 'release-test',
          GH_TOKEN: 'test-token',
          RUNNER_TEMP: directory,
          GITHUB_OUTPUT: join(directory, 'output'),
          GITHUB_ENV: join(directory, 'env'),
          ...env,
        },
      },
    );
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    cleanupTempDir(directory);
  }
}

describe('release images', () => {
  it('records the pushed digest of a single-image OCI layout', () => {
    const index = {
      manifests: [{ mediaType: 'application/vnd.oci.image.index.v1+json', digest: digest('1') }],
    };
    expect(ociLayoutDigest(index)).toBe(digest('1'));
    expect(() => ociLayoutDigest({ manifests: [] })).toThrow(/exactly one image/);
    expect(() =>
      ociLayoutDigest({ manifests: [{ mediaType: 'text/plain', digest: digest('1') }] }),
    ).toThrow(/not an OCI image/);
  });

  it('writes a digest manifest for both images, tagged commit and version', () => {
    const manifest = createManifest({
      commit,
      version: '0.1.0',
      registry: 'ghcr.io/example',
      digests: { postgres: digest('1'), service: digest('2') },
      fingerprint,
      published: false,
    });
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      commit,
      version: '0.1.0',
      published: false,
      images: {
        postgres: {
          repository: 'ghcr.io/example/agentdb-postgres',
          reference: 'ghcr.io/example/agentdb-postgres@' + digest('1'),
          tags: [commit, '0.1.0'],
          extensions: { vector: '0.8.0' },
        },
        service: { reference: 'ghcr.io/example/agentdb-service@' + digest('2') },
      },
      pqTls: { postgres: EXPECTED_TLS, service: EXPECTED_TLS },
    });
    const base = {
      commit,
      version: '0.1.0',
      registry: 'ghcr.io/example',
      digests: { postgres: digest('1'), service: digest('2') },
      fingerprint,
    };
    expect(() => createManifest({ ...base, commit: 'abc' })).toThrow(/40-character/);
    expect(() => createManifest({ ...base, version: 'latest' })).toThrow(/release version/);
    expect(() => createManifest({ ...base, digests: { postgres: digest('1') } })).toThrow(
      /service digest/,
    );
    expect(() =>
      createManifest({
        ...base,
        fingerprint: { ...fingerprint, service: { tls: { negotiated: { ok: false } } } },
      }),
    ).toThrow(/service has no successful PQ TLS fingerprint/);
    expect(manifest.images.service).not.toHaveProperty('extensions');
  });

  it('fails closed when the fingerprint lacks a valid verified vector extension', () => {
    const base = {
      commit,
      version: '0.1.0',
      registry: 'ghcr.io/example',
      digests: { postgres: digest('1'), service: digest('2') },
    };
    for (const extensions of [undefined, {}, { vector: '' }, { vector: 'latest' }]) {
      expect(() =>
        createManifest({
          ...base,
          fingerprint: {
            ...fingerprint,
            postgres: { tls: structuredClone(EXPECTED_TLS), extensions },
          },
        }),
      ).toThrow(/verified vector extension/);
    }
  });

  it('verifies pgvector against the version pinned in the release manifest', () => {
    expect(pinnedVectorVersion()).toBe('0.8.0');
    expect(parseVectorExtension('vector|0.8.0\n')).toEqual({ vector: '0.8.0' });
    expect(() => parseVectorExtension('')).toThrow(/not available/);
    expect(() => parseVectorExtension('other|1.0\n')).toThrow(/not available/);
    expect(() => parseVectorExtension('vector|0.7.4\n')).toThrow(/pins 0\.8\.0/);
    expect(() => pinnedVectorVersion({ postgres: { extensions: { optional: [] } } })).toThrow(
      /exactly one vector/,
    );
    const other = structuredClone(fingerprint);
    other.postgres.extensions = { vector: '0.7.4' };
    expect(compareFingerprints(fingerprint, other)).toEqual([
      'postgres.extensions.vector: "0.8.0" != "0.7.4"',
    ]);
  });

  it('pins multi-arch OCI index digests for every base image', () => {
    const service = readFileSync(join(repoRoot, 'infra/service/Dockerfile'), 'utf8');
    const nodeDigest = PROBE_IMAGE.split('@')[1];
    expect(service.match(/^FROM node@(sha256:[0-9a-f]{64})/gm)).toHaveLength(2);
    expect(service.split(nodeDigest).length - 1).toBe(2);
  });

  it('assembles per-platform OCI archives into one multi-arch index', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agentdb-oci-index-test-'));
    try {
      const sha = (data: string) => createHash('sha256').update(data).digest('hex');
      const archive = (arch: string) => {
        const root = join(dir, arch);
        mkdirSync(join(root, 'blobs/sha256'), { recursive: true });
        const put = (data: string) => {
          const file = join(root, 'blobs/sha256', sha(data));
          writeFileSync(file, data);
          chmodSync(file, 0o444);
          return { digest: 'sha256:' + sha(data), size: data.length };
        };
        put('shared layer');
        const image = put(JSON.stringify({ arch }));
        const attestation = put(JSON.stringify({ attestation: arch }));
        const inner = put(
          JSON.stringify({
            schemaVersion: 2,
            mediaType: 'application/vnd.oci.image.index.v1+json',
            manifests: [
              {
                mediaType: 'application/vnd.oci.image.manifest.v1+json',
                ...image,
                platform: { architecture: arch, os: 'linux' },
              },
              {
                mediaType: 'application/vnd.oci.image.manifest.v1+json',
                ...attestation,
                platform: { architecture: 'unknown', os: 'unknown' },
              },
            ],
          }),
        );
        writeFileSync(join(root, 'oci-layout'), '{"imageLayoutVersion":"1.0.0"}');
        writeFileSync(
          join(root, 'index.json'),
          JSON.stringify({
            schemaVersion: 2,
            manifests: [{ mediaType: 'application/vnd.oci.image.index.v1+json', ...inner }],
          }),
        );
        const file = join(dir, `${arch}.oci.tar`);
        expect(
          spawnSync('tar', ['-cf', file, '-C', root, 'oci-layout', 'index.json', 'blobs']).status,
        ).toBe(0);
        return { file, image: image.digest };
      };
      const amd64 = archive('amd64');
      const arm64 = archive('arm64');
      const out = join(dir, 'merged.oci.tar');
      const result = assemble({
        archives: [amd64.file, arm64.file],
        out,
        required: ['linux/amd64', 'linux/arm64'],
      });
      expect(result.platforms).toEqual(['linux/amd64', 'linux/arm64']);
      const layout = JSON.parse(
        spawnSync('tar', ['-xOf', out, 'index.json'], { encoding: 'utf8' }).stdout,
      );
      expect(layout.manifests).toHaveLength(1);
      expect(ociLayoutDigest(layout)).toBe(result.digest);
      const top = JSON.parse(
        spawnSync('tar', ['-xOf', out, `blobs/sha256/${result.digest.slice(7)}`], {
          encoding: 'utf8',
        }).stdout,
      );
      expect(top.manifests).toHaveLength(4);
      expect(top.manifests.map((entry: { digest: string }) => entry.digest)).toEqual(
        expect.arrayContaining([amd64.image, arm64.image]),
      );
      expect(() =>
        assemble({ archives: [amd64.file], out, required: ['linux/amd64', 'linux/arm64'] }),
      ).toThrow(/missing: linux\/arm64/);

      expect(() =>
        mergeDescriptors([
          [
            { digest: digest('1'), platform: { os: 'linux', architecture: 'amd64' } },
            { digest: digest('2'), platform: { os: 'linux', architecture: 'amd64' } },
          ],
        ]),
      ).toThrow(/appears twice/);
    } finally {
      cleanupTempDir(dir);
    }
  });

  it('resolves an explicit 0.2.0 image version without changing product metadata', () => {
    const directory = mkdtempSync(join(tmpdir(), 'agentdb-release-images-test-'));
    try {
      mkdirSync(join(directory, 'docs'));
      writeFileSync(
        join(directory, 'docs/release-manifest.json'),
        JSON.stringify({ components: { product: '0.1.0' } }),
      );
      for (const [input, expected] of [
        ['0.2.0', '0.2.0'],
        ['', '0.1.0'],
      ]) {
        const output = join(directory, 'output');
        writeFileSync(output, '');
        const result = spawnSync(
          'bash',
          [
            '--noprofile',
            '--norc',
            '-euo',
            'pipefail',
            '-c',
            workflowShell('Resolve commit and version'),
          ],
          {
            cwd: directory,
            encoding: 'utf8',
            env: {
              ...process.env,
              INPUT_REF: '',
              INPUT_VERSION: input,
              GITHUB_OUTPUT: output,
              GIT_DIR: join(repoRoot, '.git'),
              GIT_WORK_TREE: repoRoot,
            },
          },
        );
        expect(result.status, result.stderr).toBe(0);
        expect(readFileSync(output, 'utf8')).toContain(`version=${expected}\n`);
      }
      expect(
        JSON.parse(readFileSync(join(directory, 'docs/release-manifest.json'), 'utf8')).components
          .product,
      ).toBe('0.1.0');
    } finally {
      cleanupTempDir(directory);
    }
  });

  it('pins today PQ TLS policy and reports any fingerprint difference', () => {
    expect(EXPECTED_TLS).toMatchObject({
      negotiated: { protocol: 'TLSv1.3', group: 'X25519MLKEM768', certificateKey: 'ml-dsa-65' },
      acceptedGroups: ['X25519MLKEM768'],
      tls12Accepted: false,
    });
    expect(compareFingerprints(fingerprint, structuredClone(fingerprint))).toEqual([]);
    const classical = structuredClone(fingerprint);
    classical.postgres.tls.acceptedGroups = ['X25519MLKEM768', 'X25519'];
    classical.service.tls.tls12Accepted = true;
    expect(compareFingerprints(fingerprint, classical)).toEqual([
      'postgres.tls.acceptedGroups: ["X25519MLKEM768"] != ["X25519MLKEM768","X25519"]',
      'service.tls.tls12Accepted: false != true',
    ]);
    const conf = readFileSync(join(repoRoot, 'infra/postgres/postgresql-pq.conf'), 'utf8');
    expect(conf).toMatch(/^ssl_ecdh_curve = 'X25519MLKEM768'$/m);
    expect(conf).toMatch(/^ssl_min_protocol_version = 'TLSv1\.3'$/m);
  });

  it('builds with provenance, commit labels and clamped timestamps into an OCI archive', () => {
    const args = buildArgs({
      key: 'postgres',
      commit,
      version: '0.1.0',
      epoch: 1_700_000_000,
      registry: 'ghcr.io/example',
      archive: '/out/postgres.oci.tar',
    });
    expect(args).toEqual(
      expect.arrayContaining([
        'mode=max',
        'SOURCE_DATE_EPOCH=1700000000',
        `org.opencontainers.image.revision=${commit}`,
        'org.opencontainers.image.version=0.1.0',
        `type=oci,dest=/out/postgres.oci.tar,name=ghcr.io/example/agentdb-postgres:${commit},rewrite-timestamp=true`,
      ]),
    );
    expect(args[args.indexOf('--platform') + 1]).toBe(hostPlatform());
    expect(args).not.toContain('--push');
    expect(args.join(' ')).not.toMatch(/type=registry|push=true/);
  });

  it('builds for an explicit release platform and rejects any other', () => {
    const base = {
      key: 'service',
      commit,
      version: '0.1.0',
      epoch: 1_700_000_000,
      registry: 'ghcr.io/example',
      archive: '/out/service.oci.tar',
    };
    for (const platform of ['linux/amd64', 'linux/arm64']) {
      const args = buildArgs({ ...base, platform });
      expect(args[args.indexOf('--platform') + 1]).toBe(platform);
    }
    expect(() => buildArgs({ ...base, platform: 'linux/arm/v7' })).toThrow(/platform must be/);
    expect(hostPlatform('x64')).toBe('linux/amd64');
    expect(hostPlatform('arm64')).toBe('linux/arm64');
    expect(() => hostPlatform('ppc64')).toThrow(/--platform/);
  });

  it('builds natively per platform and assembles one index before publishing', () => {
    expect(workflow).toMatch(/runner: ubuntu-latest\n/);
    expect(workflow).toMatch(/runner: ubuntu-24\.04-arm\n/);
    expect(workflow).not.toMatch(/qemu/i);
    expect(workflow.indexOf('containerd-snapshotter')).toBeLessThan(
      workflow.indexOf('docker/setup-buildx-action'),
    );
    expect(workflow).toContain("--platform '${{ matrix.platform }}'");
    expect(workflow).toContain('node tests/transport/pq.integration.mjs');
    const shell = workflowShell('Assemble the multi-arch OCI indexes and the manifest');
    expect(shell).toContain('--require linux/amd64,linux/arm64');
    expect(shell).toContain('pq-tls-fingerprint.mjs --compare');
    expect(shell).toContain('scripts/image-manifest.mjs');
    expect(workflow).toMatch(/^ {4}needs: assemble$/m);
  });

  it.each(['postgres', 'service'])(
    'checks both registry tags for %s and rejects either digest mismatch',
    (key) => {
      for (const tag of [commit, '0.1.0']) {
        const result = runWorkflowShell(
          'Push the verified archives by digest, tagged commit and version',
          `skopeo() {
          if [ "$1" = login ]; then cat >/dev/null; fi
          if [ "$1" = inspect ]; then
            echo "INSPECT $3" >&2
            if [ "$3" = "$BAD_REFERENCE" ]; then printf wrong; else printf 'verified registry manifest'; fi
          fi
        }`,
          { BAD_REFERENCE: `docker://ghcr.io/example/agentdb-${key}:${tag}` },
        );
        expect(result.status).not.toBe(0);
        expect(result.output).toContain(`agentdb-${key}:${tag} is sha256:`);
      }
    },
  );

  it('verifies all four pushed tag digests on success', () => {
    const result = runWorkflowShell(
      'Push the verified archives by digest, tagged commit and version',
      `skopeo() {
        if [ "$1" = login ]; then cat >/dev/null; fi
        if [ "$1" = inspect ]; then echo "INSPECT $3" >&2; printf 'verified registry manifest'; fi
      }`,
    );
    expect(result.status).toBe(0);
    for (const key of ['postgres', 'service']) {
      for (const tag of [commit, '0.1.0']) {
        expect(result.output).toContain(`INSPECT docker://ghcr.io/example/agentdb-${key}:${tag}`);
      }
    }
  });

  it('stops publication when registry inspection fails', () => {
    const result = runWorkflowShell(
      'Push the verified archives by digest, tagged commit and version',
      `skopeo() {
        if [ "$1" = login ]; then cat >/dev/null; fi
        if [ "$1" = inspect ]; then return 1; fi
      }`,
    );
    expect(result.status).not.toBe(0);
  });

  it('fails closed before publishing for unsafe refs, existing manifests and failed release lookups', () => {
    const fixtures = `git() {
      case "$1" in
        rev-parse) printf '%s' "$COMMIT" ;;
        fetch) return 0 ;;
        merge-base) return "\${MAIN_STATUS:-0}" ;;
      esac
    }
    gh() { printf '%s' "$RELEASE_JSON"; return "\${LOOKUP_STATUS:-0}"; }`;
    const step = 'Refuse unsafe release publication';
    const base = { RELEASE_JSON: '' };
    expect(runWorkflowShell(step, fixtures, base).status).toBe(0);
    expect(runWorkflowShell(step, fixtures, { ...base, INPUT_REF: 'main' }).status).not.toBe(0);
    expect(
      runWorkflowShell(step, fixtures, { ...base, INPUT_REF: 'b'.repeat(40) }).status,
    ).not.toBe(0);
    expect(runWorkflowShell(step, fixtures, { ...base, MAIN_STATUS: '1' }).status).not.toBe(0);
    expect(runWorkflowShell(step, fixtures, { ...base, LOOKUP_STATUS: '1' }).status).not.toBe(0);
    expect(runWorkflowShell(step, fixtures, { RELEASE_JSON: 'invalid' }).status).not.toBe(0);
    expect(runWorkflowShell(step, fixtures, { RELEASE_JSON: '{"assets":[]}' }).status).toBe(0);
    const published = runWorkflowShell(step, fixtures, {
      RELEASE_JSON: '{"assets":[{"name":"agentdb-images.json"}]}',
    });
    expect(published.status).not.toBe(0);
    expect(published.output).toContain('refusing to republish');
  });

  it('never publishes from a pull request and pushes only the verified archives', () => {
    const workflow = readFileSync(join(repoRoot, '.github/workflows/images.yml'), 'utf8');
    const [head, jobs] = workflow.split(/^jobs:\n/m);
    expect(head).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    const [buildText, publishText] = jobs.split(/^ {2}publish:\n/m);
    expect(buildText).not.toMatch(/permissions|login|--push|skopeo copy|packages:/);
    expect(buildText).toContain('tests/transport/pq.integration.mjs');
    expect(buildText).toContain('ubuntu-24.04-arm');
    expect(publishText).toContain(
      "if: github.event_name == 'workflow_dispatch' && inputs.publish && github.ref == 'refs/heads/main'",
    );
    expect(publishText).toMatch(/^ {4}needs: assemble$/m);
    expect(publishText).toMatch(/^ {4}environment: agentdb-release$/m);
    expect(publishText).toContain('skopeo copy --all --preserve-digests');
    expect(publishText).toContain('actions/attest-build-provenance');
    // The attestation push uses Docker's credentials, so Docker logs in before it.
    const login = publishText.indexOf('docker login ghcr.io');
    expect(login).toBeGreaterThan(-1);
    expect(login).toBeLessThan(publishText.indexOf('actions/attest-build-provenance'));
    // Both logins read the token from standard input and never from the command line.
    expect(publishText).toContain('docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin');
    expect(publishText).toContain('skopeo login ghcr.io -u "$GITHUB_ACTOR" --password-stdin');
    expect(publishText).not.toMatch(/login ghcr\.io[^\n]*(?:-p |--password )/);
    expect(publishText).not.toMatch(/buildx build|build-release-images/);
    expect(publishText).toContain('group: agentdb-release-publish');
    expect(publishText).not.toContain('--clobber');
    expect(publishText.indexOf('Refuse unsafe release publication')).toBeLessThan(
      publishText.indexOf('skopeo copy'),
    );
  });
});
