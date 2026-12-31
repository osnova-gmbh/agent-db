# Release images

Each agent-db release publishes two images, built once from the release commit:

| image                                  | built from                                                          |
| -------------------------------------- | ------------------------------------------------------------------- |
| `ghcr.io/osnova-gmbh/agentdb-postgres` | `infra/postgres` (PostgreSQL 17.12, OpenSSL 3.5, `pq-groups.patch`) |
| `ghcr.io/osnova-gmbh/agentdb-service`  | `infra/service/Dockerfile`                                          |

Each image is a multi-arch OCI index covering `linux/amd64` and `linux/arm64`, so one
digest pulls natively on either architecture with no local build. The registry
packages are public and the repository is public: the images contain no secrets, and
pulling needs no credentials.

Each image is tagged with the full commit and the release version. Consumers pull by
digest only. The digests are in `agentdb-images.json`, which is attached to the GitHub
release `v<version>`.

For the standalone stack, set `AGENTDB_DB_IMAGE` to the PostgreSQL image digest
reference from the manifest, for example
`ghcr.io/osnova-gmbh/agentdb-postgres@sha256:<digest>`. This is the variable read by
`infra/compose/standalone.yaml`.

## Manifest schema

`images.postgres.extensions` records the extensions verified on the booted PostgreSQL
image, for consumers that fail closed without them (cogit-cli `require_pgvector_support`):

```json
"images": { "postgres": { "repository": "...", "digest": "sha256:...",
  "reference": "...@sha256:...", "tags": ["<commit>", "<version>"],
  "extensions": { "vector": "0.8.0" } } }
```

`scripts/pq-tls-fingerprint.mjs` runs
`SELECT name, default_version FROM pg_available_extensions WHERE name = 'vector'` in
the booted container and records `postgres.extensions.vector` in `pq-tls.json`. It
fails if `vector` is missing or differs from the version pinned in
`docs/release-manifest.json` (0.8.0). `scripts/image-manifest.mjs` refuses to write a
manifest without a valid `postgres.extensions.vector`. `images.service` has no
`extensions`.

## Multi-arch builds

`images-build` is a matrix of native runners: `ubuntu-latest` for `linux/amd64` and
`ubuntu-24.04-arm` for `linux/arm64`. There is no QEMU emulation, so PostgreSQL and
pgvector compile natively. Each platform builds both images, runs the PQ TLS and
pgvector fingerprint and `tests/transport/pq.integration.mjs` on its own architecture.
`images-index` then fails unless both fingerprints are equal, and merges the two
archives of each image with `scripts/assemble-oci-index.mjs` into one OCI index
(`linux/amd64` and `linux/arm64` plus their provenance attestations, bytes unchanged).
The manifest records that index digest. Publishing pushes it with
`skopeo copy --all --preserve-digests` and checks that the registry's raw index has the
same digest. All base images in `infra/postgres/Dockerfile`, `infra/service/Dockerfile`
and the PQ probe image are pinned by multi-arch OCI index digest.

## Build (dry run)

`.github/workflows/images.yml`, jobs `images-build` (per platform) and `images-index`, run for every pull request that
changes the images or their scripts. It also runs on `workflow_dispatch` with
`publish` unset. The job has no registry credentials. It builds, loads and
fingerprints both images and uploads the OCI archives and `agentdb-images.json` as a
workflow artifact. The digests appear in the job summary.

To run the same build locally from a clean checkout of the commit:

```sh
node scripts/build-release-images.mjs --version 0.1.0 --out .release-images
# --platform defaults to the host (linux/amd64 or linux/arm64); build the other one natively on its host:
node scripts/build-release-images.mjs --version 0.1.0 --platform linux/arm64
# Behind a TLS-intercepting proxy, pass its CA as a build secret:
AGENTDB_BUILD_CA=/path/to/proxy-ca.pem node scripts/build-release-images.mjs --version 0.1.0
```

The script writes `<image>.oci.tar`, `pq-tls.json` and `agentdb-images.json`, and loads
each image as `ghcr.io/osnova-gmbh/<image>:<commit>`. Each image carries a max-mode
BuildKit provenance attestation and OCI labels (`org.opencontainers.image.revision`,
`version`, `source`, `created`). Timestamps are clamped to the commit time.

## PQ TLS fingerprint

`scripts/pq-tls-fingerprint.mjs` starts PostgreSQL with the image's production
`postgresql-pq.conf`, and a TLS server from the service image's `pqServerTls`. Each is
started with a fresh ML-DSA-65 certificate. A fixed client, the digest-pinned Node 24
image, then probes each server. The build fails unless both servers show today's policy:

- TLS 1.3 only. TLS 1.2 is refused.
- `X25519MLKEM768` is the only accepted group. Every other TLS 1.3 group OpenSSL 3.5
  offers is refused.
- Accepted suites: `TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256`,
  `TLS_AES_128_GCM_SHA256`. The certificate key is `ml-dsa-65`.

To compare a pulled image with a local build:

```sh
node scripts/pq-tls-fingerprint.mjs --postgres-image PULLED_PG --service-image PULLED_SVC --out pulled.json
node scripts/pq-tls-fingerprint.mjs --postgres-image LOCAL_PG --service-image LOCAL_SVC --out local.json
node scripts/pq-tls-fingerprint.mjs --compare pulled.json local.json
```

