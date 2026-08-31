#!/usr/bin/env bash

set -euo pipefail

: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE is required}"
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${VALIDATION_IMAGE:?VALIDATION_IMAGE is required}"
: "${COREPACK_CACHE:?COREPACK_CACHE is required}"
: "${PNPM_STORE:?PNPM_STORE is required}"

archive="$RUNNER_TEMP/validation-source.tar"
rm -f "$archive"
tar \
  --exclude=./.factory \
  --exclude=./.git \
  --exclude=./.next \
  --exclude=./node_modules \
  -cf "$archive" \
  -C "$GITHUB_WORKSPACE" \
  .

runner_uid="$(id -u)"
runner_gid="$(id -g)"

for validation_command in \
  "corepack pnpm run format:check" \
  "corepack pnpm run lint" \
  "corepack pnpm run build && corepack pnpm exec node scripts/verify-pristine.mjs --gate test" \
  "corepack pnpm exec node --test .factory-scripts/*.test.mjs" \
  "corepack pnpm run check:scope" \
  "corepack pnpm run check:roles" \
  "corepack pnpm run check:normative" \
  "corepack pnpm run check:antisuppression"; do
  docker run --rm \
    --network none \
    --cap-drop ALL \
    --security-opt no-new-privileges \
    --pids-limit 512 \
    --cpus 2 \
    --memory 4g \
    --read-only \
    --tmpfs "/repo:rw,exec,nosuid,nodev,size=4g,uid=$runner_uid,gid=$runner_gid" \
    --tmpfs "/tmp:rw,nosuid,nodev,size=512m,uid=$runner_uid,gid=$runner_gid" \
    --user "$runner_uid:$runner_gid" \
    --env HOME=/tmp \
    --env COREPACK_HOME=/corepack \
    --env "VALIDATION_COMMAND=$validation_command" \
    --volume "$archive:/input/source.tar:ro" \
    --volume "$COREPACK_CACHE:/corepack:ro" \
    --volume "$PNPM_STORE:/pnpm-store:ro" \
    --workdir /repo \
    "$VALIDATION_IMAGE" \
    bash -lc '
      set -euo pipefail
      tar -xf /input/source.tar -C /repo
      corepack pnpm install \
        --offline \
        --frozen-lockfile \
        --ignore-scripts \
        --ignore-pnpmfile \
        --config.package-import-method=copy \
        --store-dir=/pnpm-store
      bash -lc "$VALIDATION_COMMAND"
    '
done
