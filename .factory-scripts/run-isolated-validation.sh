#!/usr/bin/env bash

set -euo pipefail

: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE is required}"
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${VALIDATION_IMAGE:?VALIDATION_IMAGE is required}"
: "${COREPACK_CACHE:?COREPACK_CACHE is required}"
: "${PNPM_STORE:?PNPM_STORE is required}"
: "${VALIDATION_REPORT_HELPER:?VALIDATION_REPORT_HELPER is required}"
: "${VALIDATION_REPORT_PATH:?VALIDATION_REPORT_PATH is required}"
: "${VALIDATION_BASE_SHA:?VALIDATION_BASE_SHA is required}"
: "${VALIDATION_PATCH_PATH:?VALIDATION_PATCH_PATH is required}"
: "${VALIDATION_GENERATION:?VALIDATION_GENERATION is required}"
: "${VALIDATION_CANDIDATE_KIND:?VALIDATION_CANDIDATE_KIND is required}"
: "${GITHUB_RUN_ID:?GITHUB_RUN_ID is required}"
: "${GITHUB_RUN_ATTEMPT:?GITHUB_RUN_ATTEMPT is required}"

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

validation_ids=(
  "format:check"
  "lint"
  "build+test"
  "factory-controller-tests"
  "check:scope"
  "check:roles"
  "check:normative"
  "check:antisuppression"
)
validation_categories=(
  "format"
  "lint"
  "test"
  "test"
  "static-contract"
  "static-contract"
  "static-contract"
  "static-contract"
)
validation_commands=(
  "corepack pnpm run format:check" \
  "corepack pnpm run lint" \
  "corepack pnpm run build && corepack pnpm exec node scripts/verify-pristine.mjs --gate test" \
  "corepack pnpm exec node --test .factory-scripts/*.test.mjs" \
  "corepack pnpm run check:scope" \
  "corepack pnpm run check:roles" \
  "corepack pnpm run check:normative" \
  "corepack pnpm run check:antisuppression"
)

node "$VALIDATION_REPORT_HELPER" init \
  "$VALIDATION_REPORT_PATH" \
  "$VALIDATION_BASE_SHA" \
  "$VALIDATION_PATCH_PATH" \
  "$VALIDATION_GENERATION" \
  "$VALIDATION_CANDIDATE_KIND" \
  "$GITHUB_RUN_ID" \
  "$GITHUB_RUN_ATTEMPT"

run_validation_gate() {
  local validation_command="$1"
  local stdout_path="$2"
  local stderr_path="$3"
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
      set +e
      bash -lc "$VALIDATION_COMMAND"
      gate_exit="$?"
      set -e
      if [ "$gate_exit" -ne 0 ]; then
        exit 64
      fi
    ' > >(tail -c 8192 >"$stdout_path") 2> >(tail -c 8192 >"$stderr_path")
}

for index in "${!validation_commands[@]}"; do
  validation_id="${validation_ids[$index]}"
  validation_category="${validation_categories[$index]}"
  validation_command="${validation_commands[$index]}"
  stdout_path="$RUNNER_TEMP/validation-${index}.stdout"
  stderr_path="$RUNNER_TEMP/validation-${index}.stderr"
  confirmation_stdout_path="$RUNNER_TEMP/validation-${index}-confirmation.stdout"
  confirmation_stderr_path="$RUNNER_TEMP/validation-${index}-confirmation.stderr"
  started_ms="$(date +%s%3N)"

  set +e
  run_validation_gate "$validation_command" "$stdout_path" "$stderr_path"
  validation_exit="$?"
  wait
  set -e

  execution=candidate
  confirmation_exit=none
  confirmation_stdout=none
  confirmation_stderr=none
  if [ "$validation_exit" -eq 64 ]; then
    set +e
    run_validation_gate \
      "$validation_command" \
      "$confirmation_stdout_path" \
      "$confirmation_stderr_path"
    confirmation_exit="$?"
    wait
    set -e
    confirmation_stdout="$confirmation_stdout_path"
    confirmation_stderr="$confirmation_stderr_path"
  elif [ "$validation_exit" -ne 0 ]; then
    execution=infrastructure
  fi

  finished_ms="$(date +%s%3N)"
  duration_ms="$((finished_ms - started_ms))"
  node "$VALIDATION_REPORT_HELPER" record \
    "$VALIDATION_REPORT_PATH" \
    "$validation_id" \
    "$validation_category" \
    "$validation_command" \
    "$validation_exit" \
    "$duration_ms" \
    "$stdout_path" \
    "$stderr_path" \
    "$execution" \
    "$confirmation_exit" \
    "$confirmation_stdout" \
    "$confirmation_stderr"

  if [ "$validation_exit" -ne 0 ]; then
    echo "::error::Validation gate $validation_id failed; see the bounded redacted report artifact"
    exit "$validation_exit"
  fi
done
