#!/bin/sh
# Start versitygw's POSIX backend on /data. Credentials come from
# ROOT_ACCESS_KEY_ID and ROOT_SECRET_ACCESS_KEY; they are never echoed.
set -eu
data_dir="${OBJECT_STORE_DATA_DIR:-/data}"
mkdir -p "$data_dir/buckets" "$data_dir/meta"
if [ -z "${ROOT_ACCESS_KEY_ID:-}" ] || [ -z "${ROOT_SECRET_ACCESS_KEY:-}" ]; then
  echo "object store: ROOT_ACCESS_KEY_ID and ROOT_SECRET_ACCESS_KEY are required" >&2
  exit 64
fi
exec /usr/local/bin/versitygw "$@" posix --sidecar "$data_dir/meta" "$data_dir/buckets"
