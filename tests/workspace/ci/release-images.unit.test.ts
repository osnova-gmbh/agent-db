import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildArgs } from '../../../scripts/build-release-images.mjs';
import { createManifest, ociLayoutDigest } from '../../../scripts/image-manifest.mjs';
import { EXPECTED_TLS, compareFingerprints } from '../../../scripts/pq-tls-fingerprint.mjs';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const commit = 'a'.repeat(40);
const digest = (char: string) => 'sha256:' + char.repeat(64);
const fingerprint = {
  probeImage: 'node@' + digest('0'),
  postgres: { tls: structuredClone(EXPECTED_TLS) },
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
    expect(args).not.toContain('--push');
    expect(args.join(' ')).not.toMatch(/type=registry|push=true/);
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
    expect(publishText).toContain(
      "if: github.event_name == 'workflow_dispatch' && inputs.publish && github.ref == 'refs/heads/main'",
    );
    expect(publishText).toMatch(/^ {4}needs: build$/m);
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
