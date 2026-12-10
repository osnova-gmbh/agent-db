# S3-compatible object store built from immutable upstream source.
# versitygw is Apache-2.0 (https://github.com/versity/versitygw); release v1.12.0.
FROM golang@sha256:8ac98ca534ac3f51e1f420a1dd2c15e74c75cfa0f23f3ad27eb5d7236c349a0c AS build
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
ADD --checksum=sha256:d12c460a72cad018eebc54da76e15cb224c9a9265464764e48873dd0bf20dda1 https://codeload.github.com/versity/versitygw/tar.gz/830eaa9e09dc69ac2c9305d27bc1682d264f83c9 /tmp/versitygw.tar.gz
RUN mkdir /src && tar -xzf /tmp/versitygw.tar.gz --strip-components=1 -C /src
WORKDIR /src
RUN go mod download && go mod verify
RUN go build -trimpath -o /out/versitygw ./cmd/versitygw

FROM alpine@sha256:85fe1e81d6758c208f3e1eed4338a1997e19d4be002d4dd32d3100c9a8c010a0
LABEL org.opencontainers.image.source="https://github.com/versity/versitygw" \
      org.opencontainers.image.revision="830eaa9e09dc69ac2c9305d27bc1682d264f83c9" \
      org.opencontainers.image.licenses="Apache-2.0"
COPY --from=build /out/versitygw /usr/local/bin/versitygw
COPY --chmod=0755 entrypoint.sh /usr/local/bin/object-store-entrypoint
# POSIX backend: buckets are directories under /data/buckets and object
# metadata lives in plain sidecar files under /data/meta, so one volume holds
# everything and file-level backups need no extended-attribute support.
ENV VGW_PORT=:7070 VGW_HEALTH=/health VGW_REGION=us-east-1
RUN mkdir -p /data && chown 1000:1000 /data
USER 1000:1000
VOLUME ["/data"]
EXPOSE 7070
HEALTHCHECK --interval=2s --timeout=5s --retries=30 \
  CMD wget -q -O /dev/null http://127.0.0.1:7070/health || exit 1
ENTRYPOINT ["/usr/local/bin/object-store-entrypoint"]
