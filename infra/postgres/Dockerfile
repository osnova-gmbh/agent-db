# Keep this in sync with the immutable PostgreSQL 17 image used by Compose.
FROM postgres@sha256:e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449

# PostgreSQL's official entrypoint initializes PGDATA when the container starts.
# Do not copy database files here or run initdb while building this image.
