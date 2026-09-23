# Worker binary artifacts

Schema `000112__worker_binary_artifacts` adds binary transfer up to **5,000,000
bytes per artifact**. Existing UTF-8 artifact operations retain their 65,536-byte
limit. Binary bodies use `application/octet-stream`; their stored MIME type is
declared during allocation.

## Worker operations

All operations require both the pool worker credential and the active attempt
token. Execution operations also verify that the execution is still running.

| Operation                                                                       | Request                                           | Result                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------- |
| `POST /v1/worker/executions/{executionId}/artifact-uploads`                     | `generation`, `mediaType`, `sha256`, `byteLength` | `uploadId`, upload `generation`, `expiresAt` |
| `PUT /v1/worker/executions/{executionId}/artifact-uploads/{uploadId}/content`   | Raw bytes                                         | `uploadId`, `sha256`, `size`                 |
| `POST /v1/worker/executions/{executionId}/artifact-uploads/{uploadId}/finalize` | `generation`, `sha256`, `byteLength`              | Canonical artifact ID and commitment         |
| `GET /v1/worker/attempts/{attemptId}/artifacts/{artifactId}`                    | No body                                           | Authorized artifact metadata                 |
| `GET /v1/worker/attempts/{attemptId}/artifacts/{artifactId}/bytes`              | No body                                           | Verified raw bytes                           |

POST requests require an idempotency key. Request `generation` is the claim's
generation; the allocation response's generation describes the upload. Use the
finalized artifact ID, never the temporary upload ID. Worker responses omit
object-store handles. Upload and download recheck attempt authority after storage
I/O. Finalization verifies real stored content before recording evidence.

After a lost allocation or finalization response, repeat the same request and
idempotency key. Before finalization, repeating an upload with the same committed
bytes is safe. Changed commitments conflict. Stale attempts cannot reconcile by
performing new writes.

## Authorizing input attachments

`acceptQuery` and `admitCaseIntakeTriage` accept optional `inputAttachments`:

```json
[
  {
    "artifactId": "11111111-1111-4111-8111-111111111111",
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "byteLength": 120000,
    "mediaType": "application/pdf"
  }
]
```

The host must finalize each attachment first. Admission validates every tenant,
artifact, hash, size, and MIME commitment, then freezes the set of at most 32
attachments on the admitted run in the same transaction. Existing artifact links
preserve the relationship. Replaying triage with a changed set is rejected even
under a different idempotency key. Older runs receive an empty set on upgrade.

An attempt may fetch its primary input or an explicitly admitted attachment.
Artifact IDs inside the input JSON do not grant access. Attachment bindings
survive replacement workers; the active attempt token remains required.

Tenant-authorized hosts can verify persisted content through
`GET /v1/artifacts/{artifactId}/bytes`, subject to the same 5,000,000-byte transfer
limit. The existing host upload lifecycle remains available for source documents.

This contract supplies artifact transfer and input authorization. Durable invoice
identity, retry policy, and financial provider actions remain separate contracts.
