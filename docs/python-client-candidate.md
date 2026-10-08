# Canonical Python client candidate

`clients/python-canonical` contains the unpublished `agentdb-client==0.2.9.dev2`
candidate, importing `agentdb_client`. It is generated from AgentDb's authoritative
`docs/openapi.json` by OpenAPI Generator 7.16.0 using the existing vendored Python
templates. `clients/python/agentdb` remains available for interim consumers.

This is a release candidate build, not a claim that Gate 6 or production release
requirements have passed. Do not publish it to a registry. Pin the built wheel's
SHA-256 alongside its candidate manifest when testing it with Runtime.

## Build and verify

```text
node scripts/generate-python-client.mjs --quiet
python -m unittest discover -s clients/python-canonical-tests -v
uv build --wheel --out-dir dist/python-canonical clients/python-canonical
```

Generation replaces only the marked, generated `clients/python-canonical`
directory. Handwritten tests live in `clients/python-canonical-tests`. It leaves
the existing custom generator outputs and release manifest intact.

`AGENTDB_CLIENT_CANDIDATE.json` records the source commit used for regeneration, exact OpenAPI,
template, generator-support and generated-package digests. The manifest is also
included as `agentdb_client/candidate.json` inside the wheel. The final candidate
is regenerated after committing its source, then the provenance change is committed
separately. Its API and generated model digests stay unchanged across that update.

The generator staging copy annotates existing `additionalProperties: false`
constraints so the standard Python template retains closed-object validation.
The authoritative OpenAPI is unchanged. Template corrections validate timestamp
patterns before datetime parsing, redact attempt tokens from errors, and prevent
HTTP redirects from forwarding credentials. Generated binary operations use raw
bytes in both directions.
Undocumented successful HTTP statuses raise `ApiException(status=502)` without a
retry; callers must reconcile uncertain mutations before trying again.

## Runtime interface

Construct `ApiClient(Configuration(host=url, access_token=worker_token, retries=0))`.
Set `X-AgentDb-Api-Version: 0.1.0` using `set_default_header`; the package version
`0.2.9.dev2` and HTTP API version `0.1.0` are distinct. Supply the stable
`Idempotency-Key` in each operation's `_headers` dictionary. Also set
`X-AgentDb-Sdk: 1/0.1.10`; generated clients do not add AgentDb version headers or
perform a compatibility preflight automatically.

- `PublicApi(client).get_version()` returns a typed version response.
- `PoolWorkerApi(client).claim_work(ClaimWorkRequest(...))` claims work.
- `AttemptApi(client)` exposes attempt, execution, artifact and action operations.
- Attempt methods take `x_agent_db_attempt_token` and optional
  `x_agent_db_worker_request_id`; identifiers are `UUID` objects.
- Models use snake_case fields and serialize camelCase JSON aliases. Responses
  expose UUID objects and parsed UTC datetimes; `to_dict()` retains wire names.
- Catch `ApiException`; `status` is the HTTP status, `data` contains the typed
  `AgentDbError` for declared error statuses, and `body` retains the response body.
  Error string rendering redacts bodies and sensitive headers.
- Clear `client.rest_client.pool_manager` when closing a worker. The standard
  generated `ApiClient` does not expose `close()`.

Binary methods on `AttemptApi`:

```text
allocate_execution_artifact_upload(execution_id, token,
    AllocateExecutionArtifactUploadRequest(generation=..., media_type=...,
        sha256=..., byte_length=...))
put_execution_artifact_upload_content(execution_id, upload_id, token, body=bytes)
finalize_execution_artifact_upload(execution_id, upload_id, token,
    FinalizeExecutionArtifactUploadRequest(generation=..., sha256=..., byte_length=...))
get_claim_artifact(attempt_id, artifact_id, token)
get_claim_artifact_bytes(attempt_id, artifact_id, token)
```

Host reads use `ClientApi(client).get_artifact_bytes(artifact_id)` with a
tenant-authorized credential. Binary getters return `bytes` (the generator's
annotation is `bytearray`). Upload methods return canonical typed metadata.
For bounded streaming, use `get_claim_artifact_bytes_without_preload_content`,
which returns an `urllib3.HTTPResponse` directly. Read at most the authorized size
plus one byte with `response.read(amt=limit + 1)`, then close/release the response.
Do not access `.data`, which loads the entire response. This permits Runtime to
reject oversized content before loading an unbounded response body.
The Runtime must still verify hashes, sizes, current claim identity, and server
release compatibility before accepting content or execution authority.

The local HTTP tests verify serialization, binary transfers above 64 KiB, error
mapping, timestamp/oneOf decoding, auth headers and redirect rejection. Full
AgentDb authorization and persistence belong to the PostgreSQL/stack tests.

## Managed processing and financial actions

AttemptApi.settle_processing_attempt accepts awaited_action_id for a precise
action wait. Processing claims include configuration_sha256 and source_artifact_id.
AttemptApi.lookup_worker_action resolves a stable provider/account/operation/key
action identity after a fresh execution; get_worker_action returns authorized
commitments and provider evidence. The package includes provider dispatch DTOs
and provider-token authentication from the authoritative114 OpenAPI.