Debian build packages and the service stage's `apt-get upgrade` are not pinned. Two
builds of one commit can therefore differ in bytes, but not in PQ TLS policy: the
fingerprint gates every build. That is why publishing pushes the verified archive and
never rebuilds.

## Publish (release step)

**Who:** the release supervisor, after the staging→main promotion of the release has
merged. Nobody publishes from a feature branch or pull request.

**How:** dispatch `images` on `main` with these inputs:

- `ref`: the full release commit on `main`
- `version`: the release version
- `publish`: `true`

```sh
gh workflow run images.yml --repo osnova-gmbh/agent-db --ref main \
  -f ref=<full release commit on main> -f version=<X.Y.Z> -f publish=true
# The same through the REST API:
gh api -X POST repos/osnova-gmbh/agent-db/actions/workflows/images.yml/dispatches \
  -f ref=main -f 'inputs[ref]=<full release commit on main>' \
  -f 'inputs[version]=<X.Y.Z>' -f 'inputs[publish]=true'
```

The `publish` job runs only for that combination. It runs in the `agentdb-release`
environment. Protect that environment with required reviewers and restrict it to `main`.
Before pushing, it verifies that `ref` resolves to the exact requested commit and is
reachable from `main`. It refuses publication if release `v<version>` already has an
`agentdb-images.json` asset; published manifests are immutable and are never clobbered.

**Permissions:** the build job has `contents: read`. The publish job has:

| permission                               | used for                                                             |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `packages: write`                        | pushing to the organisation's container registry with `GITHUB_TOKEN` |
| `id-token: write`, `attestations: write` | `actions/attest-build-provenance`                                    |
| `contents: write`                        | attaching `agentdb-images.json` to the release                       |

The packages are created under the organisation on the first push. Set them public (the
repository is public and the layers hold no secrets) so consumers pull without a token,
and grant the agent-db repository write access to them under the package
settings ("Manage Actions access").

**What it does:**

1. It downloads the archives that `images-build` verified in the same run.
2. It pushes them with `skopeo copy --preserve-digests` to `:<commit>` and `:<version>`.
3. It reads the raw registry manifest for both tags with `skopeo inspect --raw` and
   checks that each digest equals the manifest digest.
4. It adds a GitHub build-provenance attestation for each digest.
5. It attaches `agentdb-images.json` (`"published": true`) to release `v<version>`, and
   creates the release at the commit if it does not exist.

## GHCR retention

Keep the release image manifests and their associated provenance attestations and
OCI referrers together. GHCR can show attestation and referrer manifests as untagged
package versions even while a tagged release image references them. Do not apply a
blanket delete-untagged retention policy: it can remove the evidence needed to verify
a retained release. Any cleanup must preserve the complete referenced manifest graph
for every retained release digest, including untagged attestations and referrers.

## Keeping the CLI pin and the digests in step

cogit-cli pins one agent-db commit. Its integration workflow uses that commit as
`AGENTDB_REVISION`, and the CLI package ships `agentdb-images.json` for the same commit.
After a publish:

1. Download `agentdb-images.json` from release `v<version>`.
2. In a cogit-cli pull request, replace the CLI's bundled `agentdb-images.json` with it.
   Set `AGENTDB_REVISION` (integration.yml) and `AGENTDB_PROOF_REVISION` (dev-images.yml)
   to its `commit`. A cogit-cli test fails if the pin and `AGENTDB_REVISION` differ.
   Until the first publish the CLI ships a pin without images, and `cogit up --dev`
   refuses and asks for `--build-images`.
3. `cogit up --dev` then requires an `--agentdb-root` checkout at that commit. It pulls
   each image by digest and never builds. `cogit up --dev --build-images` builds locally
   as before.

## v0.2.0 publication checklist

1. Merge the reviewed release changes through staging to main and record the
   full 40-character release commit. Require the release checks to pass for that
   commit, including image and PostgreSQL verification. For context-search
   activation and module boundaries, see [Context search](context-search.md).
2. Decide the service product version separately from the image version.
   An explicit workflow input `version=0.2.0` overrides
   `docs/release-manifest.json`'s `components.product`; it does not update that
   file or the service `/version` metadata. If the service must report 0.2.0,
   update the contract authority and regenerate the JSON and compiled manifest
   in a reviewed change before choosing the release commit. Do not hand-edit
   generated metadata or confuse image tags with product metadata.
3. Check release `v0.2.0` for an existing `agentdb-images.json`. Stop if it exists;
   never replace a published manifest. A failed release lookup is an error,
   not evidence that the version is unused.
4. Dispatch `images.yml` on `main` using `ref=<full release commit on main>`,
   `version=0.2.0`, and `publish=true`, as in the command above. Publication is
   the release supervisor's action after promotion, not part of a feature PR.
5. Wait for both build and publish jobs to succeed. Confirm the attached
   `agentdb-images.json` has `published: true`, the intended commit and version,
   both image digests, and matching commit/version registry tags. Keep the
   provenance attestations and referrers with those digests. The publish job
   copies the verified archives without rebuilding.
6. Update consumer pins and bundled manifests together as described above, then
   verify the separate context-search instance against the published PostgreSQL
   digest with its profile enabled. Record the release asset and verification
   evidence in the release handoff.
