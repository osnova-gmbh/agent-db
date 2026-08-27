#!/usr/bin/env bash

set -euo pipefail

: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE is required}"
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${VALIDATION_IMAGE:?VALIDATION_IMAGE is required}"
: "${COREPACK_CACHE:?COREPACK_CACHE is required}"
: "${GITHUB_ENV:?GITHUB_ENV is required}"

runner_uid="$(id -u)"
runner_gid="$(id -g)"
store="$RUNNER_TEMP/candidate-pnpm-store"

rm -rf "$store"
mkdir -p "$store"
chmod 0777 "$store"

docker run --rm \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --pids-limit 512 \
  --cpus 2 \
  --memory 4g \
  --read-only \
  --tmpfs "/repo:rw,nosuid,nodev,size=2g,uid=$runner_uid,gid=$runner_gid" \
  --tmpfs "/tmp:rw,nosuid,nodev,size=512m,uid=$runner_uid,gid=$runner_gid" \
  --user "$runner_uid:$runner_gid" \
  --env HOME=/tmp \
  --env COREPACK_HOME=/corepack \
  --env NPM_CONFIG_USERCONFIG=/tmp/empty-npmrc \
  --volume "$GITHUB_WORKSPACE:/source:ro" \
  --volume "$COREPACK_CACHE:/corepack:ro" \
  --volume "$store:/pnpm-store:rw" \
  --workdir /repo \
  "$VALIDATION_IMAGE" \
  bash -lc '
    set -euo pipefail
    tar \
      -C /source \
      --exclude=.factory \
      --exclude=.git \
      --exclude=.next \
      --exclude=.npmrc \
      --exclude=.pnpmfile.cjs \
      --exclude=node_modules \
      -cf - \
      . |
      tar -C /repo -xf -
    node -e "
      const pkg = require(\"./package.json\");
      if (pkg.pnpm?.auditConfig) {
        throw new Error(\"candidate-controlled pnpm.auditConfig is not allowed\");
      }
    "
    audit_config="$(
      corepack pnpm config get auditConfig \
        --location project \
        --config.ignore-pnpmfile=true
    )"
    if [ "$audit_config" != "undefined" ] && [ "$audit_config" != "null" ]; then
      echo "candidate-controlled workspace auditConfig is not allowed" >&2
      exit 1
    fi
    corepack pnpm fetch \
      --frozen-lockfile \
      --ignore-scripts \
      --ignore-pnpmfile \
      --registry=https://registry.npmjs.org/ \
      --store-dir=/pnpm-store
    corepack pnpm audit \
      --audit-level=low \
      --config.ignore-pnpmfile=true \
      --ignore-registry-errors=false \
      --registry=https://registry.npmjs.org/
  '

printf 'PNPM_STORE=%s\n' "$store" >> "$GITHUB_ENV"
