# PostgreSQL 17.12 on Debian trixie with OpenSSL 3.5.10 for X25519MLKEM768.
FROM postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49
COPY postgresql-pq.conf pg_hba-pq.conf /etc/postgresql/
# Database state, certificates and private keys are supplied only at runtime.
