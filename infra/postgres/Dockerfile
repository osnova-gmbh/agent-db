# syntax=docker/dockerfile:1
# PG17's legacy EC_KEY parser cannot name ML-KEM groups. Rebuild the same PG17
# server against OpenSSL 3.5 using the named-group API; retain the official runtime.
# Build pinned pgvector 0.8.0 against the same PG17 headers so the optional
# derived/context-search profile can activate the vector extension.
FROM postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49 AS build
RUN rm -f /etc/apt/sources.list.d/pgdg.* && apt-get update && apt-get install -y --no-install-recommends \
    build-essential bison flex pkg-config curl ca-certificates patch \
    libssl-dev libreadline-dev zlib1g-dev libicu-dev liblz4-dev libzstd-dev \
    libxml2-dev libxslt1-dev libkrb5-dev libldap-dev libpam0g-dev uuid-dev \
    libperl-dev python3-dev tcl-dev llvm-19-dev clang-19 gettext \
    libsystemd-dev libselinux1-dev systemtap-sdt-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export CURL_CA_BUNDLE=/run/secrets/proxy_ca; fi; \
    curl -fsSL https://codeload.github.com/postgres/postgres/tar.gz/refs/tags/REL_17_12 -o postgres.tar.gz \
    && echo 'fdd6056ff16a5ef679d160d5339465c8ab48036b29fe63b9fb1c40254dc8e555  postgres.tar.gz' | sha256sum -c - \
    && tar -xzf postgres.tar.gz --strip-components=1
COPY pq-groups.patch /src/pq-groups.patch
RUN patch -p1 < pq-groups.patch \
    && CFLAGS="$(dpkg-buildflags --get CFLAGS)" \
       CPPFLAGS="$(dpkg-buildflags --get CPPFLAGS)" \
       LDFLAGS="$(dpkg-buildflags --get LDFLAGS)" \
       ./configure --prefix=/usr --bindir=/usr/lib/postgresql/17/bin \
       --datadir=/usr/share/postgresql/17 --libdir=/usr/lib/postgresql/17/lib \
       --with-extra-version=' (Debian 17.12-1.pgdg13+1)' \
       --with-openssl --with-icu --with-lz4 --with-zstd --with-system-tzdata=/usr/share/zoneinfo \
       --with-libxml --with-libxslt --with-gssapi --with-ldap --with-pam \
       --with-uuid=e2fs --with-perl --with-python --with-tcl \
       --with-llvm LLVM_CONFIG=/usr/bin/llvm-config-19 CLANG=/usr/bin/clang-19 \
       --with-systemd --with-selinux --enable-nls --disable-rpath --enable-dtrace \
    && make -C src/backend generated-headers \
    && make -j"$(nproc)" -C src/port \
    && make -j"$(nproc)" -C src/common \
    && make -j"$(nproc)" -C src/backend postgres \
    && strip src/backend/postgres \
    && make -C src/include install \
    && make -C src install-local \
    && make -C src/makefiles install \
    && make -C config install \
    && make -j"$(nproc)" -C src/bin/pg_config install
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export CURL_CA_BUNDLE=/run/secrets/proxy_ca; fi; \
    curl -fsSL https://codeload.github.com/pgvector/pgvector/tar.gz/refs/tags/v0.8.0 -o /tmp/pgvector.tar.gz \
    && echo '867a2c328d4928a5a9d6f052cd3bc78c7d60228a9b914ad32aa3db88e9de27b0  /tmp/pgvector.tar.gz' | sha256sum -c - \
    && mkdir -p /src/pgvector \
    && tar -xzf /tmp/pgvector.tar.gz -C /src/pgvector --strip-components=1 \
    && rm -f /tmp/pgvector.tar.gz \
    && make -C /src/pgvector -j"$(nproc)" PG_CONFIG=/usr/lib/postgresql/17/bin/pg_config OPTFLAGS="" \
    && make -C /src/pgvector PG_CONFIG=/usr/lib/postgresql/17/bin/pg_config OPTFLAGS="" DESTDIR=/pgvector-stage install \
    && strip --strip-unneeded /pgvector-stage/usr/lib/postgresql/17/lib/vector.so

FROM postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49
COPY --from=build /src/src/backend/postgres /usr/lib/postgresql/17/bin/postgres
COPY --from=build /pgvector-stage/usr/lib/postgresql/17/lib/ /usr/lib/postgresql/17/lib/
COPY --from=build /pgvector-stage/usr/share/postgresql/17/extension/ /usr/share/postgresql/17/extension/
COPY --chmod=0644 postgresql-pq.conf pg_hba-pq.conf /etc/postgresql/
# Database state, certificates and private keys are supplied only at runtime.
