import { readFileSync } from 'node:fs';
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
  });
});
