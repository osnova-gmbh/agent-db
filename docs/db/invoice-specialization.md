# Tenant invoice specialization module

Historical release documentation for migrations 155–167. The optional package
registry and deployment process in [optional-database-modules.md](optional-database-modules.md)
supersede the platform-owned installation and invoice API described below.
Published migrations remain unchanged; existing typed IDs, revisions, history
and booking rows are adopted by the approved invoice package.

AgentDb provisions one opaque `tenant_t_<tenant UUID without hyphens>` namespace
per tenant. `core` keeps standardized identities, execution, actions, artifacts,
settings, policies and events. An agent's specialization is an immutable
installation-scoped contract, rather than a physical SQL schema per agent.
Changing specializations creates a new version and preserves older versions.

The initial trusted release module is `cogit.invoice.v1`, installed by migrations
155–162. Its typed tables are `invoice_documents`, `invoice_observations` and
`invoice_matches`. SQL, tables and catalog entries are platform-migration owned;
runtime callers cannot supply or execute DDL. Optional specialization fields are
limited to 32 named string/integer/boolean fields with declared string bounds.
They cannot replace canonical money, currency, identity, lifecycle or evidence
columns. Further domain modules require a reviewed module migration, not arbitrary
schema creation by an agent.

Tenant administrators use `POST /v1/agent-specializations` with installation ID,
module key, logical specialization key, expected current version and extension
field definitions. Activation is compare-and-set and idempotent; its immutable
version, checksum, actor and event commit together. Lookup and immutable-version
reads require tenant-administrator or owning installation-principal authority.
The catalog exposes table purpose, ownership and key column semantics.

A worker uses its active attempt credential with
`POST /v1/worker/attempts/{attemptId}/invoice-documents`. The server derives the
tenant, processing work and installation, validates a specialization version
belonging to that installation, requires finalized run-linked result evidence,
and writes typed invoice fields and an immutable revision in one transaction.
Money is `numeric(18,4)` and serialized as decimal strings. Source PDF identity
comes from the processing record. Original PDF, extracted text and field quotes
remain immutable artifact evidence rather than duplicated table blobs.

`POST /v1/worker/attempts/{attemptId}/invoice-documents/lookup` returns
`{"invoice": null}` before the first observation, or the current document with
its invoice ID/version. The same attempt fencing applies to reads and writes.
Tenant lookup/get endpoints additionally enforce installation ownership. A
tenant administrator can inspect all installations within that tenant; a tenant
membership alone does not permit access to another agent's invoice data.

`POST /v1/invoice-documents/{invoiceId}/history` accepts a strict JSON body
`{"afterRevision": 0, "limit": 100}`. Both fields are optional; revisions are
nonnegative integers and pages contain at most 100 observations. Responses include
`hasMore` and nullable `nextAfterRevision`; send that revision in the next body to
read all immutable observations in order. The existing GET history endpoint
returns the first page. Both paths enforce the same tenant and installation
authority before reading the domain table.

Booking uses the dedicated
`POST /v1/worker/attempts/{attemptId}/invoice-documents/{invoiceId}/booking` path.
The API fetches hash-verified immutable action manifest and provider receipt
bytes; the database independently rechecks the exact byte hashes and parsed
proof. The assignment must have canonical `succeeded` lifecycle and an applied
successful provider attempt, belong to the same processing work, reference the
original PDF, and match the requested organization, account, voucher,
transaction, amount and currency. Neither an uploaded worker result, a model
assertion nor a dry-run receipt can mark an invoice booked. The private mutation
function is not executable by runtime database roles. Financial execution still
belongs exclusively to existing action authority.

Each booking preserves its exact provider artifact/hash and applied attempt.
Transaction uniqueness covers provider, organization, bank account and tenant;
one transaction cannot be allocated to two invoice documents. Observations and
matches are immutable. Booked documents cannot be rewritten by another extraction.
Atomic observation and booking events contain safe IDs, revisions and artifact
commitments; sensitive invoice field contents stay in protected domain tables.

This is a bounded installed invoice module. It does not implement arbitrary
tenant-authored DDL, schema-planning approval workflows or a universal CRM module
library. Its type/storage contract uses the existing AgentDb object registry;
the broader UUID-owned semantic type catalog remains separate work.
