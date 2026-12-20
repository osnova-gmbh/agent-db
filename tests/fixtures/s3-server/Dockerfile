# Disposable S3-compatible server used only by the test suites.
# versitygw is Apache-2.0 (https://github.com/versity/versitygw), release v1.12.0,
# built from the immutable release commit and verified by archive checksum.
FROM scratch AS go_proxy
FROM golang@sha256:8ac98ca534ac3f51e1f420a1dd2c15e74c75cfa0f23f3ad27eb5d7236c349a0c AS build
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
ADD --checksum=sha256:d12c460a72cad018eebc54da76e15cb224c9a9265464764e48873dd0bf20dda1 https://codeload.github.com/versity/versitygw/tar.gz/830eaa9e09dc69ac2c9305d27bc1682d264f83c9 /tmp/versitygw.tar.gz
RUN mkdir /src && tar -xzf /tmp/versitygw.tar.gz --strip-components=1 -C /src
WORKDIR /src
# A local Go proxy can supply modules whose upstream CDN is unavailable.
# go.sum authenticates both cached and downloaded source archives.
RUN --mount=type=bind,from=go_proxy,target=/go-proxy --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export SSL_CERT_FILE=/run/secrets/proxy_ca; fi; \
    GOPROXY=file:///go-proxy,https://proxy.golang.org go mod download && go mod verify
RUN go build -trimpath -o /out/versitygw ./cmd/versitygw

FROM alpine@sha256:85fe1e81d6758c208f3e1eed4338a1997e19d4be002d4dd32d3100c9a8c010a0
LABEL org.opencontainers.image.source="https://github.com/versity/versitygw" \
      org.opencontainers.image.revision="830eaa9e09dc69ac2c9305d27bc1682d264f83c9" \
      org.opencontainers.image.licenses="Apache-2.0"
COPY --from=build /out/versitygw /usr/local/bin/versitygw
COPY --chmod=0755 entrypoint.sh /usr/local/bin/s3-test-server
# POSIX backend: buckets are directories under /data/buckets and object
# metadata lives in sidecar files under /data/meta, so one volume holds all
# state and no extended-attribute support is needed on the volume.
ENV VGW_PORT=:7070 VGW_HEALTH=/health VGW_REGION=us-east-1
RUN mkdir -p /data && chown 1000:1000 /data
USER 1000:1000
VOLUME ["/data"]
EXPOSE 7070
ENTRYPOINT ["/usr/local/bin/s3-test-server"]
